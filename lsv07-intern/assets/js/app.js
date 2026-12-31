/* global LSV07I, jQuery */
(function($){'use strict';

const S={mann:[],slots:[],trainer:[],schwimmer:[],abr:null,adminDone:false};
// Version dieser app.js — der Server vergleicht sie (alte Datei im Browser-Cache erkennen)
const LSV07I_APP='9.47.0';
const WD=['','Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag','Sonntag'];

// ── Ladebalken ────────────────────────────────────────────────────
/* Drei Regeln:
   - Er startet SOFORT. Vorher wartete er 150 ms — auf einem schnellen
     Server war fast jede Anfrage vorher fertig, und man sah nie einen.
   - Damit er trotzdem nicht aufblitzt, steht er mindestens 350 ms und
     läuft dann sichtbar auf 100 % durch, bevor er ausblendet. Eine
     ganze Bewegung, kein Zucken.
   - Er zählt mit. Laufen drei Anfragen, bleibt er, bis alle drei fertig
     sind — vorher nahm ihn die erste Antwort weg, und die Seite sah
     fertig aus, während zwei Listen noch luden. */
var LADE_MINDESTENS=350;
var _loaderTimer=null,_loaderWarte=null,_loaderOffen=0,_loaderSeit=0;
function startLoader(){
  _loaderOffen++;
  if(_loaderOffen>1)return;
  clearTimeout(_loaderTimer);clearTimeout(_loaderWarte);
  var $l=$('#lsv07i-loader');
  /* Läuft gerade noch das Ausblenden der letzten Anfrage, von vorn
     beginnen: Klassen weg, Neuaufbau erzwingen, dann wieder los. */
  $l.removeClass('loading done');
  void ($l[0]&&$l[0].offsetWidth);
  $l.addClass('loading');
  _loaderSeit=Date.now();
}
function stopLoader(){
  _loaderOffen=Math.max(0,_loaderOffen-1);
  if(_loaderOffen>0)return;
  var rest=Math.max(0,LADE_MINDESTENS-(Date.now()-_loaderSeit));
  clearTimeout(_loaderWarte);
  _loaderWarte=setTimeout(function(){
    if(_loaderOffen>0)return;              // inzwischen läuft schon die nächste
    var $l=$('#lsv07i-loader');
    $l.removeClass('loading').addClass('done');
    _loaderTimer=setTimeout(function(){$l.removeClass('done');},650);
  },rest);
}

/* Verlässt jemand die Seite, bricht der Browser laufende Anfragen ab.
   Das ist kein Fehler und soll nicht als „Server nicht erreichbar"
   aufblitzen, während die neue Seite schon lädt. */
var SEITE_GEHT=false;
$(window).on('beforeunload pagehide',function(){SEITE_GEHT=true;});
$(window).on('pageshow',function(){SEITE_GEHT=false;});

/* ── Wer meldet einen Fehlschlag? ─────────────────────────────────
   Genau EINE Stelle: nachMelden(). Sie wartet ab, ob der Aufrufer
   selbst etwas zeigt — eine Meldung oder einen roten Hinweis in der
   Seite —, und meldet sich nur, wenn er es nicht tut. So gibt es
   weder zwei Meldungen noch gar keine.

   „Abwarten" heisst: bis alle Behandler dieser Antwort gelaufen sind.
   jQuery ruft sie nacheinander im selben Zug; ein setTimeout(0) kommt
   danach. */
var TOAST_NR=0;
function nachMelden(text){
  var nr=TOAST_NR, hinweise=$('.i-notice-r').length, fenster=LSV_MODAL_STAPEL.length;
  setTimeout(function(){
    if(TOAST_NR!==nr)return;                       // der Aufrufer hat es selbst gesagt
    if($('.i-notice-r').length>hinweise)return;    // … oder in die Seite geschrieben
    if(LSV_MODAL_STAPEL.length>fenster)return;     // … oder fragt in einem Dialog nach
    toast(text,'err');
  },0);
}

/* Die Platzhalter („Lädt…"), die auf die NÄCHSTE Anfrage warten. Das
   Muster ist überall dasselbe: erst den Platzhalter setzen, dann fragen.
   Scheitert die Anfrage, darf er nicht ewig weiter laden — eine
   Ladeanzeige, hinter der nichts mehr kommt, ist die schlechteste aller
   Auskünfte.

   Welche das sind: jeder noch nicht vergebene Platzhalter, den das
   Skript gesetzt hat. Die aus der Vorlage stehen dagegen von Anfang an
   in jedem Bereich; von ihnen gehört nur der sichtbare dazu. */
function platzNehmen(){
  var $alle=$('.i-laedt');
  var $p=$alle.filter(function(){
    if(this._vergeben)return false;
    /* Aus der Vorlage: nur der sichtbare. Vom Skript gesetzt: nur ein
       NEUER — einer, der seit der letzten Anfrage dazugekommen ist. Ein
       älterer hat seine Anfrage schon gehabt; ihn der nächsten besten
       zuzuschlagen hiesse, einer Liste den Fehler eines fremden
       Speicherns anzuhängen. */
    return this._vorlage?$(this).is(':visible'):!this._gesehen;
  });
  $p.each(function(){this._vergeben=true;});
  $alle.each(function(){this._gesehen=true;});
  return $p;
}
function platzFrei($p){$p.each(function(){this._vergeben=false;});}
/* Der Bereich, der gerade zu sehen ist — und darin die Platzhalter aus
   der Vorlage, auf die noch niemand Anspruch hat.

   Wozu: Ein Bereich lädt beim Betreten oft MEHRERE Listen auf einmal,
   auch die hinter seinen anderen Reitern, und merkt sich „geladen". Geht
   das schief, standen jene Listen für immer auf „Wird geladen…" — auch
   beim nächsten Besuch, denn geladen wird nur einmal. Scheitert eine
   Anfrage, gelten darum alle noch ladenden Platzhalter des Bereichs als
   gescheitert. Kommt eine Liste später doch (ihr Reiter lädt selbst),
   ersetzt sie den Hinweis einfach.

   Das gilt nur für eine GESCHEITERTE Anfrage, nicht für eine Absage:
   „Der Name fehlt" beim Speichern sagt nichts über die Listen daneben. */
function bereichJetzt(){
  return $('.i-sec').filter(function(){return $(this).css('display')!=='none';}).first();
}
function bereichPlatz($bereich){
  return $bereich.find('.i-laedt').filter(function(){return this._vorlage&&!this._vergeben;});
}
function platzFehler($p,grund){
  /* Der Grund steht AUCH im Platzhalter, nicht nur in der Meldung oben:
     Die Meldung geht nach ein paar Sekunden wieder, die leere Stelle
     bleibt — und wer erst dann hinsieht, soll lesen können, warum dort
     nichts ist. Ein Platzhalter mitten in einer Zeile (ein <span>)
     bekommt nur den Satz; für einen Knopf ist dort kein Platz. */
  $p.filter(function(){return $.contains(document.documentElement,this);}).each(function(){
    var $e=$(this).removeClass('i-laedt i-spin').addClass('i-lade-fehler').attr('role','alert');
    if(this.tagName==='SPAN'){$e.addClass('i-lade-fehler-klein').text(grund);return;}
    $e.html('<span class="i-lade-fehler-txt">'+esc(grund)+'</span>'
           +'<button type="button" class="i-btn i-btn-sm i-neu-laden">Seite neu laden</button>');
  });
}
$(document).on('click','.i-neu-laden',function(){window.location.reload();});
$(function(){$('.i-laedt').each(function(){this._vorlage=true;});});

/* Jede Anfrage an den Server.
   Dritter Parameter: {still:true} für Aufrufe, die im Hintergrund im
   Sekundentakt laufen (Chat, Benachrichtigungszähler) — die sollen bei
   einer Störung nicht alle paar Sekunden eine Meldung werfen.

   WICHTIG — die Standard-Fehlermeldung:
   Eine abgelehnte oder fehlgeschlagene Anfrage landet NICHT in .done(),
   sondern in .fail(). Wo kein .fail() angehängt war, passierte deshalb
   gar nichts: kein Hinweis, keine Meldung, nichts. Das betraf auch jede
   fehlende Berechtigung — der Server antwortet darauf mit 403, und die
   Erklärung „Sie haben keine Berechtigung" verschwand ungesehen. Genauso
   beim Löschen: bestätigen, nichts passiert, nichts wird gesagt.

   Deshalb hängt hier von vornherein eine Meldung dran — für BEIDE Arten
   von Fehlschlag:

   - Die Anfrage scheitert (kein Netz, 403, 500 …).
   - Die Anfrage kommt an, aber der Server sagt „nein" (success:false,
     Status 200) — etwa weil eine Angabe fehlt. An 68 Stellen tat der
     Aufrufer dabei einfach nichts: Der Knopf sprang zurück, eine Liste
     blieb leer, der Grund blieb ungelesen.

   Die Meldung kommt über nachMelden(): nur, wenn der Aufrufer nicht
   selbst etwas zeigt. Früher galt schon ein angehängtes .always() als
   „kümmert sich selbst" — dort wird aber meist nur ein Knopf
   zurückgesetzt, und genau das verschluckte dann die Fehlermeldung.
   Ebenso wurde eine abgerissene Verbindung (Status 0) nie gemeldet. */
function ajax(action,data,optionen){
  var still=!!(optionen&&optionen.still);
  startLoader();
  var xhr=$.ajax({
    url:LSV07I.ajax_url,
    type:'POST',
    data:{action:action,nonce:LSV07I.nonce,...(data||{})},
    traditional:true,
    /* Ausdrücklich JSON, egal was der Server im Kopf behauptet: Schreibt
       ein anderes Plugin eine Notiz VOR die Antwort, sind die Kopfzeilen
       schon fort und die Antwort kommt als „text/html" — jQuery reichte
       sie dann als blossen Text weiter, und jeder Aufrufer hielt das
       für eine Absage ohne Grund. */
    dataType:'json',
    // Rettet die Antwort, wenn ihr fremde Ausgabe vorausläuft (siehe
    // jsonRetten). Ist die Antwort sauber, bleibt sie unverändert.
    dataFilter:function(daten){return jsonRetten(daten)||daten;}
  }).always(stopLoader);

  if(still)return xhr;

  var $platz=platzNehmen(), $bereich=bereichJetzt();
  xhr.done(function(r){
    if(r&&r.success===false){
      var grund=absageText(r);
      /* Bei einer ABSAGE nur die Platzhalter, die das Skript eigens für
         diese Anfrage gesetzt hat. Die aus der Vorlage bleiben: Eine
         Absage kommt meist von einem Speichern („Den Namen gibt es
         schon"), und die sagt nichts über die Liste daneben. */
      platzFehler($platz.filter(function(){return !this._vorlage;}),grund);
      platzFrei($platz.filter(function(){return this._vorlage;}));
      /* Eine Absage MIT Kennzeichen (code) ist keine Fehlermeldung,
         sondern eine Rückfrage — der Aufrufer fragt dann nach
         („Trotzdem zuweisen?"). Die Meldung käme hinterher und sagte
         das Gegenteil von dem, was gerade bestätigt wurde. */
      if(!(r.data&&r.data.code))nachMelden(grund);
    } else platzFrei($platz);
  });
  xhr.fail(function(x,status){
    // Abgebrochen (Seitenwechsel, neue Anfrage) ist kein Fehler.
    if(status==='abort'||SEITE_GEHT)return;
    var grund=errMsg(x);
    platzFehler($platz.add(bereichPlatz($bereich)),grund);
    nachMelden(grund);
  });
  return xhr;
}

/* Uploads laufen an ajax() vorbei (sie schicken ein Formular mit Datei,
   kein gewöhnliches Datenpaket). Damit für sie dasselbe gilt, hängt sich
   diese eine Stelle an JEDE Anfrage mit Datei:

   - Die Antwort wird ausdrücklich als JSON gelesen und fremde Ausgabe
     davor herausgeschnitten.
   - Ladebalken wie bei jeder anderen Anfrage.
   - Der Fortschritt wird angezeigt — bei einem Foto vom Handy über
     schwaches Netz stand vorher sekundenlang einfach nichts.
   - Ein Fehlschlag wird gemeldet, wenn der Aufrufer es nicht tut. */
$.ajaxPrefilter(function(optionen,ur,xhr){
  if(!(window.FormData&&ur&&ur.data instanceof FormData))return;
  if(optionen.url!==LSV07I.ajax_url)return;

  optionen.dataTypes=['json'];
  var urFilter=optionen.dataFilter;
  optionen.dataFilter=function(d,typ){
    d=jsonRetten(d)||d;
    return urFilter?urFilter(d,typ):d;
  };

  var urXhr=optionen.xhr;
  optionen.xhr=function(){
    var x=urXhr();
    if(x.upload){
      x.upload.addEventListener('progress',function(e){
        if(e.lengthComputable&&e.total>0)uploadAnzeige(e.loaded/e.total);
      });
    }
    return x;
  };

  startLoader();
  uploadAnzeige(0);
  xhr.always(function(){stopLoader();uploadAnzeige(null);});
  xhr.done(function(r){ if(r&&r.success===false)nachMelden(absageText(r)); });
  xhr.fail(function(x,status){
    if(status==='abort'||SEITE_GEHT)return;
    nachMelden(errMsg(x));
  });
});

/* Die Anzeige dazu: ein schmales Feld unten in der Mitte. Es nimmt
   keinen Klick an und steht niemandem im Weg. Laufen zwei Uploads
   zugleich, zeigt es den zuletzt gemeldeten Stand — genauer muss es
   nicht sein, es soll sagen: Es geht voran. */
var _uploadOffen=0;
function uploadAnzeige(anteil){
  var $f=$('#lsv07i-upload');
  if(anteil===null){
    _uploadOffen=Math.max(0,_uploadOffen-1);
    if(_uploadOffen===0)$f.remove();
    return;
  }
  if(anteil===0)_uploadOffen++;
  if(!$f.length){
    $f=$('<div id="lsv07i-upload" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-label="Datei wird hochgeladen">'
        +'<div class="i-upload-txt"></div>'
        +'<div class="i-upload-spur"><div class="i-upload-wert"></div></div></div>');
    var $ziel=$('#lsv07i-root');
    ($ziel.length?$ziel:$('body')).append($f);
  }
  var proz=Math.max(0,Math.min(100,Math.round(anteil*100)));
  $f.attr('aria-valuenow',proz);
  $f.find('.i-upload-wert').css('width',proz+'%');
  $f.find('.i-upload-txt').text(proz>=100
    ?'Angekommen — wird geprüft …'
    :'Datei wird hochgeladen … '+proz+' %');
}


/* Die Meldung oben.

   Sie zeigt TEXT, kein Markup. Vorher ging jede Meldung als HTML in die
   Seite — auch die des Servers, und in denen stehen Namen, Mailadressen
   und Dateitypen, also Angaben, die jemand eingegeben hat. Ein Name mit
   einem Skript darin wäre dort ausgeführt worden.

   Eine Fehlermeldung bleibt so lange, wie man zum Lesen braucht: rund
   15 Zeichen je Sekunde, mindestens fünf, höchstens zwanzig Sekunden.
   Vier Sekunden für drei Sätze waren zu wenig. */
let _tt;
function toast(msg,type){
  type=type||'ok';
  TOAST_NR++;
  var text=String(msg===null||msg===undefined?'':msg);
  var $t=$('#lsv07i-toast');
  $t.removeClass('t-ok t-err t-info show').addClass('t-'+type).text(text);
  /* Ein Fehler wird sofort vorgelesen, alles andere wartet, bis das
     Vorleseprogramm fertig ist. */
  $t.attr({role:type==='err'?'alert':'status','aria-live':type==='err'?'assertive':'polite'});
  setTimeout(function(){$t.addClass('show');},10);
  var dauer=type==='err'?Math.min(20000,Math.max(5000,text.length*65)):4000;
  clearTimeout(_tt);_tt=setTimeout(function(){$t.removeClass('show');},dauer);
}
/* Fremde Ausgabe vor der Serverantwort.
   Schreibt irgendein Plugin, ein Theme oder PHP selbst einen Hinweis, eine
   Warnung oder eine Leerzeile in die Ausgabe, landet das VOR der JSON-Antwort
   im selben Datenstrom. Der Browser kann sie dann nicht mehr lesen, und
   sichtbar blieb davon bisher nur "Ein Fehler ist aufgetreten." — obwohl die
   Daten vollständig mitgeliefert wurden.
   Hier wird die Antwort herausgeschnitten und das Vorgeschriebene in die
   Browser-Konsole gelegt, damit es auffindbar bleibt statt zu verschwinden. */
function jsonRetten(text){
  if(typeof text!=='string')return null;
  var i=text.indexOf('{"success"');
  if(i<0)return null;
  var rest=text.slice(i);
  try{JSON.parse(rest);}catch(e){return null;}
  if(i>0&&window.console&&console.warn){
    console.warn('LSV07I: Vor der Serverantwort stand fremde Ausgabe — '+text.slice(0,i));
  }
  return rest;
}
/* Was dasteht, wenn eine Anfrage scheitert. Drei Dinge soll eine Meldung
   sagen: WAS nicht ging, WARUM vermutlich, und WAS JETZT zu tun ist.
   „Ein Fehler ist aufgetreten." sagte keines davon. */
function errMsg(xhr){
  var status=xhr?(xhr.status||0):0;
  var roh=xhr&&typeof xhr.responseText==='string'?xhr.responseText:'';

  // 1. Der Server hat einen Grund genannt.
  try{var r=JSON.parse(jsonRetten(roh)||roh);if(r&&r.data&&r.data.message)return String(r.data.message);}catch(e){}

  // 2. Die Anfrage kam nie an oder nie zurück.
  if(xhr&&xhr.statusText==='timeout'){
    return 'Der Server hat nicht rechtzeitig geantwortet. Ob der Vorgang noch durchgegangen ist, '
          +'steht nicht fest — bitte die Seite neu laden und nachsehen, bevor Sie es noch einmal versuchen.';
  }
  if(status===0){
    return (window.navigator&&navigator.onLine===false)
      ?'Keine Internetverbindung. Es wurde nichts gespeichert — bitte die Verbindung prüfen und es dann noch einmal versuchen.'
      :'Der Server ist nicht erreichbar. Es wurde nichts gespeichert — bitte die Verbindung prüfen und es in einem Moment noch einmal versuchen.';
  }

  // 3. Der Server hat geantwortet, aber ohne Grund.
  var kurz=roh.replace(/\s+/g,'');
  if(status===400&&(kurz==='0'||kurz==='-1'||kurz==='')){
    return 'Sie sind nicht mehr angemeldet, oder die Sitzung ist abgelaufen. Bitte die Seite neu laden '
          +'und erneut anmelden; nicht gespeicherte Eingaben gehen dabei verloren.';
  }
  if(status===401||status===403){
    return 'Der Server hat den Vorgang abgewiesen ('+status+'): Die Sitzung ist abgelaufen oder Ihrem Konto '
          +'fehlt die Berechtigung. Bitte die Seite neu laden; bleibt es dabei, die Administration fragen.';
  }
  if(status===404){
    return 'Der Server kennt diese Adresse nicht (404). Bitte die Seite neu laden; bleibt es dabei, '
          +'ist das Plugin nicht richtig eingerichtet — bitte die Administration verständigen.';
  }
  if(status===413){
    return 'Die Datei ist zu gross für diesen Server (413). Bitte eine kleinere Datei wählen — '
          +'ein Foto in geringerer Auflösung oder ein PDF mit weniger Seiten.';
  }
  if(status===429){
    return 'Zu viele Anfragen in kurzer Zeit (429). Bitte einen Moment warten und es dann noch einmal versuchen.';
  }
  if(status===502||status===503||status===504){
    return 'Der Server ist gerade überlastet oder wird gewartet ('+status+'). Es wurde nichts gespeichert — '
          +'bitte in ein paar Minuten noch einmal versuchen.';
  }
  if(status>=500){
    return 'Auf dem Server ist ein Fehler aufgetreten ('+status+'). Das liegt nicht an Ihrer Eingabe. '
          +'Bitte noch einmal versuchen; bleibt es dabei, die Administration verständigen und die Uhrzeit nennen.';
  }
  if(status>=200&&status<300){
    return 'Der Server hat geantwortet, aber nicht in lesbarer Form. Ob der Vorgang durchgegangen ist, '
          +'steht nicht fest — bitte die Seite neu laden und nachsehen.';
  }
  return 'Der Vorgang ist fehlgeschlagen'+(status?' ('+status+')':'')+'. Bitte die Seite neu laden und es noch einmal versuchen.';
}
/* Der Server sagt „nein" (Status 200, success:false). */
function absageText(r){
  if(r&&r.data&&r.data.message)return String(r.data.message);
  return 'Der Server hat den Vorgang abgelehnt, ohne einen Grund zu nennen. Bitte die Eingaben prüfen und es noch einmal versuchen.';
}
function de(s){if(!s)return'';var p=s.split('-');return p[2]+'.'+p[1]+'.'+p[0];}
// Wie de(), aber leer statt "00.00.0000" bei Platzhalter-Daten aus Altbestaenden.
function leerDatum(s){ return (!s||s==='0000-00-00')?'':de(s); }
// Liefert das heutige Datum in lokaler Zeitzone als YYYY-MM-DD.
// WICHTIG: new Date().toISOString().slice(0,10) ist FALSCH — das konvertiert
// zuerst in UTC und liefert abends/nachts den Vortag.
function heuteLokal(){
  var d=new Date();
  var y=d.getFullYear();
  var m=String(d.getMonth()+1).padStart(2,'0');
  var dd=String(d.getDate()).padStart(2,'0');
  return y+'-'+m+'-'+dd;
}
/* Text für HTML maskieren — für den Inhalt UND für Attributwerte.
   Vorher wurden nur & < > ersetzt (über jQuery .text().html()). In einem
   Attribut wie value="…" oder data-name="…" reichte damit ein einziges
   Anführungszeichen im Wert, um das Attribut zu verlassen und eigene
   Attribute anzuhängen — etwa einen Ereignis-Behandler, der ohne Klick
   läuft. Ein Trainer konnte so Code im Browser der Verwaltung ausführen.
   Jetzt werden auch " ' und ` ersetzt. */
var ESC_TABELLE={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;','`':'&#96;'};
function esc(s){return String(s||'').replace(/[&<>"'`]/g,function(z){return ESC_TABELLE[z];});}

/* Ein Knopf, der arbeitet: gesperrt, als beschäftigt gekennzeichnet (das
   Stylesheet zeichnet daran den Ring), und sein Text sagt, was geschieht.
   EIN Helfer statt hundertmal .prop('disabled',true).text('…') — vorher
   sah man an den meisten Knöpfen nur drei Punkte. */
$.fn.beschaeftigt=function(text){
  this.prop('disabled',true).addClass('ist-beschaeftigt').attr('aria-busy','true');
  return text===undefined?this:this.text(text);
};
$.fn.frei=function(text){
  this.prop('disabled',false).removeClass('ist-beschaeftigt').removeAttr('aria-busy');
  return text===undefined?this:this.text(text);
};

/* ── Eine Angabe fehlt ────────────────────────────────────────────
   Die Meldung oben sagt, DASS etwas fehlt. Wo, musste man suchen — in
   einem Dialog mit zwölf Feldern, von denen eines rot sein sollte und
   keines es war.

   feldFehler() sagt es an Ort und Stelle: Das Feld bekommt einen roten
   Rahmen und den Satz darunter, das erste wird angesprungen und in
   Sicht gerollt. Die Meldung oben kommt weiterhin dazu — sie ist auch
   dann zu sehen, wenn das Feld gerade verdeckt ist.

   Aufruf: feldFehler('Bitte ein Datum wählen.', '#feld')
           feldFehler('Bitte Mannschaft und Datum wählen.', '#a', '#b')
   Von mehreren Feldern werden nur die LEEREN gekennzeichnet; sind alle
   gefüllt (die Angabe ist dann falsch, nicht leer), alle.
   Rückgabe: immer true — für „if(fehlt) return feldFehler(…)" gedacht. */
function feldLeer(el){
  var $e=$(el);
  if($e.is(':checkbox,:radio'))return !$e.is(':checked');
  var v=$e.val();
  if($.isArray(v))return !v.length;
  return v===null||v===undefined||$.trim(String(v))===''||String(v)==='0';
}
function feldFehler(text){
  var $alle=$();
  for(var i=1;i<arguments.length;i++)$alle=$alle.add($(arguments[i]));
  var $leer=$alle.filter(function(){return feldLeer(this);});
  var $ziel=$leer.length?$leer:$alle;
  /* Erst alle alten Kennzeichnungen desselben Formulars weg: Sonst
     bliebe ein Feld rot, das beim vorigen Versuch gemeint war und
     inzwischen stimmt. */
  var $rahmen=$alle.first().closest('.i-modal,.i-card,.i-panel,.i-sec');
  feldFehlerWeg($alle.add($rahmen.find('.i-feld-fehler')));
  $ziel.each(function(k){
    var $f=$(this);
    $f.addClass('i-feld-fehler').attr('aria-invalid','true');
    /* Der Satz steht einmal: unter dem ersten Feld. Unter jedem wäre
       er derselbe Satz mehrfach. */
    if(k===0&&this.id){
      var mid=this.id+'-fehler';
      var $m=$('<div class="i-feld-meldung" role="alert"></div>').attr('id',mid).text(text);
      /* Ein Feld in einer Zeile mit Knopf oder Einheit daneben: Die
         Meldung gehört unter die ganze Zeile, nicht in sie hinein. */
      var $nach=$f.parent().is('label,.i-inp-wrap,.i-eingabe-zeile')?$f.parent():$f;
      $nach.after($m);
      $f.attr('aria-describedby',mid);
    }
  });
  var erstes=$ziel.filter(':visible')[0];
  if(erstes){
    try{erstes.focus({preventScroll:true});}catch(e){try{erstes.focus();}catch(e2){}}
    if(erstes.scrollIntoView){
      var ruhig=!!(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      try{erstes.scrollIntoView({block:'center',behavior:ruhig?'auto':'smooth'});}catch(e){}
    }
  }
  toast(text,'err');
  return true;
}
function feldFehlerWeg($felder){
  $felder.each(function(){
    $(this).removeClass('i-feld-fehler').removeAttr('aria-invalid').removeAttr('aria-describedby');
    if(this.id)$('#'+this.id+'-fehler').remove();
  });
}
/* Die Kennzeichnung geht, sobald am Feld etwas geschieht — sie soll
   nicht stehen bleiben, während jemand das Fehlende gerade nachträgt. */
$(document).on('input change','.i-feld-fehler',function(){feldFehlerWeg($(this));});

/* Bereich-Kennzeichnung für Verwaltung/Kassenwart-Listen: 'schwimmen' ist
   der weitaus häufigste Fall und bleibt daher unmarkiert (kein visuelles
   Rauschen); alle anderen Bereiche bekommen ein kleines Label, damit z.B.
   eine Sonderabrechnung nicht mit der reguslären Trainingsabrechnung
   desselben Trainers im selben Quartal verwechselt wird. */
function bereichLabel(b){
  var m={triathlon:'Triathlon',fitness:'Fitness',sonder:'Sonderabrechnung'};
  return m[b]?' '+bdg('b',m[b]):'';
}
function bdg(c,l){return'<span class="i-bdg i-bdg-'+c+'">'+l+'</span>';}
function sBdg(s){var m={entwurf:['b','Entwurf'],eingereicht:['a','Eingereicht'],genehmigt:['g','Genehmigt'],zurueck:['r','Zurückgegeben']};var cl=m[s]||['b',s];return bdg(cl[0],cl[1]);}
function fillSel($s,items,vk,lk,empty){
  var cur=$s.val();
  $s.find('option:not(:first-child)').remove();
  if(empty)$s.find('option:first-child').text(empty);
  $.each(items,function(i,item){$s.append('<option value="'+esc(item[vk])+'">'+esc(item[lk])+'</option>');});
  if(cur)$s.val(cur);
}

/* Ein Bereich oder Reiter wird sichtbar: kurz einblenden statt
   umspringen. Die Klasse wird erst abgenommen und nach einem
   erzwungenen Neuaufbau wieder gesetzt — sonst liefe die Bewegung beim
   zweiten Besuch desselben Bereichs nicht noch einmal. */
function einblenden($el){
  if(!$el.length)return $el;
  $el.removeClass('ist-da');
  void $el[0].offsetWidth;
  return $el.addClass('ist-da');
}

/* ══ EIN SCHRITT WEITER ═════════════════════════════════════════
   Kurzes Zeichen in der Mitte, wenn ein Vorgang eine Station
   weitergerückt ist: eingereicht, genehmigt, bezahlt, freigegeben.

   Nur VORWÄRTS. Zurückgeben, Zurückziehen und das Entfernen eines
   Vermerks sind Rückschritte; sie zu feiern wäre Hohn. Auch nicht für
   gewöhnliches Speichern — dann wäre es Dauerlärm und hiesse nichts mehr.

   Es nimmt keinen Klick an (Stylesheet): Was darunter liegt, bleibt
   bedienbar. Der erste Klick oder Tastendruck irgendwo nimmt es weg und
   kommt trotzdem dort an, wo er hinsollte; nach knapp zwei Sekunden geht
   es von selbst. Wer im Betriebssystem weniger Bewegung eingestellt hat,
   bekommt dasselbe Zeichen ohne Bewegung. */
var SCHRITT_UHR=null;
function schrittWeiter(name){
  if(!name)return;
  clearTimeout(SCHRITT_UHR);
  $('#lsv07i-schritt').remove();
  var ruhig=!!(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var $f=$('<div id="lsv07i-schritt" class="i-schritt'+(ruhig?' ist-ruhig':'')+'">'
    +'<div class="i-schritt-karte" role="status" aria-live="polite">'
    +'<svg class="i-schritt-zeichen" viewBox="0 0 52 52" aria-hidden="true">'
    +'<circle class="i-schritt-kreis" cx="26" cy="26" r="23"/>'
    +'<path class="i-schritt-haken" d="M15 27.5l7.5 7.5L37 20"/>'
    +'</svg>'
    +'<div class="i-schritt-stand">'+esc(name)+'</div>'
    +'</div></div>');
  /* In die Anwendung, nicht an den <body>: Die Farben sind Variablen,
     und die gelten nur innerhalb von #lsv07i-root. */
  var $ziel=$('#lsv07i-root');
  ($ziel.length?$ziel:$('body')).append($f);
  SCHRITT_UHR=setTimeout(schrittWeg,ruhig?1100:1800);
}
function schrittWeg(){
  clearTimeout(SCHRITT_UHR);
  var $f=$('#lsv07i-schritt');
  if(!$f.length)return;
  $f.addClass('ist-weg');
  setTimeout(function(){$f.remove();},220);
}
document.addEventListener('pointerdown',function(){schrittWeg();},true);
document.addEventListener('keydown',function(){schrittWeg();},true);

/* ══ NEU, GEÄNDERT, WEG ═════════════════════════════════════════
   Wird eine Liste nach einer Handlung neu gezeichnet, sieht sie danach
   fast gleich aus — und man sucht, was sich getan hat. Diese eine Stelle
   sieht JEDER Liste dabei zu und kennzeichnet: neue Zeilen gleiten
   herein, geänderte leuchten auf, entfernte gehen sichtbar.

   Sie muss nirgends aufgerufen werden: Ein Beobachter sieht, wenn die
   Zeilen eines Behälters ausgetauscht werden, und vergleicht alt mit
   neu. Vorsichtig, und zwar an vier Stellen:

   - Eine Zeile braucht einen SCHLÜSSEL (data-id an ihr oder an einem
     Knopf darin). Ohne Schlüssel bewegt sich nichts — lieber keine
     Bewegung als eine falsche.
   - Kam die neue Liste durch einen FILTER zustande (getippt, Auswahl
     umgestellt), wird nicht verglichen; siehe LISTE_RUHE.
   - Die Liste muss IM WESENTLICHEN DIESELBE sein: Ist mehr als die
     Hälfte neu oder weg, wurde gefiltert, das Quartal gewechselt, eine
     andere Mannschaft gewählt. Das ist eine andere Liste, keine
     geänderte — dann leuchtet nichts.
   - Verglichen wird der Text OHNE Ziffern von Uhrzeiten und „vor 3 Min":
     Sonst leuchtete jede Zeile mit einer laufenden Zeitangabe bei jedem
     Nachladen.
   - Der Chat ist ausgenommen. Dort kommt ständig Neues, und das zeigt
     er auf seine Weise. */
var LISTEN={};
var LISTEN_AUS='#chat-messages,#chat-list,.chat-msgs,#lsv07i-toast,#lsv07i-schritt,#lsv07i-upload';
/* Was eine Zeile ist: Tabellenzeilen und Listenpunkte immer; ein
   gewöhnlicher Kasten nur, wenn er SELBST eine Kennung trägt. Sonst
   gälte jede Karte mit einem Knopf darin als Zeile. */
var ZEILEN='tr,li,div[data-id],article[data-id]';
function zeilenSchluessel(el){
  var eigen=el.getAttribute('data-id');
  if(eigen)return 'z'+eigen;
  if(!/^(TR|LI)$/.test(el.tagName))return null;
  var innen=el.querySelector('[data-id]');
  return innen?'i'+innen.getAttribute('data-id'):null;
}
function zeilenText(el){
  return (el.textContent||'').replace(/\d{1,2}:\d{2}(:\d{2})?/g,'').replace(/vor \d+ \w+/g,'').replace(/\s+/g,' ');
}
function zeilenVon(behaelter){
  /* Nur die unmittelbaren Zeilen dieses Behälters. */
  return $(behaelter).children(ZEILEN).not('.ist-fort').toArray();
}
function listeStand(behaelter){
  var stand={zeilen:{},reihen:[]};
  $.each(zeilenVon(behaelter),function(i,el){
    var k=zeilenSchluessel(el);
    if(k===null||stand.zeilen.hasOwnProperty(k))return;
    stand.zeilen[k]=zeilenText(el);
    stand.reihen.push({k:k,html:el.outerHTML,i:i});
  });
  return stand;
}
function listeAbgleichen(behaelter,alt){
  var neu=listeStand(behaelter);
  var nAlt=alt.reihen.length, nNeu=neu.reihen.length;
  if(!nAlt||!nNeu)return;
  var frisch=[],anders=[],fort=[];
  $.each(neu.reihen,function(_,r){
    if(!alt.zeilen.hasOwnProperty(r.k))frisch.push(r.k);
    else if(alt.zeilen[r.k]!==neu.zeilen[r.k])anders.push(r.k);
  });
  $.each(alt.reihen,function(_,r){ if(!neu.zeilen.hasOwnProperty(r.k))fort.push(r); });
  // Im Wesentlichen dieselbe Liste?
  if(frisch.length*2>nNeu||fort.length*2>nAlt)return;
  if(!frisch.length&&!anders.length&&!fort.length)return;

  var $z=$(zeilenVon(behaelter));
  $z.each(function(){
    var k=zeilenSchluessel(this);
    if(k===null)return;
    if(frisch.indexOf(k)>=0)$(this).addClass('ist-frisch');
    else if(anders.indexOf(k)>=0)$(this).addClass('ist-anders');
  });
  /* Entferntes kommt kurz als Schatten an seine Stelle zurück — ohne
     Funktion: Knöpfe gesperrt, für Vorleseprogramme unsichtbar. */
  $.each(fort,function(_,r){
    var $jetzt=$(zeilenVon(behaelter));
    if(!$jetzt.length)return;
    var $g=$(r.html).removeClass('ist-frisch ist-anders').addClass('ist-fort').attr('aria-hidden','true');
    $g.find('button,a,input,select,textarea').prop('disabled',true).attr('tabindex','-1');
    $g.find('[id]').addBack('[id]').removeAttr('id');
    if(r.i<$jetzt.length)$g.insertBefore($jetzt.eq(r.i));else $g.insertAfter($jetzt.last());
    setTimeout(function(){$g.remove();},460);
  });
}
/* Der Beobachter. Er sieht, wenn in einem Bereich Zeilen ausgetauscht
   werden, und vergleicht den Stand davor mit dem danach. Gemerkt wird je
   Bereich (der nächste Vorfahr mit id) der letzte Stand MIT Zeilen —
   dazwischen steht oft kurz „Lädt…", und verglichen wird über diese
   Pause hinweg.

   LISTE_RUHE: Hat zuletzt jemand in einem Filter getippt oder eine
   Auswahl umgestellt, ist die neue Liste eine ANDERE, keine geänderte —
   dann wird nur gemerkt, nicht verglichen. Erst der nächste Klick auf
   einen Knopf (eine Handlung) schaltet das Vergleichen wieder ein.
   Eingaben in einem Dialog zählen nicht: Dort füllt man ein Formular
   aus, und das Speichern danach ist genau die Handlung, deren Folge
   gezeigt werden soll. */
var LISTE_RUHE=false;
$(document).on('input change','select,input,textarea',function(){
  if(!$(this).closest('.i-modal-bg,.i-modal').length)LISTE_RUHE=true;
});
document.addEventListener('click',function(e){
  if($(e.target).closest('button,a,[role="button"],.i-btn').length)LISTE_RUHE=false;
},true);

function listenBeobachten(){
  var wurzel=document.getElementById('lsv07i-root');
  if(!wurzel||!window.MutationObserver)return;
  var offen={}, geplant=false, beobachter=null;
  function hatZeilen(knoten){
    for(var i=0;i<knoten.length;i++){
      var k=knoten[i];
      if(k.nodeType===1&&($(k).is(ZEILEN)||(k.querySelector&&k.querySelector(ZEILEN))))return true;
    }
    return false;
  }
  function lauf(){
    geplant=false;
    var ids=offen;offen={};
    $.each(ids,function(id,anker){
      if(!$.contains(document.documentElement,anker))return;
      var b=listeBehaelter(anker);
      if(!b)return;
      var alt=LISTEN[id];
      if(alt&&alt.reihen.length&&!LISTE_RUHE)listeAbgleichen(b,alt);
      var jetzt=listeStand(b);
      if(jetzt.reihen.length)LISTEN[id]=jetzt;
    });
    /* Die eigenen Änderungen (die Schatten entfernter Zeilen) sieht der
       Beobachter auch. Sie werden hier verworfen — genau diese und
       sofort. Ein Zeitfenster („die nächsten Millisekunden überhören")
       verschluckte auch echte Änderungen, wenn der Server schnell war:
       Dann fehlte der Stand, und beim nächsten Mal galt Altes als neu. */
    beobachter.takeRecords();
  }
  beobachter=new MutationObserver(function(aend){
    for(var i=0;i<aend.length;i++){
      var m=aend[i], b=m.target;
      if(b.nodeType!==1||$(b).closest(LISTEN_AUS).length)continue;
      if(!hatZeilen(m.addedNodes)&&!hatZeilen(m.removedNodes))continue;
      var anker=$(b).closest('[id]')[0];
      if(!anker||anker===wurzel)continue;
      offen[anker.id]=anker;
    }
    if(!geplant){
      for(var k in offen){ if(offen.hasOwnProperty(k)){geplant=true;break;} }
      if(geplant)setTimeout(lauf,0);
    }
  });
  beobachter.observe(wurzel,{childList:true,subtree:true});
}
/* Der Zeilen-Behälter in einem Bereich: der Bereich selbst, wenn die
   Zeilen unmittelbar in ihm liegen, sonst das tbody oder die Liste
   darin. Liegen MEHRERE Tabellen im selben Bereich, wird gar nicht
   verglichen — welche Zeile zu welcher Tabelle gehört, liesse sich nur
   raten, und geraten wird hier nicht. */
function listeBehaelter(anker){
  function mitSchluessel(el){
    return $(el).children(ZEILEN).filter(function(){return zeilenSchluessel(this)!==null;}).length>0;
  }
  if(mitSchluessel(anker))return anker;
  var kandidaten=$(anker).find('tbody,ul,ol,div').filter(function(){return mitSchluessel(this);});
  return kandidaten.length===1?kandidaten[0]:null;
}
$(listenBeobachten);

/* ══ MODAL ══════════════════════════════════════════════════════ */
/* Welches Modal über welchem liegt, richtete sich nach seiner Stelle in
   der Vorlage — alle teilen sich dieselbe Ebene. Öffnet eines ein
   zweites, das in der Datei davor steht, läge das zweite DAHINTER und
   wäre nicht zu bedienen. Darum ein Stapel: Wer zuletzt aufging, liegt
   oben. Die Zahlen bleiben unter denen der Hinweise (10000). */
var LSV_MODAL_STAPEL=[];

function openModal(id){
  var $m=$('#'+id);
  if(!$m.length) return;
  if(!$m.hasClass('open')){
    /* Erst einen alten Eintrag wegraeumen: Wer an closeModal vorbei
       geschlossen hat, hinterlaesst sonst eine Leiche im Stapel. */
    LSV_MODAL_STAPEL=$.grep(LSV_MODAL_STAPEL,function(x){return x!==id;});
    LSV_MODAL_STAPEL.push(id);
    $m.css('z-index', 1000 + LSV_MODAL_STAPEL.length);
  }
  $m.addClass('open');
  setTimeout(function(){lsvApplyFormDrafts();},60);
  lsvSaveModalState();
}
/* Modal schließen. Standardmäßig werden dabei auch die gemerkten
   Formular-Entwürfe ALLER Felder in diesem Modal gelöscht — das ist
   nach erfolgreichem Absenden korrekt (Daten sind gespeichert, ein
   späteres "Wiederherstellen" würde nur veraltete Werte zurückbringen).
   Beim reinen Abbrechen/Schließen OHNE Speichern (Abbrechen-Button,
   Klick auf den Hintergrund, Escape-Taste) wird keepDraft=true übergeben,
   damit noch nicht abgesendete Eingaben beim nächsten Öffnen erhalten
   bleiben, wie bisher. */
function closeModal(id,keepDraft){
  $('#'+id).removeClass('open show').css('z-index','');
  /* Wer den Dialog schliesst, lässt auch die roten Felder hinter sich —
     beim nächsten Öffnen soll er nicht mit alten Fehlern dastehen. */
  feldFehlerWeg($('#'+id).find('.i-feld-fehler'));
  LSV_MODAL_STAPEL=$.grep(LSV_MODAL_STAPEL,function(x){return x!==id;});
  lsvSaveModalState();
  if(!keepDraft) lsvClearModalFieldDrafts(id);
}
// Alle Formular-Entwürfe löschen, die zu Feldern INNERHALB eines
// bestimmten Modals gehören (per id-Attribut identifiziert).
function lsvClearModalFieldDrafts(modalId){
  var $modal=$('#'+modalId);
  if(!$modal.length) return;
  var ids=[];
  $modal.find('input[id], textarea[id], select[id]').each(function(){ ids.push(this.id); });
  if(ids.length) lsvClearFormDraft(ids);
}

$(document).on('click','[data-close]',function(){closeModal($(this).data('close'),true);});

/* Ein Modal geht nur zu, wenn jemand das ausdrücklich will: über das
   Kreuz, über Abbrechen oder Schließen, oder mit Escape.

   Ein Klick auf die Fläche daneben schliesst es NICHT. Das wäre bequem,
   geht aber regelmässig daneben: Wer etwas im Modal markiert und die
   Maus dabei über den Rand hinauszieht, lässt sie ausserhalb los — der
   Browser meldet den Klick dann auf dem gemeinsamen Elternelement, also
   auf der Fläche. Das Modal wäre zu und das Eingetippte weg, ohne dass
   jemand etwas angeklickt hätte. */
$(document).on('keydown',function(e){
  if(e.key!=='Escape')return;
  /* Nur das oberste, nicht alle auf einmal — sonst verschwände mit
     einer Rückfrage auch das Modal darunter. */
  while(LSV_MODAL_STAPEL.length){
    var id=LSV_MODAL_STAPEL[LSV_MODAL_STAPEL.length-1];
    if($('#'+id).hasClass('open')){closeModal(id,true);return;}
    LSV_MODAL_STAPEL.pop();   // ist anderweitig zugegangen
  }
  /* Rückfall für Modals, die an openModal vorbei geöffnet wurden. */
  var $offen=$('.i-ov.open');
  if(!$offen.length)return;
  var $oben=$offen.last();
  if($oben.attr('id'))closeModal($oben.attr('id'),true);
  else {$oben.removeClass('open');lsvSaveModalState();}
});

/* ── Handy: Tabellenzeilen aufklappen ───────────────────────────────
   Auf schmalen Bildschirmen zeigen Tabellenzeilen (z.B. einzelne
   Schwimmer) nur ihre erste Zelle (Name/Hauptinfo); ein Tipp darauf
   klappt die übrigen Angaben auf/zu (CSS siehe @media 600px).
   Tipps auf Bedienelemente in der Zeile (Buttons, Links) togglen
   NICHT, sondern öffnen nur. Dialoge sind ausgenommen.
   (Das frühere Einklappen der großen Hauptkarten wurde auf Wunsch
   wieder entfernt — die Karten sind immer offen, nur ihre Zeilen
   klappen.)                                                            */
function lsvIsPhone(){
  return window.matchMedia && window.matchMedia('(max-width:600px)').matches;
}
$(document).on('click','#lsv07i-root .i-tbl tbody td:first-child',function(e){
  if(!lsvIsPhone())return;
  var $tr=$(this).closest('tr');
  if($tr.closest('.i-ov').length)return;
  if($(e.target).closest('button,a,input,select,textarea,label,.i-btn').length){
    $tr.addClass('mob-open');
    return;
  }
  $tr.toggleClass('mob-open');
});

/* ══ ABRECHNUNG: welcher Weg gilt? ═══════════════════════════════
   Seit 9.5.0 gibt es EINEN Bereich „Abrechnung" (#i-sec-abr). Der Weg
   entscheidet nicht mehr, welcher Bereich angeboten wird, sondern was
   in diesem einen steht: entweder die Reiter mit ihren Panels, oder
   genau der Verweis nach draussen. Beides steht in der Seite, damit das
   Umschalten sofort greift.

   `data-abr` sagt, zu welchem Weg ein Teil gehört. Diese Funktion ist
   die einzige Stelle, die danach ein- und ausblendet. */
function lsvAbrModus(){
  return (window.LSV07I&&LSV07I.abrechnung_modus==='link')?'link':'intern';
}

/* Den Bereich in den Zustand bringen, den der Weg verlangt. */
function lsvAbrSichtStellen(){
  var $sec=$('#i-sec-abr');
  if(!$sec.length)return;
  var link=lsvAbrModus()==='link';
  $sec.find('[data-abr]').each(function(){
    $(this).toggle(($(this).attr('data-abr')==='link')===link);
  });
  if(link){
    /* Im Weg „link" steht hier nur der Verweis. Ein offenes Panel der
       Reiter wäre eine Ansicht, zu der keine Reiterleiste gehört —
       und der aktive Reiter müsste weg, sonst richtet sich die Reihe
       beim Zurückschalten nicht wieder ein. */
    $sec.children('.i-panel').not('[data-abr]').css('display','none');
    $sec.children('.i-tabs').find('.i-tab').removeClass('on');
  }else{
    lsvBereichEinrichten($sec);
  }
}

/* Den Weg anwenden — ohne Neuladen, damit der Admin das Ergebnis seiner
   Einstellung sieht, statt es glauben zu müssen. */
function lsvAbrModusAnwenden(modus){
  if(!window.LSV07I)window.LSV07I={};
  LSV07I.abrechnung_modus=(modus==='link')?'link':'intern';
  $('#lsv07i-root').attr('data-abr-modus',LSV07I.abrechnung_modus);
  lsvAbrSichtStellen();
}

/* ══ NAVIGATION (Hauptbereiche) ════════════════════════════════ */
/* Einen Bereich zeigen. Als eigene Funktion, weil ab 9.0.0 zwei Wege
   dorthin führen: die Hauptnavigation und die Kachel eines Bereichs, der
   mehrere Bereiche zusammenfasst (Kommunikation → Nachrichten, Tickets).
   Zwei Fassungen desselben Weges würden auseinanderlaufen. */
function lsvBereichZeigen(sec){
  if(!sec)return;
  /* Ein gemerkter Ort kann auf einen Bereich zeigen, den es nicht mehr
     gibt — „Trainer" und „Verwaltung" sind seit 9.5.0 in der
     Abrechnung aufgegangen. Dann dorthin, statt in eine leere Seite. */
  if(sec==='t'||sec==='v')sec='abr';
  /* Die Nachrichten gibt es seit 9.11.0 nicht mehr — dann zu den Tickets. */
  if(sec==='n')sec='tk';
  $('.i-nb').removeClass('on');
  /* `data-secs` nennt die Bereiche, die dieselbe Schaltfläche vertritt —
     sonst stünde die Navigation bei „Tickets" auf keiner Schaltfläche. */
  $('.i-nb[data-sec="'+sec+'"],.i-nb[data-secs~="'+sec+'"]').addClass('on');
  // Alle Sections verstecken, gewählte zeigen
  $('.i-sec').css('display','none');
  einblenden($('#i-sec-'+sec).css('display','block'));
  /* Die Kacheln innerhalb des Bereichs auf den gezeigten Bereich
     stellen (Kommunikation). */
  $('.i-secbtn').removeClass('on').filter('[data-sec="'+sec+'"]').addClass('on');
  // Letzten Ort merken (für Wiederherstellung nach Seiten-Neuladen)
  lsvSaveLocation(sec, null);
  /* Den Bereich einrichten (Gruppe aufmachen, ersten Reiter aktivieren)
     — erst JETZT, nicht beim Start. Ein Reiterklick holt die Daten
     seines Panels; beim Start über alle Bereiche zu gehen hiesse, Daten
     aus Bereichen zu holen, die zu sind. Wer Triathlon nie öffnet, soll
     auch keine Triathlon-Daten in seinen Browser bekommen. */
  lsvBereichEinrichten($('#i-sec-'+sec));
  /* Die Abrechnung danach noch auf ihren Weg stellen: Das Einrichten
     oben blendet jedes Panel aus, das nicht zum ersten Reiter gehört —
     auch den Verweis. */
  if(sec==='abr')lsvAbrSichtStellen();
  // Lazy-Load
  if(sec==='home'){homeLaden();homeBenBadge();}
  if(sec==='s')loadSchwimmen();
  if(sec==='a'&&!S.adminDone)loadAdmin();
  /* Die eigenen Stammdaten: Darin stehen Stundensatz und Pauschalen,
     mit denen die offene Abrechnung rechnet — nicht erst, wenn der
     Reiter „Stammdaten" aufgeht. Die eingereichten Abrechnungen holt
     dagegen ihr eigener Reiter (siehe Reiterklick); sie gehören einem
     anderen Konto und müssen nicht geholt werden, bloss weil jemand
     seine eigene Abrechnung öffnet. */
  if(sec==='abr'&&$('#sd-satz').length)loadStammdaten();
  if(sec==='tk')loadTickets();
  if(sec==='tri'&&!S_tri.done)loadTriathlon();
  if(sec==='fit'&&!S_fit.done)loadFitness();
}

$(document).on('click','.i-nb, #lsv07i-logo',function(){
  lsvBereichZeigen($(this).data('sec'));
});

/* ══ LETZTEN ORT MERKEN (localStorage, 1 Stunde gültig) ═══════════════
   Speichert Bereich + optional aktiven Tab, damit man nach einem
   versehentlichen Neuladen nicht auf der Startseite landet, sondern dort
   weitermacht, wo man war. Nach 1 Stunde verfällt der gespeicherte Ort. */
var LSV_LOC_KEY='lsv07i_last_location';
var LSV_LOC_TTL=60*60*1000; // 1 Stunde in Millisekunden

function lsvSaveLocation(sec, panel){
  // Während der Start-/Wiederherstellungsphase nichts speichern: die
  // automatischen Tab-Klicks der Initialisierung (lsvInitTabs) und der
  // Orts-Wiederherstellung würden sonst den vom Nutzer gemerkten Ort
  // überschreiben, BEVOR er wiederhergestellt wurde. (Das war der Grund,
  // warum man nach dem Neuladen immer an derselben Stelle landete.)
  if(window.__lsvBooting) return;
  try{
    var prev={};
    try{ prev=JSON.parse(localStorage.getItem(LSV_LOC_KEY))||{}; }catch(e){}
    // Beim reinen Bereichswechsel den gemerkten Tab zurücksetzen, außer der
    // Bereich bleibt derselbe (dann Tab beibehalten).
    var panelToStore = panel;
    if(panel===null){ panelToStore = (prev.sec===sec) ? (prev.panel||null) : null; }
    localStorage.setItem(LSV_LOC_KEY, JSON.stringify({ sec:sec, panel:panelToStore, ts:Date.now() }));
  }catch(e){ /* localStorage nicht verfügbar (privater Modus o.ä.) – kein Problem */ }
}

function lsvReadLocation(){
  try{
    var raw=localStorage.getItem(LSV_LOC_KEY);
    if(!raw)return null;
    var loc=JSON.parse(raw);
    if(!loc||!loc.sec||!loc.ts)return null;
    if(Date.now()-loc.ts > LSV_LOC_TTL){ localStorage.removeItem(LSV_LOC_KEY); return null; }
    return loc;
  }catch(e){ return null; }
}

/* ══ FORMULAR-AUTOSAVE (sessionStorage, 3 Minuten gültig) ═══════════════
   Speichert vom Nutzer eingegebene Werte, damit sie nach einem
   versehentlichen Neuladen noch da sind. Nach 3 Minuten Inaktivität
   verfallen die Entwürfe.

   Wichtige Design-Entscheidungen zur Sicherheit:
   - Es werden NUR echte Nutzereingaben gespeichert ('input'/'change').
     Programmatisches Befüllen per .val() (z.B. beim Öffnen eines
     Bearbeiten-Modals) löst diese Events nicht aus und wird daher NICHT
     als Entwurf gespeichert.
   - Wiederhergestellt wird ein Wert nur, wenn das Feld leer ist bzw. noch
     seinen ursprünglichen Standardwert hat — so werden weder geladene
     Bearbeiten-Daten noch berechnete Vorgaben (Datum, Jahr) überschrieben.
   - Such-, Filter- und als data-no-save markierte Felder werden ignoriert.
   - Bank- und Zugangsdaten (IBAN, BIC, Empfänger, Passwörter, Tokens) und
     eingefügte Listen (CSV) werden NIE gespeichert — sie lägen sonst im
     Klartext im Browser, auch auf geteilten Rechnern.
   - sessionStorage statt localStorage: Der Entwurf überlebt ein Neuladen,
     aber nicht das Schließen des Tabs. Der Schlüssel enthält die
     Nutzer-ID, damit nach einem Kontowechsel im selben Tab nichts beim
     Nächsten auftaucht. */
var LSV_FORM_KEY='lsv07i_form_drafts_'+((window.LSV07I&&LSV07I.user_id)||0);
var LSV_FORM_STORE=(function(){try{return window.sessionStorage;}catch(e){return null;}})();
// Alte Entwürfe aus localStorage (frühere Versionen) entfernen
try{ localStorage.removeItem('lsv07i_form_drafts'); }catch(e){}
var LSV_FORM_TTL=3*60*1000; // 3 Minuten

// Feld-IDs, die NICHT gespeichert werden (Filter/Suche/Auswahl-Steuerungen)
var LSV_FORM_SKIP=/^(.*-(suche|search|filter|sel|f-|von|bis|monat|jahr|datum)$|.*-(suche|filter)-.*|pers-suche|kw-jahr-sel|vw-filter)/;
// Felder mit sensiblen Inhalten — nie zwischenspeichern
var LSV_FORM_GEHEIM=/(iban|bic|empfaenger|kontoinhaber|konto|pass|pw|token|secret|geheim|csv|paste|import)/i;

function lsvFormFieldEligible(el){
  if(!el || !el.id) return false;
  var tag=el.tagName;
  if(tag!=='INPUT' && tag!=='TEXTAREA' && tag!=='SELECT') return false;
  if(tag==='INPUT'){
    var ty=(el.type||'text').toLowerCase();
    if(ty==='password'||ty==='hidden'||ty==='file'||ty==='checkbox'||ty==='radio'||ty==='search') return false;
    // Datums-/Zeit-/Monatsfelder haben meist sinnvolle Vorgaben → auslassen
    if(ty==='date'||ty==='month'||ty==='time'||ty==='week') return false;
  }
  if(el.getAttribute && el.getAttribute('data-no-save')!==null && el.getAttribute('data-no-save')!==undefined && el.hasAttribute('data-no-save')) return false;
  if(LSV_FORM_SKIP.test(el.id)) return false;
  if(LSV_FORM_GEHEIM.test(el.id)||LSV_FORM_GEHEIM.test(el.name||'')) return false;
  if((el.autocomplete||'').indexOf('cc-')===0) return false;
  return true;
}

function lsvSaveFormDraft(el){
  if(!lsvFormFieldEligible(el)||!LSV_FORM_STORE) return;
  try{
    var store={};
    try{ store=JSON.parse(LSV_FORM_STORE.getItem(LSV_FORM_KEY))||{}; }catch(e){}
    if(!store.fields) store={ fields:{}, ts:Date.now() };
    store.fields[el.id]=el.value;
    store.ts=Date.now();
    LSV_FORM_STORE.setItem(LSV_FORM_KEY, JSON.stringify(store));
  }catch(e){}
}

function lsvReadFormDrafts(){
  if(!LSV_FORM_STORE) return null;
  try{
    var raw=LSV_FORM_STORE.getItem(LSV_FORM_KEY);
    if(!raw)return null;
    var store=JSON.parse(raw);
    if(!store||!store.fields||!store.ts)return null;
    if(Date.now()-store.ts > LSV_FORM_TTL){ LSV_FORM_STORE.removeItem(LSV_FORM_KEY); return null; }
    return store.fields;
  }catch(e){ return null; }
}

// Einen einzelnen Wert nur setzen, wenn das Feld aktuell "leer/unberührt" ist,
// damit geladene Daten oder Standardwerte nicht überschrieben werden.
function lsvRestoreField(id, val){
  var $f=$('#'+id.replace(/([:.\[\],])/g,'\\$1'));
  if(!$f.length || val==null || val==='') return;
  var cur=$f.val();
  if(cur===''||cur==null){ $f.val(val); }
}

// Alle gespeicherten Entwürfe auf aktuell leere Felder anwenden.
function lsvApplyFormDrafts(){
  var f=lsvReadFormDrafts();
  if(!f) return;
  Object.keys(f).forEach(function(id){ lsvRestoreField(id, f[id]); });
}

// Nutzereingaben global mitschneiden (delegiert, erfasst auch später
// eingefügte Felder). Kein Speichern bei programmatischem .val().
$(document).on('input change', 'input, textarea, select', function(){
  lsvSaveFormDraft(this);
});

// Entwürfe einzelner Felder löschen (nach erfolgreichem Absenden), damit
// bereits gespeicherte Eingaben nicht erneut auftauchen. Ohne Argument
// werden alle Entwürfe verworfen.
function lsvClearFormDraft(ids){
  if(!LSV_FORM_STORE) return;
  try{
    if(!ids){ LSV_FORM_STORE.removeItem(LSV_FORM_KEY); return; }
    var store=JSON.parse(LSV_FORM_STORE.getItem(LSV_FORM_KEY)||'null');
    if(!store||!store.fields) return;
    (Array.isArray(ids)?ids:[ids]).forEach(function(id){ delete store.fields[id]; });
    LSV_FORM_STORE.setItem(LSV_FORM_KEY, JSON.stringify(store));
  }catch(e){}
}

/* ══ GEÖFFNETES FORMULAR-FENSTER MERKEN (localStorage, 3 Minuten) ═════
   Damit ein offenes Eingabe-Fenster (Modal) nach einem Neuladen wieder
   erscheint. Es werden nur Fenster gemerkt, die tatsächlich Eingabefelder
   enthalten – reine Detail-/Bestätigungs-Dialoge sollen nicht wieder
   aufpoppen. Nutzt denselben 3-Minuten-Ablauf wie die Formular-Entwürfe. */
var LSV_MODAL_KEY='lsv07i_open_modal';

// Enthält ein Modal echte Eingabefelder (nicht nur Buttons/Text)?
function lsvModalHasInputs($m){
  var has=false;
  $m.find('input, textarea, select').each(function(){
    if(lsvFormFieldEligible(this)){ has=true; return false; }
  });
  return has;
}

function lsvSaveModalState(){
  try{
    // Das oberste offene Modal mit Eingabefeldern merken.
    var id=null;
    $('.i-ov.open').each(function(){
      if(this.id && lsvModalHasInputs($(this))) id=this.id;
    });
    if(id){
      localStorage.setItem(LSV_MODAL_KEY, JSON.stringify({ id:id, ts:Date.now() }));
    }else{
      localStorage.removeItem(LSV_MODAL_KEY);
    }
  }catch(e){}
}

function lsvReadOpenModal(){
  try{
    var raw=localStorage.getItem(LSV_MODAL_KEY);
    if(!raw)return null;
    var m=JSON.parse(raw);
    if(!m||!m.id||!m.ts)return null;
    if(Date.now()-m.ts > LSV_FORM_TTL){ localStorage.removeItem(LSV_MODAL_KEY); return null; }
    return m;
  }catch(e){ return null; }
}

/* ══ STARTSEITE ═════════════════════════════════════════════════════
   Profilzeile, Trainings-Statistik, Top-5-Liste, Schnellzugriffe und
   die drei Info-Kacheln. Alle Daten kommen aus class-ajax-home.php. */

function homeLaden(){
  homeTrainings();
  homeTop5();
  homeUebersicht();
  loadHomeWidgets();
  homeZieleStellen();
}

/* ── 9.47.0: Kacheln der Startseite führen zu ihrer Seite ───────────
   Letzte Trainings → Mannschaftsbuch, Beste Schwimmer → Bestzeiten,
   Abrechnung → Meine Abrechnung (das Quartal der Kachel), Nächster
   Wettkampf → Termine, Nächstes Training → Trainingspläne. Klickbar
   wird eine Kachel nur, wenn es die Seite für diesen Nutzer gibt —
   ohne Recht kein Zeiger und kein Sprung ins Leere. */
var HOME_ZIELE={
  'home-karte-training':{sw:'i-p-mb'},
  'home-karte-top':     {sw:'i-p-bz'},
  'home-info-wk':       {sw:'i-p-wk'},
  'home-info-tr':       {sw:'i-p-tp'},
  'home-info-abr':      {abr:'i-p-tr-abr'}
};
var HOME_ABR={quartal:'',jahr:0,vorhanden:false};
function homeZielDa(z){
  if(z.sw) return $('#i-sec-s .i-subtabs .i-tab[data-panel="'+z.sw+'"]').length>0;
  if(z.abr) return $('#i-sec-abr').length>0
    && (lsvAbrModus()==='link' || $('#i-sec-abr .i-tab[data-panel="'+z.abr+'"]').length>0);
  return false;
}
function homeZieleStellen(){
  $.each(HOME_ZIELE,function(id,z){
    var $k=$('#'+id); if(!$k.length) return;
    var da=homeZielDa(z);
    $k.toggleClass('i-home-ziel',da);
    if(da) $k.attr({role:'link',tabindex:'0'});
    else $k.removeAttr('role tabindex');
  });
}
function homeZielOeffnen(id){
  var z=HOME_ZIELE[id]; if(!z||!homeZielDa(z)) return false;
  if(z.sw) return swReiterOeffnen(z.sw);
  lsvBereichZeigen('abr');
  if(lsvAbrModus()==='link') return true;           // dort steht nur der Verweis
  $('#i-sec-abr .i-tab[data-panel="'+z.abr+'"]').first().trigger('click');
  if(HOME_ABR.quartal){
    $('#tr-quartal').val(HOME_ABR.quartal);
    if(HOME_ABR.jahr) $('#tr-jahr').val(HOME_ABR.jahr);
    /* Nur eine vorhandene Abrechnung laden — angelegt wird erst, wenn
       der Nutzer selbst auf „Laden / Erstellen" drückt. */
    if(HOME_ABR.vorhanden) $('#tr-laden').trigger('click');
  }
  return true;
}
$(document).on('click','.i-home-ziel',function(e){
  /* Bedienelemente in der Kachel (Mannschaftsauswahl) bleiben, was sie sind. */
  if($(e.target).closest('select,input,button,a,label,textarea').length) return;
  homeZielOeffnen(this.id);
});
$(document).on('keydown','.i-home-ziel',function(e){
  if(e.target!==this) return;
  if(e.which===13||e.which===32){ e.preventDefault(); homeZielOeffnen(this.id); }
});

/* ── Letzte 5 Trainings ─────────────────────────────────────────── */
function homeTrainings(auswahl){
  var $karte=$('#home-karte-training');
  if(!$karte.length)return;
  var daten=auswahl?{auswahl:auswahl}:{};
  // Eine fehlgeschlagene Anfrage darf den Block NICHT verschwinden lassen:
  // Vorher wurde die ganze Karte ausgeblendet — mitsamt der Auswahlliste,
  // über die man es erneut hätte versuchen können. Danach kam sie bis zum
  // Neuladen der Seite nicht mehr zurück. Jetzt bleibt die Karte stehen und
  // sagt, was los ist.
  var homeFehler=function(text){
    $karte.show();
    $('#home-training-inhalt').html('<div class="i-trbalken-leer">'
      +esc(text||'Die Trainings konnten nicht geladen werden.')+'</div>');
  };
  ajax('lsv07i_home_team_stats',daten).done(function(r){
    if(!r||!r.success){
      homeFehler((r&&r.data&&r.data.message)||'Die Trainings konnten nicht geladen werden.');
      return;
    }
    var g=r.data.gruppen||[];
    /* Steht ein Grund dabei, warum es keine Mannschaften gibt, wird er
       gezeigt statt die Kachel wortlos verschwinden zu lassen — sonst sucht
       man die Auswahl und findet nichts, ohne je zu erfahren, warum. */
    if(!g.length){
      if(r.data.fehler){homeFehler(r.data.fehler);}else{$karte.hide();}
      return;
    }
    $karte.show();

    /* Die Auswahl wird IMMER gefüllt und gezeigt, sobald es überhaupt eine
       Gruppe gibt. Vorher erschien sie erst ab zwei Gruppen — wer nur eine
       hatte, sah gar keine Auswahl und konnte auch nichts wechseln, sobald
       später eine zweite dazukam, ohne die Seite neu zu laden. Und sie war
       leer, wenn eine Antwort einmal ohne Gruppenliste kam. */
    var $sel=$('#home-gruppe-sel');
    if(g.length){
      var mehrereSparten=false,erste=g[0].sparte;
      $.each(g,function(i,x){ if(x.sparte!==erste) mehrereSparten=true; });
      var opt='';
      $.each(g,function(i,x){
        var name=mehrereSparten?(homeSparteName(x.sparte)+': '+x.name):x.name;
        opt+='<option value="'+esc(x.wert)+'">'+esc(name)+'</option>';
      });
      $sel.html(opt).show();
      // .val() greift nur, wenn es die Option wirklich gibt — sonst bliebe
      // die Auswahl leer und wirkte wie „nicht auswählbar".
      if(r.data.auswahl&&$sel.find('option[value="'+r.data.auswahl.replace(/"/g,'\\"')+'"]').length){
        $sel.val(r.data.auswahl);
      }
    } else {
      $sel.hide();
    }

    // Ein Hinweis unter den Balken, wenn beim Zusammensuchen etwas fehlte.
    var hinweis=r.data.fehler
      ? '<div class="i-notice i-notice-a" style="margin-top:10px;font-size:12px">'+esc(r.data.fehler)+'</div>'
      : '';
    var tr=r.data.trainings||[];
    if(!tr.length){
      $('#home-training-inhalt').html('<div class="i-trbalken-leer">'
        +(r.data.fehler?esc(r.data.fehler):'Für diese Gruppe wurden noch keine Trainings erfasst.')
        +'</div>');
      return;
    }
    var h='<div class="i-trbalken">';
    $.each(tr,function(i,t){
      var hoehe=t.ausgefallen?100:Math.max(t.quote,3);
      var wert=t.ausgefallen?'Ausfall':(t.gesamt?t.anwesend+'/'+t.gesamt:'–');
      h+='<div class="i-trbalken-spalte'+(t.ausgefallen?' ausfall':'')+'">'
        +'<div class="i-trbalken-saeule" title="'+esc(de(t.training_datum)+' · '+wert)+'">'
        +'<div class="i-trbalken-wert">'+esc(wert)+'</div>'
        +'<div class="i-trbalken-fuell" style="height:'+hoehe+'%"></div>'
        +'</div>'
        +'<div class="i-trbalken-datum">'+esc(deKurz(t.training_datum))+'</div>'
        +'</div>';
    });
    // Fehlende Termine als leere Spalten, damit das Raster nicht springt
    for(var i=tr.length;i<5;i++){
      h+='<div class="i-trbalken-spalte"><div class="i-trbalken-saeule"></div>'
        +'<div class="i-trbalken-datum">–</div></div>';
    }
    h+='</div>'+hinweis;
    $('#home-training-inhalt').html(h);
  }).fail(function(xhr){ homeFehler(errMsg(xhr)); });
}

function homeSparteName(s){
  return {schwimmen:'Schwimmen',triathlon:'Triathlon',fitness:'Fitness'}[s]||s;
}

// Kurzes Datum für die Balkenbeschriftung: 14.03.
function deKurz(d){
  if(!d)return '';
  var t=String(d).split('-');
  return t.length===3?(t[2]+'.'+t[1]+'.'):d;
}

$(document).on('change','#home-gruppe-sel',function(){
  homeTrainings($(this).val());
});

/* ── Bester Schwimmer je Mannschaft (9.33.0) ────────────────────── */
function homeTop5(){
  var $karte=$('#home-karte-top');
  if(!$karte.length)return;
  ajax('lsv07i_home_top_swimmers').done(function(r){
    if(!r||!r.success){$karte.hide();return;}
    var liste=r.data.swimmer||[];
    if(!liste.length){$karte.hide();return;}
    $karte.show();
    var h='<div class="i-toplist i-toplist-mann">';
    $.each(liste,function(i,s){
      var n=parseInt(s.strecken,10)||0;
      h+='<div class="i-toprang">'
        +'<div class="i-toprang-txt">'
        +'<div class="i-toprang-mann">'+esc(s.mannschaft_name||'')+'</div>'
        +'<div class="i-toprang-name">'+esc(s.name)+'</div>'
        +'<div class="i-toprang-sub">'+n+(n===1?' Strecke':' Strecken')+' mit Bestzeit</div>'
        +'</div>'
        +'<span class="i-toprang-punkte" title="Summe der Bestzeiten">'+esc(s.summe_text||'')+'</span>'
        +'</div>';
    });
    h+='</div>';
    $('#home-top-inhalt').html(h);
  }).fail(function(){ $karte.hide(); });
}

/* ── Die drei Info-Kacheln ──────────────────────────────────────── */
function homeUebersicht(){
  ajax('lsv07i_home_uebersicht').done(function(r){
    if(!r||!r.success)return;
    var d=r.data;

    // Abrechnung
    var a=d.abrechnung||{};
    HOME_ABR={quartal:a.quartal||'',jahr:parseInt(a.jahr,10)||0,vorhanden:!!a.vorhanden};
    $('#home-abr-quartal').text((a.quartal||'')+' '+(a.jahr||''));
    if(a.vorhanden){
      $('#home-abr-betrag').html(eur(a.summe));
      var st={entwurf:['Entwurf','#64748b'],eingereicht:['Eingereicht','#d97706'],
              genehmigt:['Genehmigt','#16a34a'],zurueck:['Zurückgegeben','#b91c1c']}[a.status];
      $('#home-abr-status').html(st
        ?'<span style="color:'+st[1]+'">'+st[0]+'</span>'
        :'<span class="i-muted">gemischter Status</span>');
    } else {
      $('#home-abr-betrag').text('–');
      $('#home-abr-status').html('<span class="i-muted">noch nicht angelegt</span>');
      $('#home-info-abr').toggle(!!LSV07I.is_trainer);
    }

    // Nächster Wettkampf
    var w=d.naechster_wettkampf;
    if(w){
      $('#home-wk-name').text(w.name);
      var zeitraum=w.datum_von===w.datum_bis?de(w.datum_von):de(w.datum_von)+' – '+de(w.datum_bis);
      $('#home-wk-datum').text(w.ort?zeitraum+' · '+w.ort:zeitraum);
    } else {
      $('#home-wk-name').html('<span class="i-muted">keiner geplant</span>');
      $('#home-wk-datum').html('&nbsp;');
    }

    // Nächstes Training
    var t=d.naechstes_training;
    if(t){
      $('#home-tr-datum').text(homeTagLabel(t.datum)+', '+t.zeit_von+' Uhr');
      var sub=[t.gruppe];
      if(t.zeit_bis)sub.push('bis '+t.zeit_bis+' Uhr');
      $('#home-tr-sub').text(sub.filter(Boolean).join(' · '));
    } else {
      $('#home-tr-datum').html('<span class="i-muted">kein Termin hinterlegt</span>');
      $('#home-tr-sub').html('&nbsp;');
    }
  });
}

// "heute" / "morgen" / "Mo, 17.03." — je nach Abstand zum aktuellen Tag
function homeTagLabel(datum){
  if(!datum)return '';
  var teile=String(datum).split('-');
  if(teile.length!==3)return datum;
  var d=new Date(+teile[0],+teile[1]-1,+teile[2]);
  var heute=new Date(); heute.setHours(0,0,0,0);
  var tage=Math.round((d-heute)/86400000);
  if(tage===0)return 'heute';
  if(tage===1)return 'morgen';
  var wt=['So','Mo','Di','Mi','Do','Fr','Sa'][d.getDay()];
  return wt+', '+deKurz(datum);
}

/* ── Schnellzugriffe (App-Icons) ────────────────────────────────── */
var HomeW={available:[],active:[]};

function loadHomeWidgets(){
  ajax('lsv07i_home_widgets_get').done(function(r){
    if(!r||!r.success)return;
    HomeW.available=r.data.available||[];
    HomeW.active=r.data.active||[];
    renderHomeWidgets();
  });
}

function renderHomeWidgets(){
  var $grid=$('#home-widgets-grid');
  if(!$grid.length)return;
  if(!HomeW.active.length){
    $grid.html('<div class="i-muted" style="grid-column:1/-1;padding:6px 0">'
      +'Noch keine Schnellzugriffe gewählt — über das Zahnrad oben unter „Widgets“ auswählen.</div>');
    return;
  }
  var byId={}; $.each(HomeW.available,function(i,w){byId[w.id]=w;});
  var h='';
  $.each(HomeW.active,function(i,id){
    var w=byId[id]; if(!w)return;
    var tabAttr=w.tab?(' data-tab="'+esc(w.tab)+'"'):'';
    h+='<a class="i-appicon i-appicon-'+esc(w.bereich)+' i-home-tile" tabindex="0"'
      +' data-jump="'+esc(w.jump)+'"'+tabAttr+' title="'+esc(w.label)+'">'
      +'<span class="i-appicon-kachel">'+homeWidgetIcon(w.bereich,w.id,w.icon)+'</span>'
      +'<span class="i-appicon-name">'+esc(w.kurz||w.label)+'</span>'
      +'</a>';
  });
  $grid.html(h);
}

/* Die Symbole der Schnellzugriffe.
   WELCHES Symbol ein Schnellzugriff trägt, sagt der Katalog auf dem
   Server (`icon`) — hier stehen nur die Formen. Vorher stand hier eine
   Liste von Kachel-IDs; sie musste bei jedem neuen Schnellzugriff
   nachgezogen werden und tat es nicht. Die Namen sind dieselben wie in
   lsv07i_navsvg(), damit Kachel und Reiter dasselbe Zeichen führen. */
var LSV_IKONEN = null;
function lsvIkonen(){
  if(LSV_IKONEN) return LSV_IKONEN;
  function sv(inhalt){
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"'
      +' stroke-linecap="round" stroke-linejoin="round">'+inhalt+'</svg>';
  }
  LSV_IKONEN={
    gruppe:  sv('<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>'),
    haken:   sv('<polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>'),
    pokal:   sv('<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M6 3h12v6a6 6 0 0 1-12 0z"/><path d="M12 15v4M8 21h8"/>'),
    stoppuhr:sv('<circle cx="12" cy="13" r="8"/><path d="M12 13V9M9 2h6"/>'),
    tausch:  sv('<polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>'),
    blatt:   sv('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="9" y1="13" x2="15" y2="13"/><line x1="9" y1="17" x2="13" y2="17"/>'),
    geld:    sv('<line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>'),
    brief:   sv('<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>'),
    mail:    sv('<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m2 7 10 6 10-6"/>'),
    ausweis: sv('<rect x="2" y="4" width="20" height="16" rx="2"/><circle cx="9" cy="11" r="2.5"/><path d="M5 17c.7-1.6 2.2-2.5 4-2.5s3.3.9 4 2.5"/><line x1="15.5" y1="10" x2="19" y2="10"/><line x1="15.5" y1="13.5" x2="19" y2="13.5"/>'),
    rad:     sv('<circle cx="6" cy="17" r="3"/><circle cx="18" cy="17" r="3"/><path d="m6 17 4-9 8 9"/><path d="m10 8 4-3"/>'),
    hantel:  sv('<path d="M6 4v16M18 4v16M4 8h4M4 12h4M4 16h4M16 8h4M16 12h4M16 16h4M8 12h8"/>'),
    welle:   sv('<path d="M2 16c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 4 2 2-2 4-2"/><path d="M2 20c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 4 2 2-2 4-2"/><circle cx="17" cy="7" r="3"/>'),
    schwimmer:sv('<path d="M2 16c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 4 2 2-2 4-2"/><path d="M2 20c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 4 2 2-2 4-2"/><circle cx="17" cy="7" r="3"/>'),
    buch:    sv('<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/><line x1="9" y1="7" x2="16" y2="7"/><line x1="9" y1="11" x2="14" y2="11"/>'),
    attest:  sv('<path d="M9 2h6v3h4v17H5V5h4z"/><line x1="12" y1="10" x2="12" y2="16"/><line x1="9" y1="13" x2="15" y2="13"/>'),
    person:  sv('<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/>'),
    kalender:sv('<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>'),
    uhr:     sv('<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/>'),
    zahnrad: sv('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>'),
    schild:  sv('<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><polyline points="9 12 11 14 15 10"/>'),
    import:  sv('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>'),
    log:     sv('<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><circle cx="3.5" cy="6" r="1.2" fill="currentColor"/><circle cx="3.5" cy="12" r="1.2" fill="currentColor"/><circle cx="3.5" cy="18" r="1.2" fill="currentColor"/>'),
    glocke:  sv('<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>'),
    kasse:   sv('<rect x="2" y="6" width="20" height="13" rx="2"/><path d="M2 10h20"/><circle cx="17" cy="15" r="1.4"/>'),
    stern:   sv('<polygon points="12 2 15.1 8.6 22 9.6 17 14.5 18.2 21.5 12 18.2 5.8 21.5 7 14.5 2 9.6 8.9 8.6 12 2"/>'),
    ticket:  sv('<path d="M20 12V8H4v4a2 2 0 0 1 0 4v4h16v-4a2 2 0 0 1 0-4z"/><path d="M9 8v8M15 8v8"/>')
  };
  return LSV_IKONEN;
}

/* Das Symbol einer Kachel: ihr eigenes, sonst das des Bereichs. Die
   Bereichsfarbe kommt über die CSS-Klasse dazu. */
function homeWidgetIcon(bereich, id, icon){
  var I=lsvIkonen();
  if(icon && I[icon]) return I[icon];
  return I[{s:'welle', tri:'rad', fit:'hantel', abr:'geld',
            n:'brief', tk:'ticket', a:'zahnrad'}[bereich]] || I.welle;
}

// Klick (und Enter) auf Kachel/App-Icon: Bereich wechseln, ggf. Tab öffnen
$(document).on('click','.i-home-tile',function(){
  var sec=$(this).data('jump');
  var tab=$(this).data('tab');
  if(!sec)return;
  /* Über lsvBereichZeigen, nicht über einen Klick auf die
     Schaltfläche: Der Abrechnungsweg kann einen Bereich gerade nicht
     anbieten, und alte Bereiche werden umgeleitet. Das weiss diese
     Funktion, und nur sie. */
  if(tab&&MB_TEILE[tab]){ mbTeilOeffnen(tab); return; }   // jetzt im Mannschaftsbuch
  lsvBereichZeigen(sec);
  if(tab){
    setTimeout(function(){ $('.i-tab[data-panel="'+tab+'"]').trigger('click'); },100);
  }
});
$(document).on('keydown','.i-appicon',function(e){
  if(e.which===13||e.which===32){ e.preventDefault(); $(this).trigger('click'); }
});

/* ── Profilzeile: Benachrichtigungen-Knopf und ungelesene Anzahl ── */
$(document).on('click','#home-btn-ben',function(){
  openModal('m-ben');
  loadBenListe();
});

/* Der rote Zähler an der Glocke. Gesetzt wird er aus einer Zahl, die
   vom Server kommt — nie aus einer selbst gezählten Liste. */
var BEN_ZAHL_ALT=null;
function benZaehlerSetzen(c){
  var $b=$('#home-ben-badge');
  if(!$b.length)return;
  c=parseInt(c||0,10);
  if(c>0)$b.text(c>99?'99+':c).show(); else $b.hide();
  /* Steigt die Zahl, pulst sie einmal: Es ist etwas dazugekommen. Beim
     ersten Mal und beim Sinken nicht — weniger ist keine Meldung. */
  if(BEN_ZAHL_ALT!==null&&c>BEN_ZAHL_ALT){
    $b.removeClass('ist-puls');
    void ($b[0]&&$b[0].offsetWidth);
    $b.addClass('ist-puls');
  }
  BEN_ZAHL_ALT=c;
}

function homeBenBadge(){
  if(!$('#home-ben-badge').length)return;
  ajax('lsv07i_ben_unread_count',null,{still:true}).done(function(r){
    if(r&&r.success)benZaehlerSetzen(r.data&&r.data.count);
  });
}

/* ══ BENACHRICHTIGUNGEN: BEIM START AUFPLOPPEN ════════════════════
   Eine Benachrichtigung, die nur hinter der Glocke steht, liest
   niemand — man müsste erst auf den roten Punkt achten. Darum ploppt
   sie beim Start auf, und zwar solange, bis sie als gelesen markiert
   ist.

   Drei Regeln:
   • Es ploppt nur das UNGELESENE auf. Was gelesen ist, steht bei der
     Glocke, nicht im Weg.
   • „Später" schliesst nur das Fenster. Gelesen ist dadurch nichts,
     also ploppt es beim nächsten Start wieder auf — sonst hätte man
     eine Benachrichtigung mit einem Klick für immer weggewischt,
     ohne sie gelesen zu haben.
   • Zähler und Fenster kommen aus derselben Antwort. Zwei Anfragen
     wären zwei Zeitpunkte; dann stünde womöglich eine 1 an der
     Glocke, zu der kein Fenster gehört. */
var BEN={offen:[]};

function benStartPopup(){
  if(!$('#m-ben-pop').length)return;
  ajax('lsv07i_ben_ungelesen',null,{still:true}).done(function(r){
    if(!r||!r.success)return;
    benZaehlerSetzen(r.data&&r.data.count);
    BEN.offen=(r.data&&r.data.benachrichtigungen)||[];
    if(!BEN.offen.length)return;
    benPopZeichnen();
    openModal('m-ben-pop');
  });
}

function benPopZeichnen(){
  var n=BEN.offen.length;
  $('#ben-pop-ttl').text(n===1?'Neue Benachrichtigung'
                               :n+' neue Benachrichtigungen');
  $('#ben-pop-alle').toggle(n>1);
  var h='';
  $.each(BEN.offen,function(_,b){
    h+='<div class="i-card ben-pop-z" data-id="'+b.id+'" style="margin-bottom:10px">'
      +'<div class="i-card-hd">'+esc(b.titel)
      +'<span class="i-muted" style="font-size:12px;font-weight:400"> · '
      +esc(b.ersteller_name||'Admin')+' · '
      +pdfDe((b.erstellt_am||'').slice(0,10))+'</span></div>'
      +'<div class="i-card-bd">'
      +'<div style="white-space:pre-wrap;font-size:14px;line-height:1.5;margin-bottom:10px">'
      +esc(b.text)+'</div>'
      +'<button type="button" class="i-btn i-btn-p i-btn-sm ben-pop-gelesen" '
      +'data-id="'+b.id+'">Als gelesen markieren</button>'
      +'</div></div>';
  });
  $('#ben-pop-liste').html(h);
}

/* Nach dem Markieren zeichnet die Oberfläche mit dem Stand des SERVERS
   neu — nicht mit ihrem eigenen. Ist nichts mehr offen, geht das
   Fenster zu: Ein leeres Fenster ist nur noch ein Klick. */
function benPopNach(ids, antwort){
  BEN.offen=$.grep(BEN.offen,function(b){ return ids.indexOf(parseInt(b.id,10))<0; });
  benZaehlerSetzen(antwort&&antwort.count);
  if(!BEN.offen.length){ closeModal('m-ben-pop'); return; }
  benPopZeichnen();
}

$(document).on('click','.ben-pop-gelesen',function(){
  var id=parseInt($(this).data('id'),10);
  var $b=$(this).beschaeftigt('Wird markiert…');
  ajax('lsv07i_ben_als_gelesen',{id:id}).done(function(r){
    if(!r||!r.success){
      toast((r&&r.data&&r.data.message)||'Fehler.','err');
      $b.frei('Als gelesen markieren');
      return;
    }
    benPopNach([id], r.data);
  }).fail(function(xhr){
    toast(errMsg(xhr),'err');
    $b.frei('Als gelesen markieren');
  });
});

$('#ben-pop-alle').on('click',function(){
  var ids=$.map(BEN.offen,function(b){ return parseInt(b.id,10); });
  var $b=$(this).beschaeftigt('Wird markiert…');
  ajax('lsv07i_ben_als_gelesen',{alle:1}).done(function(r){
    if(!r||!r.success){ toast((r&&r.data&&r.data.message)||'Fehler.','err'); return; }
    benPopNach(ids, r.data);
  }).fail(function(xhr){ toast(errMsg(xhr),'err'); })
    .always(function(){ $b.frei('Alle als gelesen markieren'); });
});

/* ══ EINSTELLUNGEN ══════════════════════════════════════════════════ */

$(document).on('click','#home-btn-einstellungen',function(){ einstOeffnen(); });

function einstOeffnen(seite){
  ajax('lsv07i_profil_get').done(function(r){
    if(!r||!r.success){toast((r&&r.data&&r.data.message)||'Konnte nicht laden.','err');return;}
    var d=r.data;
    $('input[name="lsv-theme"]').prop('checked',false)
      .filter('[value="'+(d.theme||'hell')+'"]').prop('checked',true);
    $('#einst-email').val(d.email||'');
    $('#einst-telefon').val(d.telefon||'');
    einstBildZeigen(d.bild_url,d.initialen);
    $('#einst-pw-alt,#einst-pw-neu,#einst-pw-neu2').val('');
    einstWidgetsFuellen();
    einstSeite(seite||'einst-darstellung');
    openModal('m-einst');
  }).fail(function(xhr){toast(errMsg(xhr),'err');});
}

function einstSeite(id){
  $('.i-einst-tab').removeClass('on').filter('[data-ziel="'+id+'"]').addClass('on');
  $('.i-einst-seite').hide();
  $('#'+id).show();
}
$(document).on('click','.i-einst-tab',function(){ einstSeite($(this).data('ziel')); });

/* ── Darstellung ────────────────────────────────────────────────── */
$(document).on('change','input[name="lsv-theme"]',function(){
  var wert=$(this).val();
  // Sofort anwenden, damit die Wirkung direkt sichtbar ist
  $('#lsv07i-root').attr('data-theme',wert);
  ajax('lsv07i_profil_theme',{theme:wert}).done(function(r){
    if(r&&r.success)toast('Darstellung gespeichert.');
    else toast((r&&r.data&&r.data.message)||'Speichern fehlgeschlagen.','err');
  }).fail(function(xhr){toast(errMsg(xhr),'err');});
});

/* ── Passwort ───────────────────────────────────────────────────── */
$(document).on('click','#einst-pw-save',function(){
  var alt=$('#einst-pw-alt').val(),neu=$('#einst-pw-neu').val(),neu2=$('#einst-pw-neu2').val();
  if(!alt||!neu||!neu2){feldFehler('Bitte alle Felder ausfüllen.','#einst-pw-alt','#einst-pw-neu','#einst-pw-neu2');return;}
  if(neu!==neu2){feldFehler('Die neuen Passwörter stimmen nicht überein.','#einst-pw-neu','#einst-pw-neu2');return;}
  if(neu.length<10){feldFehler('Das neue Passwort muss mindestens 10 Zeichen haben.','#einst-pw-neu');return;}
  var $b=$(this).beschaeftigt('Wird geändert…');
  ajax('lsv07i_profil_passwort',{alt:alt,neu:neu,neu2:neu2}).done(function(r){
    if(r&&r.success){
      toast('Passwort geändert.');
      $('#einst-pw-alt,#einst-pw-neu,#einst-pw-neu2').val('');
    } else toast((r&&r.data&&r.data.message)||'Fehler.','err');
  }).fail(function(xhr){toast(errMsg(xhr),'err');})
    .always(function(){$b.frei('Passwort ändern');});
});

/* ── Kontaktdaten ───────────────────────────────────────────────── */
$(document).on('click','#einst-kontakt-save',function(){
  var $b=$(this).beschaeftigt('Speichern…');
  ajax('lsv07i_profil_kontakt',{
    email:$('#einst-email').val(),
    telefon:$('#einst-telefon').val(),
    passwort:$('#einst-email-pw').val()
  }).done(function(r){
    $('#einst-email-pw').val('');
    if(r&&r.success)toast('Kontaktdaten gespeichert.');
    else toast((r&&r.data&&r.data.message)||'Fehler.','err');
  }).fail(function(xhr){toast(errMsg(xhr),'err');})
    .always(function(){$b.frei('Speichern');});
});

/* ── Profilbild ─────────────────────────────────────────────────── */
function einstBildZeigen(url,initialen){
  var inhalt=url
    ?'<img src="'+esc(url)+'" alt="">'
    :'<span class="i-avatar-init">'+esc(initialen||'?')+'</span>';
  $('#einst-bild-vorschau').html(inhalt);
  $('#home-avatar').html(inhalt);
  $('#einst-bild-weg').toggle(!!url);
}

$(document).on('click','#einst-bild-waehlen',function(){ $('#einst-bild-datei').click(); });

$(document).on('change','#einst-bild-datei',function(){
  var datei=this.files&&this.files[0];
  if(!datei)return;
  if(datei.size>3*1024*1024){toast('Das Bild ist zu groß (maximal 3 MB).','err');this.value='';return;}
  var fd=new FormData();
  fd.append('action','lsv07i_profil_bild');
  fd.append('nonce',LSV07I.nonce);
  fd.append('datei',datei);
  var $b=$('#einst-bild-waehlen').beschaeftigt('Wird hochgeladen…');
  var $eingabe=$(this);
  $.ajax({
    url:LSV07I.ajax_url,type:'POST',data:fd,
    processData:false,contentType:false,
    // dataType erzwingen: sonst wertet jQuery eine Antwort mit falschem
    // Content-Type als Text, r.success ist undefiniert und der Upload
    // gilt als gescheitert, obwohl der Server ihn gespeichert hat.
    dataType:'json',
    timeout:30000
  }).done(function(r){
    if(r&&r.success){
      einstBildZeigen(r.data.bild_url,'');
      toast('Profilbild gespeichert.');
    } else toast((r&&r.data&&r.data.message)||'Upload fehlgeschlagen.','err');
  }).fail(function(xhr){toast('Profilbild-Upload: '+errMsg(xhr),'err');})
    .always(function(){
      $b.frei('Bild auswählen');
      $eingabe.val('');
    });
});

$(document).on('click','#einst-bild-weg',function(){
  if(!confirm('Profilbild wirklich entfernen?'))return;
  ajax('lsv07i_profil_bild_weg').done(function(r){
    if(r&&r.success){
      // Initialen wieder anzeigen — kommen frisch vom Server
      ajax('lsv07i_profil_get').done(function(r2){
        einstBildZeigen('',(r2&&r2.data&&r2.data.initialen)||'?');
      });
      toast('Profilbild entfernt.');
    } else toast((r&&r.data&&r.data.message)||'Fehler.','err');
  }).fail(function(xhr){toast(errMsg(xhr),'err');});
});

/* ── Widgets im Dialog ──────────────────────────────────────────── */
function einstWidgetsFuellen(){
  function bauen(){
    /* Die Gruppen der Auswahl. Ein Bereich ohne Beschriftung stünde
       hier unter seinem Kürzel — darum gehört jeder Bereich des
       Katalogs hierher. */
    var bereichLabels={
      s:'Schwimmen', tri:'Triathlon', fit:'Fitness',
      abr:'Abrechnung', n:'Nachrichten', tk:'Tickets',
      a:'Administration'
    };
    var grouped={};
    $.each(HomeW.available,function(i,w){ (grouped[w.bereich]=grouped[w.bereich]||[]).push(w); });
    var aktivSet={}; $.each(HomeW.active,function(i,id){aktivSet[id]=true;});
    var h='';
    $.each(['s','tri','fit','abr','tk','a'],function(i,b){
      if(!grouped[b])return;
      h+='<div class="i-widget-cfg-group"><div class="i-widget-cfg-grp-ttl">'+esc(bereichLabels[b]||b)+'</div>';
      $.each(grouped[b],function(j,w){
        h+='<label class="i-widget-cfg-row">'
          +'<input type="checkbox" value="'+esc(w.id)+'"'+(aktivSet[w.id]?' checked':'')+'>'
          +'<div><div class="lbl-t">'+esc(w.label)+'</div>'
          +'<div class="lbl-s">'+esc(w.sub||'')+'</div></div>'
          +'</label>';
      });
      h+='</div>';
    });
    if(!h)h='<div class="i-muted" style="padding:16px 0">Es sind keine Schnellzugriffe verfügbar, weil dein Konto auf keinen Bereich Zugriff hat.</div>';
    $('#einst-widgets-body').html(h);
  }
  if(HomeW.available.length){ bauen(); return; }
  ajax('lsv07i_home_widgets_get').done(function(r){
    if(r&&r.success){
      HomeW.available=r.data.available||[];
      HomeW.active=r.data.active||[];
    }
    bauen();
  }).fail(bauen);
}

$(document).on('click','#einst-widgets-save',function(){
  var ids=$('#einst-widgets-body input[type=checkbox]:checked').map(function(){return $(this).val();}).get();
  var $b=$(this).beschaeftigt('Speichern…');
  ajax('lsv07i_home_widgets_save',{ids:JSON.stringify(ids)}).done(function(r){
    if(!r||!r.success){toast((r&&r.data&&r.data.message)||'Speichern fehlgeschlagen.','err');return;}
    HomeW.active=r.data.active||[];
    renderHomeWidgets();
    toast('Schnellzugriffe gespeichert.');
  }).fail(function(xhr){toast(errMsg(xhr),'err');})
    .always(function(){$b.frei('Auswahl speichern');});
});

// Beim Seitenstart: wenn home die Default-Section ist, Stats direkt laden
$(function(){
  /* Boot-Phase: den gemerkten Ort SOFORT lesen (bevor irgendein
     automatischer Klick ihn überschreiben kann) und das Speichern
     bis zum Abschluss der Wiederherstellung sperren.                    */
  window.__lsvBooting = true;
  var _lsvBootLoc = lsvReadLocation();

  /* ── Ersten sichtbaren Tab jeder Tab-Gruppe aktivieren ──────────────
     Da Tabs jetzt einzeln per Leserecht ein-/ausgeblendet werden, ist
     nicht mehr garantiert, dass der erste (fest als "on" markierte) Tab
     existiert. Wir aktivieren daher pro Gruppe den ersten vorhandenen Tab
     und verstecken die zugehörigen Panels sauber.

     Seit 9.0.0 nur noch im GEÖFFNETEN Bereich und ausserhalb der
     Bereiche (Dialoge). Vorher lief das über jede Reiterreihe der
     Seite — und weil ein Reiterklick die Daten seines Panels holt,
     wurden beim Start Daten aus Bereichen geholt, die zu waren und
     die der Nutzer womöglich nie öffnet. Jeder Bereich richtet sich
     jetzt selbst ein, wenn er geöffnet wird (lsvBereichEinrichten). */
  $('.i-tabs').each(function(){
    var $grp=$(this);
    /* Eine Kachelreihe von GRUPPEN enthält keinen einzigen `.i-tab` —
       durch diese Routine geschickt, würde sie deshalb den Zweig „gar
       kein Reiter" nehmen und die Panels des Bereichs zumachen. */
    if($grp.hasClass('i-grpnav')) return;
    /* Ein geschlossener Bereich wird NICHT eingerichtet. Das ist die
       Regel, von der lsvBereichEinrichten lebt: Es gibt genau eine
       Stelle, an der ein Bereich aufgeht, und das ist sein Öffnen. */
    var $sec=$grp.closest('.i-sec');
    if($sec.length && $sec.css('display')==='none') return;
    lsvReiterreiheEinrichten($grp);
  });
  /* Die Gruppenreihen still vorbereiten (welche Kachel an ist, welche
     Reiter dazugehören) — ohne einen Reiter anzuklicken. */
  $('.i-grpnav').each(function(){
    if($(this).find('.i-grp.on').length) return;
    var $erste=$(this).find('.i-grp').first();
    if($erste.length) lsvGruppeAnzeigen($(this).closest('.i-sec'), $erste.data('grp'));
  });
  /* …und den offenen Bereich wirklich einrichten. */
  $('.i-sec').filter(function(){return $(this).css('display')!=='none';})
             .each(function(){ lsvBereichEinrichten($(this)); });

  if($('#i-sec-home').is(':visible')){
    homeLaden();
  }
  /* Benachrichtigungen beim Start — unabhängig davon, welcher Bereich
     gerade offen ist. Wer direkt im Mannschaftsbuch landet, soll sie
     genauso bekommen. Dieselbe Anfrage setzt den Zähler an der Glocke;
     darum holt die Startseite ihn hier nicht mehr selbst. */
  benStartPopup();

  /* ── Fullscreen-Modus: html-Klasse setzen ───────────────────────
     Die body-Klasse wird vom Plugin gesetzt. Wir spiegeln sie auf
     <html>, damit auch html-Selektoren greifen (manche Themes setzen
     Höhen/Margins auf html).                                              */
  if($('body').hasClass('lsv07i-fullscreen')){
    document.documentElement.classList.add('lsv07i-fullscreen');
  }

  /* ── Letzten Ort wiederherstellen (falls < 1 Stunde alt) ────────────
     Nur wenn der Bereich für diesen Nutzer existiert (Nav-Button vorhanden),
     sonst bleibt die Startseite. Der Tab wird nach kurzer Verzögerung
     angeklickt, damit die Section (und ihr Inhalt) zuerst da ist.        */
  var loc=_lsvBootLoc;
  // „Nachrichten" gibt es seit 9.11.0 nicht mehr — dort weiter zu den Tickets.
  if(loc && loc.sec==='n'){ loc.sec='tk'; loc.panel=null; }
  // Frühere Einzelseiten des Mannschaftsbuchs: jetzt Ansichten darin.
  if(loc && loc.panel && MB_TEILE[loc.panel]){ MB.ansicht=MB_TEILE[loc.panel]; loc.panel='i-p-mb'; }
  if(loc && loc.panel==='i-p-sw-trainer'){ loc.panel='i-p-mb'; }
  /* Die Ansicht des Mannschaftsbuchs VOR dem Bereichsklick lesen: der
     öffnet erst den ersten Reiter und überschriebe sie sonst. */
  var mbBootAnsicht=MB.ansicht||mbGemerkt()||'anw';
  if(loc && loc.sec && loc.sec!=='home'){
    var $navBtn=$('.i-nb[data-sec="'+loc.sec+'"]').first();
    if($navBtn.length){
      $navBtn.trigger('click');
      if(loc.panel){
        setTimeout(function(){
          var $tab=$('.i-tab[data-panel="'+loc.panel+'"]');
          // Mannschaftsbuch: zwei Reiter, ein Panel — den gemerkten nehmen
          if(loc.panel==='i-p-mb'){
            var $w=$tab.filter('[data-mb="'+mbBootAnsicht+'"]');
            if($w.length) $tab=$w;
          }
          $tab=$tab.first();
          if($tab.length) $tab.trigger('click');
        },150);
      }
    }
  }
  /* Boot-Phase beenden: ab jetzt speichern Klicks des Nutzers den Ort
     wieder normal. 800ms decken auch den verzögerten Tab-Klick (150ms)
     sicher ab.                                                          */
  setTimeout(function(){ window.__lsvBooting = false; }, 800);

  /* ── Formular-Entwürfe wiederherstellen (falls < 3 Minuten alt) ──────
     Für aktuell sichtbare Felder. Modal-Felder werden zusätzlich beim
     Öffnen des jeweiligen Modals wiederhergestellt (siehe openModal).
     Läuft nach der Orts-Wiederherstellung, damit auch Felder im gerade
     eingeblendeten Bereich erfasst werden.                                */
  setTimeout(function(){ lsvApplyFormDrafts(); }, 250);

  /* ── Geöffnetes Formular-Fenster wiederherstellen (falls < 3 Min) ───
     War beim Verlassen ein Eingabe-Modal offen, wird es wieder geöffnet
     und mit den gespeicherten Entwürfen befüllt.                         */
  setTimeout(function(){
    var m=lsvReadOpenModal();
    if(m && m.id){
      var $m=$('#'+m.id);
      if($m.length){
        /* Ueber openModal, damit das wiederhergestellte Fenster seine
           Ebene bekommt wie jedes andere auch. */
        openModal(m.id);
        lsvApplyFormDrafts();
      }
    }
  }, 350);
});


/* ══ TABS (Panels innerhalb Sections) ══════════════════════════ */

/* Findet den Container, dessen direkte Kinder die Panels einer Reiter-
   Gruppe sind. Nötig, weil Reiter mal direkt neben den Panels stehen,
   mal in einer Karte verpackt sind und mal als Unter-Reiter innerhalb
   eines Panels. */
function lsvPanelContainer($tabs, panelId){
  var $c=$tabs.parent();
  for(var i=0;i<6 && $c.length;i++){
    if($c.children('#'+panelId).length) return $c;
    if($c.is('body')) break;
    $c=$c.parent();
  }
  // Nichts gefunden: auf den Bereich zurückfallen
  var $sec=$tabs.closest('.i-sec');
  return $sec.length?$sec:$tabs.parent();
}

$(document).on('click','.i-tab',function(){
  var panelId=$(this).data('panel');
  var $tabs=$(this).closest('.i-tabs');
  $tabs.find('.i-tab').removeClass('on');
  $(this).addClass('on');
  // Container = der nächste Vorfahre, der das Ziel-Panel direkt enthält.
  // Fest $tabs.parent() zu nehmen bricht, sobald die Navigation in einer
  // Karte steckt oder Unter-Reiter verschachtelt sind.
  var $container=lsvPanelContainer($tabs,panelId);
  $container.children('.i-panel').css('display','none');
  einblenden($('#'+panelId).css('display','block'));
  // Aktiven Tab merken (zusammen mit dem umgebenden Bereich)
  var $sec=$(this).closest('.i-sec');
  if($sec.length){
    var secId=($sec.attr('id')||'').replace('i-sec-','');
    if(secId) lsvSaveLocation(secId, panelId);
  }
  // Lazy-load für Triathlon-Admin-Tabs
  if(panelId==='i-p-adm-tri-gr'){renderTriGruppen();}
  if(panelId==='i-p-adm-tri-sp'){loadTriAdmSportler();}
  if(panelId==='i-p-adm-tri-tr'){renderTriTrainer();}
  if(panelId==='i-p-adm-tri-sl'){renderTriSlots();}
  // Zusammengeführte Admin-Tabs (Trainer/Mannschaften/Sportler/Zeiten mit Dropdown)
  if(panelId==='i-p-adm-atteste'){loadAtteste();}
  if(panelId==='i-p-adm-trainer'){showAdmSportPanel('trainer');}
  if(panelId==='i-p-adm-personen-tab'){loadAdmPersonen();}
  if(panelId==='i-p-adm-mannschaften'){showAdmSportPanel('mannschaften');}
  if(panelId==='i-p-adm-sportler'){showAdmSportPanel('sportler');}
  if(panelId==='i-p-adm-zeiten'){showAdmSportPanel('zeiten');}
  // Triathlonwart-Tab
  // Schwimmen: Trainer-Tab (Schwimmwart/Admin)
  if(panelId==='i-p-sw-trainer'){loadSwTrainer();}
  // Triathlon: Trainer-Übersicht (Triathlonwart/Admin)
  if(panelId==='i-p-tri-trainer-ub'){loadTriTrainerUb();}
  // Fitness: Trainer-Übersicht (Fitnesswart/Admin)
  if(panelId==='i-p-fit-trainer-ub'){loadFitTrainerUb();}
  // Verwaltung: Trainer-Tab
  if(panelId==='i-p-vw-trainer'){loadVwTrainer();}
  /* Abrechnung: die eingereichten Abrechnungen. Sie hängen an ihrem
     Reiter, nicht am Bereich — sonst holte sie auch, wer nur seine
     eigene Abrechnung öffnet. */
  if(panelId==='i-p-vw-sw'){ladeVwAbr($('#vw-filter').val());}
  // Schwimmen: Wettkämpfe direkt laden
  if(panelId==='i-p-wk'){$('#wk-laden').trigger('click');}
  // Schwimmen: Wettkampfmeldungen
  if(panelId==='i-p-meld'){meldOeffnen();}
  if(panelId==='i-p-meld-empf'){mempfLaden();}
  // Schwimmen: Mannschaftsbuch
  if(panelId==='i-p-mb'){mbStart($(this).data('mb'));}
  // Wettkämpfe: Anwesenheit (eigene Auswahl von Mannschaft und Tag)
  if(panelId==='i-p-wk-anw'){wkaStart();}
  // Schwimmen: Atteste
  if(panelId==='i-p-attest'){attOeffnen();}
  // Schwimmen: Akte (Mannschafts-Filter einmalig vorladen)
  if(panelId==='i-p-akte'){loadAkteMannschaften();}
  if(panelId==='i-p-abz'){abzMannLaden();}
  // Trainer: eigene Sportler
  if(panelId==='i-p-tr-sportler'){loadTrSportler();}
  // Schwimmen: Trainingsplan
  if(panelId==='i-p-tp'){loadTpListe();}
  // Admin: Support-Modus
  if(panelId==='i-p-adm-support'){supLaden();}
  // Admin: Benachrichtigungen
  if(panelId==='i-p-adm-ben'){loadBenAdmin();}
  if(panelId==='i-p-adm-stammdaten'){loadAdmStammdaten();}
  if(panelId==='i-p-adm-log'){$('#log-laden').trigger('click');}
  if(panelId==='i-p-adm-saison'){loadSaisons();}
  if(panelId==='i-p-adm-sl'){loadAdmSl();}
  // Admin: Rechte-Verwaltung
  if(panelId==='i-p-adm-rechte'){loadRechte();}
  if(panelId==='i-p-adm-import'){impArtenLaden();}
});

/* ══ GRUPPEN (zwei Ebenen in einem Bereich) ════════════════════════
   Ab 9.0.0 steht über den Reitern eine Reihe von GRUPPEN: In Schwimmen
   etwa „Mannschaftsbuch", „Wettkämpfe", „Springer", „Trainingsplan" —
   und erst darunter die Reiter der gewählten Gruppe. Vorher standen
   zwölf Kacheln nebeneinander, und man musste wissen, welche zu welcher
   Arbeit gehört.

   Die Reiter selbst bleiben, wie sie sind: Jeder Reiter trägt nur
   zusätzlich `data-grp`. Die Panels wurden NICHT verschoben — das wäre
   eine Textoperation über tausende Zeilen Vorlage, und jede davon ein
   möglicher Fehler. */
/* Nur SICHTBARKEIT: welche Gruppenkachel an ist und welche Reiter dazu
   gehören. Lädt nichts. Gibt die Reiter dieser Gruppe zurück.

   Absichtlich OHNE `:visible` gefiltert: Solange der Bereich selbst
   verborgen ist, ist auch jeder Reiter darin „nicht sichtbar" — eine
   Prüfung auf `:visible` wäre in genau dem Fall leer, in dem wir die
   Gruppe vorbereiten wollen. */
function lsvGruppeAnzeigen($sec, grp){
  if(!$sec.length || !grp) return $();
  $sec.find('.i-grp').removeClass('on')
      .filter('[data-grp="'+grp+'"]').addClass('on');

  var $reiter=$sec.find('.i-subtabs .i-tab');
  $reiter.hide();
  var $meine=$reiter.filter('[data-grp="'+grp+'"]');
  $meine.show();

  /* Eine Gruppe mit einem einzigen Reiter braucht keine Reiterleiste:
     Die Kachel oben sagt schon, wo man ist. Zwei Reihen für eine Sache
     sind eine Reihe zu viel. */
  /* Dasselbe gilt für eine Gruppe mit `data-kacheln`: Sie bietet ihre
     Teile in ihrer Hauptansicht selbst an (Mannschaftsbuch), und eine
     Leiste darüber wäre dieselbe Auswahl zum zweiten Mal. */
  var kacheln=$sec.find('.i-grp[data-grp="'+grp+'"]').data('kacheln')?true:false;
  $sec.find('.i-subtabs').toggle(!kacheln&&$meine.length>1);
  if(kacheln)mbKachelnZeichnen($sec,grp);
  else $('#mb-rueckweg').hide();
  return $meine;
}

/* ══ MANNSCHAFTSBUCH: DIE TEILE ALS KACHELN ══════════════════════════
   Die Kacheln entstehen aus den Reitern derselben Gruppe — nicht aus
   einer zweiten Liste. Damit gilt für sie dieselbe Rechteprüfung:
   Wer einen Reiter nicht hat, bekommt auch keine Kachel. Eine zweite
   Liste im Markup würde irgendwann etwas anbieten, was die Rechte
   nicht hergeben.

   Das Mannschaftsbuch selbst ist keine Kachel — man ist schon darin.
   Die Anwesenheit bleibt als Kachel, bekommt aber den Hinweis, was
   dort noch zu tun ist: Die Trainings-Anwesenheit steht im Buch, die
   WETTKAMPF-Anwesenheit und der Trainingsausfall stehen weiter dort. */
var MB_KACHEL_HINWEIS={
  'i-p-anw':        'Wettkampf-Anwesenheit und Trainingsausfälle. '
                   +'Die Anwesenheit eines Trainings steht oben im Buch.',
  'i-p-mann':       'Mannschaften und ihre Sportler.',
  'i-p-attest':     'Ablaufdaten, Dateien und Archiv.',
  'i-p-bz':         'Bestzeiten einlesen und als Rangliste ansehen.',
  'i-p-refl':       'Reflexionsbögen der Sportler.',
  'i-p-akte':       'Alles zu einer Person auf einem Blatt, als PDF.',
  'i-p-abz':        'Abzeichen anlegen und an Schwimmer vergeben.',
  'i-p-sw-trainer': 'Kontaktdaten der Trainer.'
};

function mbKachelnZeichnen($sec,grp){
  var $ziel=$('#mb-kacheln');
  if(!$ziel.length)return;
  var h='';
  $sec.find('.i-subtabs .i-tab[data-grp="'+grp+'"]').each(function(){
    var panel=$(this).data('panel');
    if(panel==='i-p-mb')return;                 // darin steht man schon
    var name=$.trim($(this).text());
    h+='<button type="button" class="mb-kachel" data-panel="'+esc(panel)+'">'
      +'<span class="mb-kachel-txt"><span class="mb-kachel-name">'+esc(name)+'</span>'
      +(MB_KACHEL_HINWEIS[panel]
         ? '<span class="mb-kachel-hinweis">'+esc(MB_KACHEL_HINWEIS[panel])+'</span>' : '')
      +'</span>'
      +'<svg class="mb-kachel-pfeil" viewBox="0 0 24 24" fill="none" stroke="currentColor"'
      +' stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">'
      +'<polyline points="9 18 15 12 9 6"/></svg>'
      +'</button>';
  });
  $ziel.html(h);
  $('#mb-kacheln-karte').toggle(h!=='');
}

/* Eine Kachel geht über den normalen Reiterweg — damit dort geladen
   wird wie bei einem Klick von Hand. */
$(document).on('click','.mb-kachel',function(){
  var panel=$(this).data('panel');
  var $r=$(this).closest('.i-sec').find('.i-subtabs .i-tab[data-panel="'+panel+'"]').first();
  if($r.length)$r.trigger('click');
});

$(document).on('click','#mb-zurueck-btn',function(){
  var $r=$(this).closest('.i-sec').find('.i-subtabs .i-tab[data-panel="i-p-mb"]').first();
  if($r.length)$r.trigger('click');
});

/* Der Rückweg steht nur in einem TEIL des Buchs, nicht im Buch selbst. */
function mbRueckwegStellen($sec,panel){
  var $kachelgrp=$sec.find('.i-grp[data-kacheln]');
  if(!$kachelgrp.length){ $('#mb-rueckweg').hide(); return; }
  var grp=$kachelgrp.data('grp');
  var gehoert=$sec.find('.i-subtabs .i-tab[data-grp="'+grp+'"][data-panel="'+panel+'"]').length>0;
  $('#mb-rueckweg').toggle(gehoert&&panel!=='i-p-mb');
}

/* Gruppe öffnen: Sichtbarkeit stellen und dafür sorgen, dass ein Panel
   dieser Gruppe zu sehen ist — über den normalen Reiterweg, damit das
   Nachladen (mbOeffnen, loadTpListe …) genauso läuft wie bei einem Klick
   von Hand. Stand der Nutzer in dieser Gruppe schon auf einem Reiter,
   bleibt er dort; nur wenn gar nichts von der Gruppe zu sehen ist, wird
   der erste Reiter angeklickt. */
function lsvGruppeZeigen($sec, grp){
  var $meine=lsvGruppeAnzeigen($sec, grp);
  if(!$meine.length) return;
  var $an=$meine.filter('.on').first();
  var $ziel=$an.length ? $an : $meine.first();
  if(!$('#'+$ziel.data('panel')).is(':visible')) $ziel.trigger('click');
}

/* Eine einzelne Reiterreihe einrichten: Steht noch kein Reiter auf „an",
   den ersten aktivieren und die Panels daneben zumachen. Das lief früher
   beim Start über jede Reihe der Seite; jetzt wird es pro Bereich
   aufgerufen, wenn der Bereich geöffnet wird. */
function lsvReiterreiheEinrichten($reihe){
  if($reihe.find('.i-tab.on').length) return;      // schon ein aktiver Reiter
  var $erster=$reihe.find('.i-tab').first();
  if(!$erster.length){
    // Gar kein Reiter sichtbar → zugehörige Panels ausblenden
    $reihe.parent().children('.i-panel').css('display','none');
    return;
  }
  lsvPanelContainer($reihe, $erster.data('panel')).children('.i-panel').css('display','none');
  $erster.trigger('click');
}

/* Einen Bereich einrichten — erst JETZT, da er geöffnet wird. Hier darf
   geladen werden, denn der Bereich ist zu sehen. Ein Bereich, den
   niemand öffnet, holt nichts. */
function lsvBereichEinrichten($sec){
  if(!$sec.length) return;
  $sec.find('.i-grpnav').each(function(){
    var $an=$(this).find('.i-grp.on').first();
    var $g=$an.length ? $an : $(this).find('.i-grp').first();
    if($g.length) lsvGruppeZeigen($sec, $g.data('grp'));
  });
  /* Reiterreihen ohne Gruppen (und Unter-Reiter innerhalb der Panels)
     wie bisher: erster Reiter, wenn keiner an ist. */
  $sec.find('.i-tabs').not('.i-grpnav').not('.i-subtabs').each(function(){
    lsvReiterreiheEinrichten($(this));
  });
}

$(document).on('click','.i-grp',function(){
  var $sec=$(this).closest('.i-sec');
  lsvGruppeZeigen($sec, $(this).data('grp'));
});

/* Ein Reiterklick stellt seine Gruppe mit um. Das ist nicht nur Kosmetik:
   Nach einem Neuladen wird der gemerkte Reiter angeklickt, und der kann
   in einer anderen Gruppe stehen als der, die gerade offen ist. Ohne
   diese Zeile stünde die Kachelreihe auf der falschen Gruppe und der
   angeklickte Reiter wäre selbst verborgen. */
$(document).on('click','.i-subtabs .i-tab',function(){
  var grp=$(this).data('grp');
  var $sec=$(this).closest('.i-sec');
  if(grp) lsvGruppeAnzeigen($sec, grp);
  mbRueckwegStellen($sec, $(this).data('panel'));
});

/* Das Einrichten beim Start steht oben in der Boot-Folge (bei der
   Wiederherstellung des letzten Ortes) — an einer Stelle, damit die
   Reihenfolge nicht zweimal festgelegt wird. */

/* Eine Kachel, die einen ANDEREN Bereich öffnet (Kommunikation:
   Nachrichten und Tickets sind zwei Bereiche, stehen aber unter einer
   Schaltfläche). Der Weg ist derselbe wie bei der Hauptnavigation. */
$(document).on('click','.i-secbtn',function(){
  lsvBereichZeigen($(this).data('sec'));
});

/* ══ ADMIN: Zusammengeführte Sportart-Panels ════════════════════
   Die Tabs Trainer/Mannschaften/Sportler/Zeiten zeigen je ein Dropdown
   (Schwimmen/Triathlon/Fitness) und blenden das passende bestehende
   Detail-Panel ein. So bleibt die erprobte Lade-/Speicher-Logik der
   einzelnen Sportarten unverändert.                                  */
var ADM_PANEL_MAP={
  trainer:      {s:'i-p-adm-tr',  tri:'i-p-adm-tri-tr', fit:'i-p-adm-fit-tr'},
  mannschaften: {s:'i-p-adm-mn',  tri:'i-p-adm-tri-gr', fit:'i-p-adm-fit-gr'},
  sportler:     {s:'i-p-adm-sw',  tri:'i-p-adm-tri-sp', fit:'i-p-adm-fit-sp'},
  zeiten:       {s:'i-p-adm-sl',  tri:'i-p-adm-tri-sl', fit:'i-p-adm-fit-sl'}
};
// Merkt sich die zuletzt gewählte Sportart pro Gruppe
var ADM_SPORT_STATE={trainer:'s',mannschaften:'s',sportler:'s',zeiten:'s'};

function showAdmSportPanel(group){
  var sportart=ADM_SPORT_STATE[group]||'s';
  // Ist hier gerade die Personen-Tabelle offen, wird nur ihr Filter umgestellt
  if(PT.an&&PT.gruppe===group){
    if(ptDirtyAnzahl()&&!confirm('Es gibt ungespeicherte Änderungen in der Tabelle. Verwerfen?')){ var alt=PT.fix.sparte==='triathlon'?'tri':PT.fix.sparte==='fitness'?'fit':'s'; ADM_SPORT_STATE[group]=alt; $('.i-sportart-sel[data-group="'+group+'"]').val(alt); return; }
    PT.dirty={}; PT.fehler={}; PT.wahl={};
    PT.fix={sparte:PT_SPARTE[sportart],rolle:group==='trainer'?'trainer':'sportler'};
    $.each(ADM_PANEL_MAP[group],function(k,pid){$('#'+pid).css('display','none');});
    admLoadPanel(group,sportart);
    ptRender(); return;
  }
  // Dropdown synchronisieren
  $('.i-sportart-sel[data-group="'+group+'"]').val(sportart);
  // Alle Detail-Panels dieser Gruppe ausblenden
  var map=ADM_PANEL_MAP[group];
  $.each(map,function(k,pid){$('#'+pid).css('display','none');});
  // Gewähltes Panel direkt hinter den Container-Div verschieben und zeigen
  var targetId=map[sportart];
  var $container=$('#i-p-adm-'+group);
  var $panel=$('#'+targetId);
  var $nach=$container.find('.pt-werkzeug').length?$container.find('.pt-werkzeug'):$container.find('.i-sportfilter');
  $panel.insertAfter($nach).css('display','block');
  // passende Lade-Funktion triggern
  admLoadPanel(group,sportart);
}

function admLoadPanel(group,sportart){
  // Sicherstellen, dass die Sportart-Daten geladen sind (sonst nachladen)
  if(sportart==='tri' && (!S_tri.done)){ loadTriathlon(); }
  if(sportart==='fit' && (!S_fit.done)){ loadFitness(); }
  if(group==='trainer'){
    if(sportart==='s'){ renderAdmTr(); }
    else if(sportart==='tri'){ renderTriTrainer(); }
    else if(sportart==='fit'){ renderFitTrainer(); }
  } else if(group==='mannschaften'){
    if(sportart==='s'){ renderAdmMn(); }
    else if(sportart==='tri'){ renderTriGruppen(); }
    else if(sportart==='fit'){ renderFitGruppen(); }
  } else if(group==='sportler'){
    if(sportart==='s'){ renderAdmSw(''); }
    else if(sportart==='tri'){ loadTriAdmSportler(); }
    else if(sportart==='fit'){ loadFitAdmSportler(); }
  } else if(group==='zeiten'){
    if(sportart==='s'){ loadAdmSl(); }
    else if(sportart==='tri'){ renderTriSlots(); }
    else if(sportart==='fit'){ renderFitSlots(); }
  }
}

// Dropdown-Wechsel
$(document).on('change','.i-sportart-sel',function(){
  var group=$(this).data('group');
  ADM_SPORT_STATE[group]=$(this).val();
  showAdmSportPanel(group);
});

/* ══ ADMIN: PERSONEN ═════════════════════════════════════════════
   Eine Oberfläche für alle Einträge der zentralen Personen-Tabelle:
   Stammdaten, optionaler WordPress-Account, Sparten/Rollen und
   Mannschafts-Zuordnungen. */
var S_persAdm={items:[],wpUsers:[],mannschaften:null};

function loadPersMannschaften(cb){
  if(S_persAdm.mannschaften){cb&&cb(S_persAdm.mannschaften);return;}
  ajax('lsv07i_pers_get_mannschaften').done(function(r){
    if(r.success){S_persAdm.mannschaften=r.data;cb&&cb(r.data);}
    else cb&&cb({});
  }).fail(function(){cb&&cb({});});
}

function loadAdmPersonen(){
  skel($('#pers-liste'),'rows',5);
  ajax('lsv07i_pers_personen_list').done(function(r){
    if(!r||!r.success){$('#pers-liste').html('<div class="i-notice i-notice-r">'+esc((r&&r.data&&r.data.message)||'Fehler.')+'</div>');return;}
    S_persAdm.items=(r.data&&r.data.rows)||[];
    renderAdmPersonen();
  }).fail(function(xhr){$('#pers-liste').html('<div class="i-notice i-notice-r">'+esc(errMsg(xhr))+'</div>');});
}

function renderAdmPersonen(){
  var q=($('#pers-suche').val()||'').toLowerCase();
  var fSparte=$('#pers-f-sparte').val()||'';
  var fRolle=$('#pers-f-rolle').val()||'';
  var items=S_persAdm.items.filter(function(p){
    if(q){
      var hay=(p.vorname+' '+p.nachname+' '+(p.email||'')+' '+(p.dsv_id||'')
              +' '+(p.mitgliedsnummer||'')+' '+(p.wp_user_name||'')).toLowerCase();
      if(hay.indexOf(q)<0)return false;
    }
    if(fSparte||fRolle){
      var treffer=(p.sparten_rollen||[]).some(function(sr){
        return (!fSparte||sr.sparte===fSparte)&&(!fRolle||sr.rolle===fRolle);
      });
      if(!treffer)return false;
    }
    return true;
  });
  if(!items.length){
    $('#pers-liste').html('<span class="i-muted">Keine Personen gefunden.</span>');
    return;
  }
  var h='<div class="i-twrap"><table class="i-tbl"><thead><tr>'
    +'<th>Name</th><th>Geburtsdatum</th><th>Sparten / Rollen</th>'
    +'<th>Kontakt</th><th>WP-Account</th><th></th></tr></thead><tbody>';
  $.each(items,function(i,p){
    var sr=$.map(p.sparten_rollen||[],function(x){
      return '<span class="i-bdg i-bdg-b">'+esc(x.sparte+': '+x.rolle)+'</span>';
    }).join(' ');
    h+='<tr>'
      +'<td data-label="Name"><strong>'+esc(p.nachname+', '+p.vorname)+'</strong>'
        +(parseInt(p.aktiv,10)===0?' <span class="i-bdg i-bdg-r">inaktiv</span>':'')+'</td>'
      +'<td data-label="Geburtsdatum">'+(p.geburtsdatum?de(p.geburtsdatum):'<span class="i-muted">–</span>')+'</td>'
      +'<td data-label="Sparten / Rollen">'+(sr||'<span class="i-muted">–</span>')+'</td>'
      +'<td data-label="Kontakt" style="font-size:12px">'+(esc(p.email||'')||'<span class="i-muted">–</span>')
        +(p.telefon?'<br>'+esc(p.telefon):'')+'</td>'
      +'<td data-label="WP-Account">'+(p.wp_user_id>0
        ? esc(p.wp_user_name||'')+(p.wp_user_login?' <span class="i-muted" style="font-size:11px">('+esc(p.wp_user_login)+')</span>':'')
        : '<span class="i-muted">–</span>')+'</td>'
      +'<td data-label="" style="white-space:nowrap">'
        +'<button class="i-btn i-btn-g i-btn-sm pers-edit" data-id="'+p.id+'">Bearbeiten</button> '
        +'<button class="i-btn i-btn-r i-btn-sm pers-del" data-id="'+p.id+'" data-name="'+esc(p.vorname+' '+p.nachname)+'">Löschen</button></td>'
      +'</tr>';
  });
  h+='</tbody></table></div>';
  $('#pers-liste').html(h);
  tableCollapse($('#pers-liste'),15);
}

$(document).on('input','#pers-suche',renderAdmPersonen);
$(document).on('change','#pers-f-sparte,#pers-f-rolle',renderAdmPersonen);

// WP-User-Dropdown füllen (lädt einmalig, danach gecacht)
function fillPersWpUsers(selectedId,cb){
  function build(){
    var $s=$('#mpers-wpuser');
    $s.find('option:not(:first-child)').remove();
    $.each(S_persAdm.wpUsers,function(i,u){
      // Belegte Accounts (außer dem aktuell gewählten) ausgrauen
      var belegt=u.belegt_von>0 && String(u.id)!==String(selectedId);
      var label=u.name+' ('+u.login+')'+(belegt?' – bereits zugeordnet':'');
      $s.append('<option value="'+u.id+'"'+(belegt?' disabled':'')+'>'+esc(label)+'</option>');
    });
    $s.val(selectedId?String(selectedId):'');
    if(cb)cb();
  }
  if(S_persAdm.wpUsers.length){build();return;}
  ajax('lsv07i_pers_wp_users').done(function(r){
    if(r.success){S_persAdm.wpUsers=(r.data&&r.data.users)||[];}
    build();
  }).fail(build);
}

// Mannschafts-Checkboxen für die aktuell angehakten Sparten aufbauen
function renderPersMannCb(vorbelegt){
  var alleSparten=S_persAdm.mannschaften||{};
  var aktiveSparten={};
  $('.mpers-sr:checked').each(function(){aktiveSparten[$(this).data('sparte')]=true;});
  if(!Object.keys(aktiveSparten).length){
    $('#mpers-mann').html('<span class="i-muted">Erst oben eine Sparte anhaken, dann erscheinen hier die Mannschaften.</span>');
    return;
  }
  var h='';
  ['schwimmen','triathlon','fitness'].forEach(function(sp){
    if(!aktiveSparten[sp])return;
    var liste=alleSparten[sp]||[];
    h+='<div class="mpers-mann-gruppe"><strong>'+esc(sp)+'</strong>';
    if(!liste.length){
      h+=' <span class="i-muted">keine Mannschaften vorhanden</span></div>';
      return;
    }
    h+='<div class="mpers-mann-chips">';
    liste.forEach(function(m){
      var an=vorbelegt.some(function(v){
        return v.sparte===sp && parseInt(v.mannschaft_id,10)===parseInt(m.id,10);
      });
      h+='<label class="mpers-chip"><input type="checkbox" class="mpers-mann-cb" data-sparte="'+sp+'" value="'+m.id+'"'
        +(an?' checked':'')+'> '+esc(m.name)+'</label>';
    });
    h+='</div></div>';
  });
  $('#mpers-mann').html(h);
}

// Sparte an-/abgehakt → Mannschaftsauswahl neu aufbauen, Auswahl behalten
$(document).on('change','.mpers-sr',function(){
  var aktuell=[];
  $('#mpers-mann .mpers-mann-cb:checked').each(function(){
    aktuell.push({sparte:$(this).data('sparte'),mannschaft_id:parseInt($(this).val(),10)});
  });
  loadPersMannschaften(function(){renderPersMannCb(aktuell);});
});

function mpersFormLeeren(){
  $('#mpers-id,#mpers-vorname,#mpers-nachname,#mpers-geburtsdatum,#mpers-email,'
    +'#mpers-telefon,#mpers-dsv,#mpers-mnr,#mpers-notizen').val('');
  $('#mpers-geschlecht').val('');
  $('#mpers-aktiv').prop('checked',true);
  $('.mpers-sr').prop('checked',false);
  $('#mpers-mann').html('<span class="i-muted">Erst oben eine Sparte anhaken, dann erscheinen hier die Mannschaften.</span>');
}

$(document).on('click','#pers-add',function(){
  mpersFormLeeren();
  $('#m-pers-adm-ttl').text('Person anlegen');
  fillPersWpUsers('',null);
  loadPersMannschaften();
  openModal('m-pers-adm');
});

$(document).on('click','.pers-edit',function(){
  var id=$(this).data('id');
  mpersFormLeeren();
  $('#m-pers-adm-ttl').text('Person bearbeiten');
  openModal('m-pers-adm');
  // Vollständigen Datensatz inkl. Zuordnungen nachladen
  ajax('lsv07i_pers_get',{id:id}).done(function(r){
    if(!r.success){toast((r.data&&r.data.message)||'Person nicht gefunden.','err');closeModal('m-pers-adm');return;}
    var p=r.data;
    $('#mpers-id').val(p.id);
    $('#mpers-vorname').val(p.vorname);
    $('#mpers-nachname').val(p.nachname);
    $('#mpers-geburtsdatum').val(p.geburtsdatum||'');
    $('#mpers-geschlecht').val(p.geschlecht||'');
    $('#mpers-email').val(p.email||'');
    $('#mpers-telefon').val(p.telefon||'');
    $('#mpers-dsv').val(p.dsv_id||'');
    $('#mpers-mnr').val(p.mitgliedsnummer||'');
    $('#mpers-notizen').val(p.notes||'');
    $('#mpers-aktiv').prop('checked',parseInt(p.aktiv,10)!==0);
    $.each(p.sparten_rollen||[],function(i,sr){
      $('.mpers-sr[data-sparte="'+sr.sparte+'"][data-rolle="'+sr.rolle+'"]').prop('checked',true);
    });
    fillPersWpUsers(p.wp_user_id,null);
    loadPersMannschaften(function(){renderPersMannCb(p.mannschaften||[]);});
  }).fail(function(xhr){toast(errMsg(xhr),'err');closeModal('m-pers-adm');});
});

$(document).on('click','#mpers-save',function(){
  var vorname=$('#mpers-vorname').val().trim();
  var nachname=$('#mpers-nachname').val().trim();
  if(!vorname||!nachname){feldFehler('Vor- und Nachname sind Pflicht.','#mpers-vorname','#mpers-nachname');return;}

  var sr=[];
  $('.mpers-sr:checked').each(function(){
    sr.push({sparte:$(this).data('sparte'),rolle:$(this).data('rolle')});
  });
  var mn=[];
  $('#mpers-mann .mpers-mann-cb:checked').each(function(){
    var sp=$(this).data('sparte');
    // Trainer in der Sparte → auch Trainer in der Mannschaft
    var rolle=$('.mpers-sr[data-sparte="'+sp+'"][data-rolle="trainer"]').is(':checked')?'trainer':'sportler';
    mn.push({sparte:sp,mannschaft_id:parseInt($(this).val(),10),rolle:rolle});
  });

  var $b=$(this).beschaeftigt('Speichern…');
  ajax('lsv07i_pers_save',{
    id:$('#mpers-id').val(),
    vorname:vorname,
    nachname:nachname,
    geburtsdatum:$('#mpers-geburtsdatum').val(),
    geschlecht:$('#mpers-geschlecht').val(),
    email:$('#mpers-email').val(),
    telefon:$('#mpers-telefon').val(),
    dsv_id:$('#mpers-dsv').val(),
    mitgliedsnummer:$('#mpers-mnr').val(),
    notes:$('#mpers-notizen').val(),
    aktiv:$('#mpers-aktiv').is(':checked')?1:0,
    wp_user_id:$('#mpers-wpuser').val()||0,
    sparten_rollen_json:JSON.stringify(sr),
    mannschaften_json:JSON.stringify(mn)
  }).done(function(r){
    if(r.success){
      closeModal('m-pers-adm');
      lsvClearFormDraft(['mpers-vorname','mpers-nachname','mpers-email','mpers-telefon']);
      toast('Person gespeichert.');
      S_persAdm.wpUsers=[];
      loadAdmPersonen();
    } else toast((r.data&&r.data.message)||'Fehler.','err');
  }).fail(function(xhr){toast(errMsg(xhr),'err');})
    .always(function(){$b.frei('Speichern');});
});

$(document).on('click','.pers-del',function(){
  var id=$(this).data('id');var name=$(this).data('name');
  if(!confirm('Person "'+name+'" wirklich löschen?\n\nEin verknüpfter WordPress-Account bleibt bestehen, nur die Personen-Verknüpfung wird entfernt.'))return;
  ajax('lsv07i_pers_delete',{id:id}).done(function(r){
    if(r.success){toast('Person gelöscht.');S_persAdm.wpUsers=[];loadAdmPersonen();}
    else toast((r.data&&r.data.message)||'Löschen fehlgeschlagen.','err');
  }).fail(function(xhr){toast(errMsg(xhr),'err');});
});


/* ══ PERSONEN: Tabellenansicht + Massenbearbeitung (9.21.0) ══════════
   Nur Admin. Alle Daten einer Person in einer Zeile — ausser Bankdaten
   und Adresse (bleiben im Einzeldialog bzw. in der Abrechnung).
   Änderungen werden gesammelt und markiert; „Speichern" zeigt vorher
   eine Übersicht. Der Server prüft alles und speichert alles oder
   nichts; hat jemand eine Person inzwischen geändert, wird nicht
   überschrieben. */
var PT={an:false,zeilen:[],felder:{},mann:{},dirty:{},fehler:{},konflikt:{},wahl:{},gruppen:null,
  host:'#pers-tabelle',gruppe:'personen',fix:null,suche:'#pers-suche'};
var PT_QUELLE={p:'Person',sw:'Schwimmer',tr:'Trainer',tri:'Triathlon',trt:'Triathlon-Trainer',fs:'Fitness',ft:'Fitness-Trainer'};
/* Reiter Trainer/Sportler: Sportart + Rolle → Art des alten Datensatzes */
var PT_ART={schwimmen:{sportler:'sw',trainer:'tr'},triathlon:{sportler:'tri',trainer:'trt'},fitness:{sportler:'fs',trainer:'ft'}};
var PT_SPARTE={s:'schwimmen',tri:'triathlon',fit:'fitness'};
function ptGruppen(){
  if(PT.gruppen) return PT.gruppen;
  var g={p:true,sw:true,tr:true,tri:true,fs:true,zu:true};
  try{ var s=JSON.parse(localStorage.getItem('lsv07i_pt_gruppen')||'null'); if(s&&typeof s==='object') $.each(g,function(k){ if(typeof s[k]==='boolean') g[k]=s[k]; }); }catch(e){}
  PT.gruppen=g; return g;
}
function ptDirtyAnzahl(){ var n=0; $.each(PT.dirty,function(id,f){ n+=Object.keys(f).length; }); return n; }
function ptName(z){ return (z.werte.vorname||'')+' '+(z.werte.nachname||''); }
function ptWert(z,k){ var d=PT.dirty[z.id]; return d&&Object.prototype.hasOwnProperty.call(d,k)?d[k]:z.werte[k]; }
function ptLaden(){
  $(PT.host).html('<span class="i-laedt i-muted">Lädt…</span>');
  ajax('lsv07i_pers_tab_laden').done(function(r){
    if(!r||!r.success){ $(PT.host).html('<div class="i-notice i-notice-r">'+esc((r&&r.data&&r.data.message)||'Fehler.')+'</div>'); return; }
    PT.zeilen=r.data.zeilen||[]; PT.felder=r.data.felder||{}; PT.mann=r.data.mannschaften||{};
    PT.dirty={}; PT.fehler={}; PT.konflikt={}; PT.wahl={};
    ptRender();
  }).fail(function(xhr){ $(PT.host).html('<div class="i-notice i-notice-r">'+esc(errMsg(xhr))+'</div>'); });
}
function ptGefiltert(){
  var q=($(PT.suche).val()||'').toLowerCase(), fS=PT.fix?PT.fix.sparte:($('#pers-f-sparte').val()||''), fR=PT.fix?PT.fix.rolle:($('#pers-f-rolle').val()||'');
  var art=PT.fix?PT_ART[fS][fR]:'';
  return $.grep(PT.zeilen,function(z){
    if(q){ var w=z.werte, hay=(w.vorname+' '+w.nachname+' '+(w.email||'')+' '+(w.dsv_id||'')+' '+(w.mitgliedsnummer||'')+' '+(z.wp_konto||'')).toLowerCase(); if(hay.indexOf(q)<0) return false; }
    if(fS||fR){ if(!(art&&z.hat&&z.hat[art])&&!$.grep(z.sparten_rollen||[],function(x){ return (!fS||x.sparte===fS)&&(!fR||x.rolle===fR); }).length) return false; }
    return true;
  });
}
function ptEingabe(z,k,f){
  var v=ptWert(z,k), lab=esc(f.label+' — '+ptName(z)), da=' class="pt-ein" data-id="'+z.id+'" data-k="'+k+'" aria-label="'+lab+'"';
  switch(f.typ){
    case 'bool': return '<input type="checkbox"'+da+(String(v)==='1'?' checked':'')+'>';
    case 'geschlecht': return '<select'+da+'>'+$.map([['','–'],['W','w'],['M','m'],['D','d']],function(o){ return '<option value="'+o[0]+'"'+(String(v||'')===o[0]?' selected':'')+'>'+o[1]+'</option>'; }).join('')+'</select>';
    case 'datum': case 'geburt': return '<input type="date"'+da+' value="'+esc(v||'')+'">';
    case 'lang': return '<textarea rows="1"'+da+' maxlength="5000">'+esc(v||'')+'</textarea>';
    case 'email': return '<input type="email"'+da+' value="'+esc(v||'')+'" maxlength="150">';
    default: return '<input type="text"'+da+' value="'+esc(v||'')+'" maxlength="'+(f.typ==='text40'?40:f.typ==='text60'?60:80)+'">';
  }
}
function ptZelle(z,k,f){
  if(z.werte[k]===null) return '<td class="pt-leer" title="Kein '+PT_QUELLE[f.quelle]+'-Datensatz">–</td>';
  var d=PT.dirty[z.id], cls=[], titel=[];
  if(d&&Object.prototype.hasOwnProperty.call(d,k)) cls.push('pt-geaendert');
  var abw=(z.abweichungen||{})[k];
  if(abw&&abw.length){ cls.push('pt-abw'); titel.push('Weicht ab — '+$.map(abw,function(a){ return a.quelle+': '+(a.wert===''?'(leer)':a.wert); }).join(', ')); }
  var fe=PT.fehler[z.id+'|'+k]; if(fe){ cls.push('pt-fehler'); titel.push(fe); }
  return '<td class="'+cls.join(' ')+'"'+(titel.length?' title="'+esc(titel.join(' · '))+'"':'')+'>'+ptEingabe(z,k,f)
    +(abw&&abw.length?' <button type="button" class="pt-angleichen" data-id="'+z.id+'" data-k="'+k+'" title="Diesen Wert überall eintragen" aria-label="'+esc(f.label+' bei '+ptName(z)+' überall angleichen')+'">⇄</button>':'')+'</td>';
}
function ptRender(){
  var g=ptGruppen(), zeilen=ptGefiltert(), n=ptDirtyAnzahl(), nw=Object.keys(PT.wahl).length;
  var keys=$.grep(Object.keys(PT.felder),function(k){ return g[PT.felder[k].quelle]; });
  var h='<div class="pt-leiste">'
    +'<span class="pt-gruppen">Spalten: '+$.map([['p','Person'],['sw','Schwimmer'],['tr','Trainer'],['tri','Triathlon'],['fs','Fitness'],['zu','Zuordnung']],function(o){
        return '<label><input type="checkbox" class="pt-gruppe" data-g="'+o[0]+'"'+(g[o[0]]?' checked':'')+'> '+o[1]+'</label>'; }).join(' ')+'</span>'
    +'<span class="pt-knoepfe"><button id="pt-verwerfen" class="i-btn i-btn-g i-btn-sm"'+(n?'':' disabled')+'>Verwerfen</button> '
    +'<button id="pt-speichern" class="i-btn i-btn-p i-btn-sm"'+(n?'':' disabled')+'>Speichern'+(n?' ('+n+')':'')+'</button></span></div>';
  h+='<div class="pt-massen'+(nw?'':' pt-aus')+'"><strong>'+nw+' gewählt:</strong> '
    +'<select id="pt-m-aktion" class="i-ctl" aria-label="Massenaktion"><option value="">Aktion wählen…</option><option value="aktiv">Aktiv setzen</option><option value="inaktiv">Inaktiv setzen</option>'
    +'<option value="mannschaft_add">Mannschaft zuweisen</option><option value="mannschaft_weg">Aus Mannschaft entfernen</option><option value="rolle_add">Sparte/Rolle zuweisen</option><option value="rolle_weg">Sparte/Rolle entfernen</option></select> '
    +'<select id="pt-m-sparte" class="i-ctl" aria-label="Sparte" style="display:none"><option value="schwimmen">Schwimmen</option><option value="triathlon">Triathlon</option><option value="fitness">Fitness</option></select> '
    +'<select id="pt-m-rolle" class="i-ctl" aria-label="Rolle" style="display:none"><option value="sportler">Sportler</option><option value="trainer">Trainer</option></select> '
    +'<select id="pt-m-mann" class="i-ctl" aria-label="Mannschaft" style="display:none"></select> '
    +'<button id="pt-m-los" class="i-btn i-btn-p i-btn-sm"'+(nw?'':' disabled')+'>Ausführen</button></div>';
  if(!zeilen.length){ $(PT.host).html(h+'<span class="i-muted">Keine Personen gefunden.</span>'); ptMassenVorwahl(); return; }
  var alleGewaehlt=zeilen.every(function(z){ return PT.wahl[z.id]; });
  h+='<div class="pt-wrap"><table class="pt-tab"><thead><tr><th class="pt-fix"><input type="checkbox" id="pt-alle"'+(alleGewaehlt?' checked':'')+' aria-label="Alle angezeigten wählen"> Name</th>';
  $.each(keys,function(i,k){ h+='<th class="pt-q-'+PT.felder[k].quelle+'">'+esc(PT.felder[k].label)+'</th>'; });
  if(g.zu) h+='<th>Sparten / Rollen</th><th>Mannschaften</th><th>WP-Konto</th><th>Kontakte</th>';
  h+='</tr></thead><tbody>';
  $.each(zeilen,function(i,z){
    h+='<tr data-id="'+z.id+'"'+(PT.konflikt[z.id]?' class="pt-konflikt" title="Inzwischen woanders geändert — bitte neu laden"':'')+'>'
      +'<td class="pt-fix"><input type="checkbox" class="pt-wahl" data-id="'+z.id+'"'+(PT.wahl[z.id]?' checked':'')+' aria-label="'+esc(ptName(z))+' wählen"> '
      +'<strong>'+esc((z.werte.nachname||'')+', '+(z.werte.vorname||''))+'</strong>'+(String(z.werte.aktiv)==='0'?' <span class="i-bdg i-bdg-r">inaktiv</span>':'')+'</td>';
    $.each(keys,function(j,k){ h+=ptZelle(z,k,PT.felder[k]); });
    if(g.zu){
      h+='<td class="pt-lesen">'+($.map(z.sparten_rollen||[],function(x){ return esc(x.sparte+': '+x.rolle); }).join('<br>')||'<span class="i-muted">–</span>')+'</td>'
        +'<td class="pt-lesen">'+($.map(z.mannschaften||[],function(m){ return esc(m.name)+' <span class="i-muted">('+esc(m.rolle)+(m.art==='haupt'?', Haupt':m.art==='zusatz'?', zusätzlich':'')+')</span>'; }).join('<br>')||'<span class="i-muted">–</span>')+'</td>'
        +'<td class="pt-lesen">'+(z.wp_konto?esc(z.wp_konto):'<span class="i-muted">–</span>')+'</td>'
        +'<td class="pt-lesen">'+(z.kontakte===null?'<span class="i-muted">–</span>':($.map(z.kontakte,esc).join('<br>')||'<span class="i-muted">keine</span>'))+'</td>';
    }
    h+='</tr>';
  });
  h+='</tbody></table></div><div class="i-lbl-hint" style="margin-top:8px">Gelb umrandet: Der Wert weicht im Schwimmer-, Trainer-, Triathlon- oder Fitness-Datensatz ab — ⇄ trägt ihn überall ein. '
    +'Name, Geburtsdatum, E-Mail, Telefon, DSV-ID und Aktiv werden beim Speichern überall mitgeschrieben. Sparten, Mannschaften und WP-Konto ändern: Massenaktion oder „Bearbeiten" in der Liste. Bankdaten und Adresse stehen bewusst nicht in der Tabelle.</div>';
  var $w=$(PT.host+' .pt-wrap'), oben=$w.scrollTop()||0, links=$w.scrollLeft()||0;
  $(PT.host).html(h);
  $(PT.host+' .pt-wrap').scrollTop(oben).scrollLeft(links);
  ptMassenVorwahl();
}
/* Im festen Filter (Reiter Trainer/Sportler) sind Sparte und Rolle der
   Massenaktion vorgewählt. */
function ptMassenVorwahl(){
  if(!PT.fix) return;
  $(PT.host+' #pt-m-sparte').val(PT.fix.sparte); $(PT.host+' #pt-m-rolle').val(PT.fix.rolle);
}
/* Wo die Tabelle gerade steht. Es gibt immer nur eine offene Tabelle:
   unter Personen oder in einem der Reiter Trainer/Sportler. */
function ptAus(){
  if(!PT.an) return true;
  if(ptDirtyAnzahl()&&!confirm('Es gibt ungespeicherte Änderungen in der Tabelle. Verwerfen?')) return false;
  PT.an=false; PT.dirty={}; PT.fehler={}; PT.wahl={};
  $(PT.host).empty();   // keine doppelten Bedienelemente (IDs) in zwei Reitern
  if(PT.gruppe==='personen'){ $('#pers-ansicht').attr('aria-pressed','false').text('Tabelle'); $('#pers-liste').show(); $('#pers-tabelle').hide(); renderAdmPersonen(); }
  else ptGruppeZeigen(PT.gruppe,false);
  return true;
}
function ptAnsicht(an){
  if(!an){ ptAus(); return; }
  if(!ptAus()) return;
  PT.an=true; PT.gruppe='personen'; PT.host='#pers-tabelle'; PT.fix=null; PT.suche='#pers-suche';
  $('#pers-ansicht').attr('aria-pressed','true').text('Liste');
  $('#pers-liste').hide(); $('#pers-tabelle').show();
  ptLaden();
}
/* Reiter Trainer bzw. Sportler: Tabelle statt Liste der gewählten Sportart */
function ptGruppeZeigen(gruppe,an){
  var $c=$('#i-p-adm-'+gruppe), map=ADM_PANEL_MAP[gruppe], sport=ADM_SPORT_STATE[gruppe]||'s';
  $c.find('.pt-gr-ansicht').attr('aria-pressed',an?'true':'false').text(an?'Liste':'Tabelle');
  $c.find('.pt-gr-suche').toggle(an); $('#pt-host-'+gruppe).toggle(an);
  $('#'+map[sport]).css('display',an?'none':'block');
}
function ptGruppe(gruppe){
  if(PT.an&&PT.gruppe===gruppe){ ptAus(); return; }
  if(!ptAus()) return;
  var sport=ADM_SPORT_STATE[gruppe]||'s';
  PT.an=true; PT.gruppe=gruppe; PT.host='#pt-host-'+gruppe; PT.suche='#pt-suche-'+gruppe;
  PT.fix={sparte:PT_SPARTE[sport],rolle:gruppe==='trainer'?'trainer':'sportler'};
  ptGruppeZeigen(gruppe,true);
  ptLaden();
}
$(document).on('click','.pt-gr-ansicht',function(){ ptGruppe($(this).data('gruppe')); });
$(document).on('input','.pt-gr-suche',function(){ if(PT.an&&PT.suche==='#'+this.id) ptRender(); });
$(document).on('click','.pt-gr-fusion',function(){
  if(PT.an&&ptDirtyAnzahl()){ toast('Bitte zuerst die Änderungen in der Tabelle speichern oder verwerfen.','err'); return; }
  var g=$(this).data('gruppe'), sport=ADM_SPORT_STATE[g]||'s';
  pfStart({sparte:PT_SPARTE[sport],rolle:g==='trainer'?'trainer':'sportler'});
});
$(document).on('click','#pers-ansicht',function(){ ptAnsicht(!PT.an); });
$(document).on('input change','#pers-suche,#pers-f-sparte,#pers-f-rolle',function(){ if(PT.an&&PT.gruppe==='personen') ptRender(); });
$(document).on('change','.pt-gruppe',function(){
  var g=ptGruppen(); g[$(this).data('g')]=this.checked;
  try{ localStorage.setItem('lsv07i_pt_gruppen',JSON.stringify(g)); }catch(e){}
  ptRender();
});
$(document).on('input change','.pt-host .pt-ein',function(){
  var id=parseInt($(this).data('id'),10), k=String($(this).data('k')), z=$.grep(PT.zeilen,function(x){ return x.id===id; })[0]; if(!z) return;
  var v=this.type==='checkbox'?(this.checked?1:0):$(this).val();
  var gleich=String(v)===String(z.werte[k]);
  if(gleich){ if(PT.dirty[id]){ delete PT.dirty[id][k]; if(!Object.keys(PT.dirty[id]).length) delete PT.dirty[id]; } }
  else { (PT.dirty[id]=PT.dirty[id]||{})[k]=v; }
  delete PT.fehler[id+'|'+k];
  $(this).closest('td').toggleClass('pt-geaendert',!gleich).removeClass('pt-fehler');
  var n=ptDirtyAnzahl();
  $('#pt-speichern').prop('disabled',!n).text('Speichern'+(n?' ('+n+')':'')); $('#pt-verwerfen').prop('disabled',!n);
});
$(document).on('click','.pt-host .pt-angleichen',function(){
  var id=parseInt($(this).data('id'),10), k=String($(this).data('k')), z=$.grep(PT.zeilen,function(x){ return x.id===id; })[0]; if(!z) return;
  (PT.dirty[id]=PT.dirty[id]||{})[k]=ptWert(z,k);
  ptRender();
  $(PT.host+' .pt-ein[data-id="'+id+'"][data-k="'+k+'"]').trigger('focus');
});
$(document).on('click','#pt-verwerfen',function(){
  if(!confirm('Alle '+ptDirtyAnzahl()+' ungespeicherten Änderungen verwerfen?')) return;
  PT.dirty={}; PT.fehler={}; ptRender();
});
$(document).on('change','#pt-alle',function(){
  var an=this.checked; $.each(ptGefiltert(),function(i,z){ if(an) PT.wahl[z.id]=true; else delete PT.wahl[z.id]; }); ptRender();
});
$(document).on('change','.pt-host .pt-wahl',function(){
  var id=parseInt($(this).data('id'),10); if(this.checked) PT.wahl[id]=true; else delete PT.wahl[id]; ptRender();
  $(PT.host+' .pt-wahl[data-id="'+id+'"]').trigger('focus');
});
function ptMassenFelder(){
  var a=$('#pt-m-aktion').val()||'', sp=$('#pt-m-sparte').val()||'schwimmen', mit=a.indexOf('mannschaft')===0, rol=a.indexOf('rolle')===0;
  $('#pt-m-sparte,#pt-m-rolle').toggle(mit||rol); $('#pt-m-mann').toggle(mit);
  if(mit){ var m=PT.mann[sp]||{}, h='';
    $.each(m,function(id,name){ h+='<option value="'+esc(id)+'">'+esc(name)+'</option>'; });
    $('#pt-m-mann').html(h||'<option value="">keine Mannschaften</option>'); }
}
$(document).on('change','#pt-m-aktion,#pt-m-sparte',ptMassenFelder);
$(document).on('click','#pt-m-los',function(){
  var ids=Object.keys(PT.wahl).map(function(x){ return parseInt(x,10); }), a=$('#pt-m-aktion').val()||'';
  if(!ids.length) return;
  if(!a){ toast('Bitte eine Aktion wählen.','err'); return; }
  if(ptDirtyAnzahl()){ toast('Bitte zuerst die Änderungen in der Tabelle speichern oder verwerfen.','err'); return; }
  var d={ids:JSON.stringify(ids),aktion:a};
  if(a!=='aktiv'&&a!=='inaktiv'){ d.sparte=$('#pt-m-sparte').val(); d.rolle=$('#pt-m-rolle').val(); }
  if(a.indexOf('mannschaft')===0){ d.mannschaft_id=$('#pt-m-mann').val(); if(!d.mannschaft_id){ toast('Bitte eine Mannschaft wählen.','err'); return; } }
  var text=$('#pt-m-aktion option:selected').text()+(d.mannschaft_id?' „'+$('#pt-m-mann option:selected').text()+'"':'')+(d.sparte?' ('+$('#pt-m-sparte option:selected').text()+', '+$('#pt-m-rolle option:selected').text()+')':'');
  if(!confirm(text+' — für '+ids.length+(ids.length===1?' Person':' Personen')+'?')) return;
  ajax('lsv07i_pers_tab_massen',d).done(function(r){
    if(!r||!r.success){ toast((r&&r.data&&r.data.message)||'Nicht ausgeführt.','err'); return; }
    ptErsetzen(r.data.zeilen||[]); PT.wahl={}; S_persAdm.items=[]; ptRender();
    toast(r.data.message||'Ausgeführt.', (r.data.uebersprungen&&r.data.uebersprungen.length)?'info':undefined);
  }).fail(function(xhr){ toast(errMsg(xhr),'err'); });
});
function ptErsetzen(neu){
  var nach={}; $.each(neu,function(i,z){ nach[z.id]=z; });
  PT.zeilen=$.map(PT.zeilen,function(z){ if(nach[z.id]){ delete PT.dirty[z.id]; delete PT.konflikt[z.id]; return nach[z.id]; } return z; });
}
$(document).on('click','#pt-speichern',function(){
  var aend=[], zeilen=[];
  $.each(PT.dirty,function(id,f){
    var z=$.grep(PT.zeilen,function(x){ return String(x.id)===String(id); })[0]; if(!z) return;
    var felder={}; $.each(f,function(k,v){ felder[k]=String(v); });
    aend.push({id:z.id,stand:z.stand,felder:felder});
    zeilen.push(ptName(z)+': '+$.map(Object.keys(f),function(k){ return PT.felder[k].label; }).join(', '));
  });
  if(!aend.length) return;
  if(!confirm('Diese Änderungen speichern?\n\n'+zeilen.slice(0,15).join('\n')+(zeilen.length>15?'\n… und '+(zeilen.length-15)+' weitere Personen':''))) return;
  ajax('lsv07i_pers_tab_speichern',{aenderungen:JSON.stringify(aend)}).done(function(r){
    if(!r||!r.success){
      var d=(r&&r.data)||{}; PT.fehler={};
      $.each(d.fehler||[],function(i,f){ PT.fehler[f.id+'|'+f.feld]=f.text; });
      $.each(d.konflikte||[],function(i,k){ PT.konflikt[k.id]=true; });
      ptRender(); toast(d.message||'Nicht gespeichert.','err'); return;
    }
    ptErsetzen(r.data.zeilen||[]); PT.fehler={}; S_persAdm.items=[]; ptRender();
    toast(r.data.message||'Gespeichert.');
  }).fail(function(xhr){ toast(errMsg(xhr),'err'); });
});
window.addEventListener('beforeunload',function(e){ if(PT.an&&ptDirtyAnzahl()){ e.preventDefault(); e.returnValue=''; } });


/* ══ PERSONEN ZUSAMMENFÜHREN (9.22.0) ══════════════════════════════
   Vorschläge → Vorschau (Feld für Feld wählen, was umzieht, was die
   Fusion sperrt) → Zusammenführen. 30 Tage lang rückgängig. */
var PF={personen:[],vorschau:null,filter:null};
/* Herkunft einer Person (9.24.0): woher sie stammt, warum inaktiv */
function pfHerkunft(hk,kurz){
  if(!hk) return '';
  var h=hk.herkunft||[], ia=hk.inaktiv||[];
  if(kurz) return (h.length?'<span class="pf-hk">'+esc(h[0])+(h.length>1?' …':'')+'</span>':'')
    +(ia.length?' <span class="i-bdg i-bdg-r" title="'+esc(ia.join(' · '))+'">'+esc(ia[0]==='Person ist inaktiv'?'inaktiv':'Datensatz stillgelegt')+'</span>':'');
  return '<ul class="pf-ul pf-hk-liste">'+$.map(h,function(x){ return '<li>'+esc(x)+'</li>'; }).join('')
    +$.map(ia,function(x){ return '<li class="pf-rot">'+esc(x)+'</li>'; }).join('')+'</ul>';
}
function pfStart(filter){
  if(filter!==undefined) PF.filter=filter||null;
  var fi=PF.filter;
  openModal('m-pers-fusion');
  $('#pf-inhalt').html('<span class="i-laedt i-muted">Lädt…</span>');
  var fertig=0, vs=null, li=null, alle=null;
  function zeigen(){
    if(++fertig<3) return;
    PF.personen=$.grep(alle||[],function(p){ return !fi||$.grep(p.sparten_rollen||[],function(x){ return x.sparte===fi.sparte&&x.rolle===fi.rolle; }).length>0; });
    var h=(fi?'<div class="i-notice i-notice-b" style="margin-top:0">Nur '+esc({schwimmen:'Schwimmen',triathlon:'Triathlon',fitness:'Fitness'}[fi.sparte]+' · '+(fi.rolle==='trainer'?'Trainer':'Sportler'))+'</div>':'')
      +'<p class="i-lbl-hint" style="margin-top:0">Die <strong>bleibende</strong> Person übernimmt alles von der zweiten: Anwesenheiten, Meldungen, Bestzeiten, Dateien, Mannschaften, Rollen … Danach gibt es die zweite nicht mehr. '
      +'Das lässt sich <strong>30 Tage lang rückgängig</strong> machen.</p>'
      +'<p class="i-lbl-hint"><strong>Nur bei exakt gleichem Vornamen und Nachnamen und gleichem Geburtsdatum</strong> — oder wenn das Geburtsdatum genau <strong>einen Tag</strong> abweicht (dann in der Vorschau das richtige wählen). Sonst lehnt das Programm ab. Weicht etwas anderes ab (Tippfehler, fehlendes Geburtsdatum), zuerst die Person in der Tabelle korrigieren.</p>';
    if(PF.sammelInfo&&PF.sammelInfo.length){ h+='<div class="i-notice i-notice-a"><strong>Übersprungen:</strong><br>'+$.map(PF.sammelInfo,esc).join('<br>')+'</div>'; PF.sammelInfo=null; }
    h+='<h4 class="pf-h">Vorschläge</h4>';
    if(vs===null) h+='<div class="i-notice i-notice-r">Vorschläge konnten nicht geladen werden.</div>';
    else if(!vs.length) h+='<p class="i-muted">Keine möglichen Doppelungen gefunden.</p>';
    else{
      // 9.40.2: mehrere Vorschläge auf einmal zusammenführen
      h+='<div class="pf-sammel"><label class="pf-radio"><input type="checkbox" id="pf-alle"> Alle markieren</label>'
        +'<button type="button" class="i-btn i-btn-p i-btn-sm" id="pf-sammel-los" disabled>Markierte zusammenführen (0)</button>'
        +'<span class="i-muted" style="font-size:12px">Es bleibt jeweils die ältere Person, von jedem Feld der vorhandene Wert, beim Geburtsdatum das spätere. Danach ist die Person aktiv.</span></div>';
      h+='<div class="pf-liste">';
      $.each(vs,function(i,pp){
        h+='<div class="pf-paar"><label class="pf-wahl-cb"><input type="checkbox" class="pf-cb" data-a="'+pp.a.id+'" data-b="'+pp.b.id+'" aria-label="Zum Zusammenführen markieren"></label><span>'+esc(pp.a.name)+(pp.a.geburtsdatum?' <span class="i-muted">('+de(pp.a.geburtsdatum)+')</span>':'')+' ↔ '+esc(pp.b.name)+(pp.b.geburtsdatum?' <span class="i-muted">('+de(pp.b.geburtsdatum)+')</span>':'')
          +'<br><span class="i-muted" style="font-size:12px">'+esc(pp.gruende.join(', '))+'</span>'
          +'<span class="pf-hk-zeile"><strong>#'+pp.a.id+':</strong> '+pfHerkunft(pp.a.herkunft,true)+'</span>'
          +'<span class="pf-hk-zeile"><strong>#'+pp.b.id+':</strong> '+pfHerkunft(pp.b.herkunft,true)+'</span></span>'
          +'<button class="i-btn i-btn-g i-btn-sm pf-pruefen" data-a="'+pp.a.id+'" data-b="'+pp.b.id+'">Prüfen</button></div>';
      });
      h+='</div>';
    }
    var opt='<option value="">Person wählen…</option>'+$.map(PF.personen,function(p){ return '<option value="'+p.id+'">'+esc(p.nachname+', '+p.vorname)+(p.geburtsdatum?' ('+de(p.geburtsdatum)+')':'')+' #'+p.id+'</option>'; }).join('');
    h+='<h4 class="pf-h">Selbst wählen</h4><div class="pf-wahl">'
      +'<label>Bleibt<select id="pf-a" class="i-ctl">'+opt+'</select></label>'
      +'<label>Wird übernommen<select id="pf-b" class="i-ctl">'+opt+'</select></label>'
      +'<button id="pf-wahl-los" class="i-btn i-btn-p i-btn-sm">Prüfen</button></div>';
    h+='<h4 class="pf-h">Letzte Zusammenführungen</h4>';
    if(!li||!li.length) h+='<p class="i-muted">Noch keine.</p>';
    else{
      h+='<div class="pf-liste">';
      $.each(li,function(i,f){
        var st=f.status==='zurueck'?'zurückgenommen'+(f.zurueck_am?' am '+de(String(f.zurueck_am).slice(0,10)):''):f.status==='abgelaufen'?'Frist abgelaufen':'rückgängig bis '+de(String(f.bis).slice(0,10));
        h+='<div class="pf-paar"><span>'+esc(f.weg)+' → '+esc(f.bleibt)+'<br><span class="i-muted" style="font-size:12px">'+de(String(f.am).slice(0,10))+(f.von?' · '+esc(f.von):'')+' · '+esc(st)+'</span></span>'
          +(f.kann_zurueck?'<button class="i-btn i-btn-r i-btn-sm pf-zurueck" data-id="'+f.id+'" data-name="'+esc(f.weg)+'">Rückgängig</button>':'')+'</div>';
      });
      h+='</div>';
    }
    $('#pf-inhalt').html(h);
  }
  ajax('lsv07i_fusion_vorschlaege',fi?{sparte:fi.sparte,rolle:fi.rolle}:{}).done(function(r){ vs=r&&r.success?(r.data.paare||[]):null; }).always(zeigen);
  ajax('lsv07i_fusion_liste').done(function(r){ li=r&&r.success?(r.data.fusionen||[]):[]; }).always(zeigen);
  ajax('lsv07i_pers_personen_list').done(function(r){ alle=r&&r.success?((r.data&&r.data.rows)||[]):[]; }).always(zeigen);
}
$(document).on('click','#pers-fusion',function(){
  if(PT.an&&ptDirtyAnzahl()){ toast('Bitte zuerst die Änderungen in der Tabelle speichern oder verwerfen.','err'); return; }
  pfStart(null);
});
function pfSammelZaehlen(){
  var n=$('#pf-inhalt .pf-cb:checked').length;
  $('#pf-sammel-los').prop('disabled',!n).text('Markierte zusammenführen ('+n+')');
  $('#pf-alle').prop('checked',n>0&&n===$('#pf-inhalt .pf-cb').length);
}
$(document).on('change','#pf-alle',function(){ $('#pf-inhalt .pf-cb').prop('checked',this.checked); pfSammelZaehlen(); });
$(document).on('change','#pf-inhalt .pf-cb',pfSammelZaehlen);
$(document).on('click','#pf-sammel-los',function(){
  var paare=$('#pf-inhalt .pf-cb:checked').map(function(){ return {a:parseInt($(this).data('a'),10),b:parseInt($(this).data('b'),10)}; }).get();
  if(!paare.length) return;
  if(!confirm(paare.length+' Paar(e) zusammenführen?\n\nEs bleibt jeweils die ältere Person; von jedem Feld der vorhandene Wert, beim Geburtsdatum das spätere. Die Person ist danach aktiv. Jede Zusammenführung lässt sich 30 Tage lang einzeln rückgängig machen.')) return;
  var $b=$(this).beschaeftigt('Führt zusammen…');
  ajax('lsv07i_fusion_sammel',{paare:JSON.stringify(paare)}).done(function(r){
    if(!r||!r.success){ toast((r&&r.data&&r.data.message)||'Fehler.','err'); $b.frei('Markierte zusammenführen'); return; }
    toast(r.data.message,(r.data.uebersprungen||[]).length?'err':'');
    PF.sammelInfo=r.data.uebersprungen||[];
    pfStart();
  }).fail(function(xhr){ toast(errMsg(xhr),'err'); $b.frei('Markierte zusammenführen'); });
});
$(document).on('click','#pf-inhalt .pf-pruefen',function(){ pfVorschau(parseInt($(this).data('a'),10),parseInt($(this).data('b'),10)); });
$(document).on('click','#pf-wahl-los',function(){
  var a=parseInt($('#pf-a').val(),10)||0, b=parseInt($('#pf-b').val(),10)||0;
  if(!a||!b||a===b){ toast('Bitte zwei verschiedene Personen wählen.','err'); return; }
  pfVorschau(a,b);
});
function pfVorschau(a,b){
  $('#pf-inhalt').html('<span class="i-laedt i-muted">Prüft…</span>');
  ajax('lsv07i_fusion_vorschau',{bleibt:a,weg:b}).done(function(r){
    if(!r||!r.success){ toast((r&&r.data&&r.data.message)||'Nicht möglich.','err'); pfStart(); return; }
    PF.vorschau=r.data; pfVorschauZeigen();
  }).fail(function(xhr){ toast(errMsg(xhr),'err'); pfStart(); });
}
function pfWertText(k,v){
  if(v==='') return '<span class="i-muted">leer</span>';
  if(k==='aktiv') return v==='1'?'aktiv':'inaktiv';
  if(k==='geburtsdatum') return esc(de(v));
  if(k==='geschlecht') return esc({W:'weiblich',M:'männlich',D:'divers'}[v]||v);
  return esc(v).replace(/\n/g,'<br>');
}
function pfVorschauZeigen(){
  var v=PF.vorschau, gesperrt=v.sperren.length||!v.tresor;
  var h='<div class="pf-kopf"><span><strong>Bleibt:</strong> '+esc(v.a.name)+' #'+v.a.id+' · <strong>wird übernommen:</strong> '+esc(v.b.name)+' #'+v.b.id+'</span>'
    +'<button id="pf-tauschen" class="i-btn i-btn-g i-btn-sm">Tauschen</button></div>';
  $.each(v.sperren,function(i,s){ h+='<div class="i-notice i-notice-r">'+esc(s)+'</div>'; });
  if(!v.tresor) h+='<div class="i-notice i-notice-r">Der Tresor kann gerade nicht verschlüsseln. Ohne sichere Rückgängig-Sicherung wird nicht zusammengeführt.</div>';
  h+='<h4 class="pf-h">Welche Angaben bleiben?</h4><div class="i-twrap"><table class="pt-tab pf-tab"><thead><tr><th>Feld</th><th>'+esc(v.a.name)+' #'+v.a.id+'</th><th>'+esc(v.b.name)+' #'+v.b.id+'</th></tr></thead><tbody>';
  $.each(v.werte,function(k,x){
    var gleich=x.a===x.b, standard=x.a!==''?'a':'b';
    // 9.40.1: Geburtstag einen Tag versetzt — das spätere Datum vorschlagen (das frühere ist meist der Einlesefehler)
    if(k==='geburtsdatum'&&!gleich&&x.a&&x.b) standard=x.b>x.a?'b':'a';
    h+='<tr><td>'+esc(x.label)+'</td>';
    if(gleich) h+='<td colspan="2">'+pfWertText(k,x.a)+' <span class="i-muted" style="font-size:12px">(gleich)</span></td>';
    else $.each(['a','b'],function(j,s){
      h+='<td><label class="pf-radio"><input type="radio" name="pf-w-'+k+'" class="pf-w" data-k="'+k+'" value="'+s+'"'+(standard===s?' checked':'')+'> '+pfWertText(k,x[s])+'</label></td>';
    });
    h+='</tr>';
  });
  if(v.konten.a||v.konten.b){
    h+='<tr><td>WordPress-Konto</td>';
    if(v.konten.a&&v.konten.b&&v.konten.a.id!==v.konten.b.id) $.each(['a','b'],function(j,s){
      h+='<td><label class="pf-radio"><input type="radio" name="pf-konto" class="pf-konto" value="'+v.konten[s].id+'"'+(s==='a'?' checked':'')+'> '+esc(v.konten[s].name)+'</label></td>';
    });
    else { var k1=v.konten.a||v.konten.b; h+='<td colspan="2">'+esc(k1.name)+'<input type="hidden" class="pf-konto-fest" value="'+k1.id+'"></td>'; }
    h+='</tr>';
  }
  h+='</tbody></table></div>';
  if(v.konten.a&&v.konten.b&&v.konten.a.id!==v.konten.b.id) h+='<p class="i-lbl-hint">Das andere Konto wird nicht gelöscht. Es ist danach nur keiner Person mehr zugeordnet.</p>';
  if(v.herkunft){
    h+='<h4 class="pf-h">Woher stammen die beiden?</h4><div class="pf-hk-zwei">'
      +'<div><strong>'+esc(v.a.name)+' #'+v.a.id+'</strong>'+pfHerkunft(v.herkunft.a,false)+'</div>'
      +'<div><strong>'+esc(v.b.name)+' #'+v.b.id+'</strong>'+pfHerkunft(v.herkunft.b,false)+'</div></div>';
  }
  if(v.legacy.length){
    h+='<h4 class="pf-h">Datensätze</h4><ul class="pf-ul">'+$.map(v.legacy,function(l){ return '<li><strong>'+esc(l.art)+':</strong> '+esc(l.text)+'</li>'; }).join('')+'</ul>';
  }
  h+='<h4 class="pf-h">Was übernommen wird</h4>';
  if(!v.verweise.length) h+='<p class="i-muted">Die zweite Person hat keine weiteren Einträge.</p>';
  else h+='<ul class="pf-ul">'+$.map(v.verweise,function(x){ return '<li>'+esc(x.titel)+': '+x.anzahl+(x.regel?' <span class="'+(x.regel.indexOf('sperrt')>=0?'pf-rot':'i-muted')+'">— '+esc(x.regel)+'</span>':'')+'</li>'; }).join('')+'</ul>';
  h+='<div class="pf-knoepfe"><button id="pf-zurueck-liste" class="i-btn i-btn-g">Zurück</button> '
    +'<button id="pf-los" class="i-btn i-btn-p"'+(gesperrt?' disabled':'')+'>Zusammenführen</button></div>';
  $('#pf-inhalt').html(h);
}
$(document).on('click','#pf-tauschen',function(){ var v=PF.vorschau; pfVorschau(v.b.id,v.a.id); });
$(document).on('click','#pf-zurueck-liste',pfStart);
$(document).on('click','#pf-los',function(){
  var v=PF.vorschau; if(!v) return;
  var werte={};
  $.each(v.werte,function(k,x){ var s=$('#pf-inhalt .pf-w[data-k="'+k+'"]:checked').val()||(x.a!==''?'a':'b'); werte[k]=x.a===x.b?x.a:x[s]; });
  var konto=$('#pf-inhalt .pf-konto:checked').val()||$('#pf-inhalt .pf-konto-fest').val()||0;
  if(!confirm('„'+v.b.name+'" (#'+v.b.id+') in „'+v.a.name+'" (#'+v.a.id+') zusammenführen?\n\nAlle Einträge gehen auf die bleibende Person über, die zweite wird gelöscht. Rückgängig ist '+v.tage+' Tage lang möglich.')) return;
  ajax('lsv07i_fusion_ausfuehren',{bleibt:v.a.id,weg:v.b.id,stand:v.stand,werte:JSON.stringify(werte),wp_user_id:konto}).done(function(r){
    if(!r||!r.success){ toast((r&&r.data&&r.data.message)||'Nicht zusammengeführt.','err'); return; }
    toast(r.data.message||'Zusammengeführt.');
    S_persAdm.items=[]; S_persAdm.wpUsers=[];
    if(PT.an) ptLaden(); else loadAdmPersonen();
    pfStart();
  }).fail(function(xhr){ toast(errMsg(xhr),'err'); });
});
$(document).on('click','#pf-inhalt .pf-zurueck',function(){
  var id=$(this).data('id'), name=$(this).data('name');
  if(!confirm('Zusammenführung zurücknehmen? „'+name+'" wird wieder eine eigene Person mit ihren Einträgen.\n\nWas seitdem an der bleibenden Person geändert wurde, bleibt erhalten.')) return;
  ajax('lsv07i_fusion_zurueck',{id:id}).done(function(r){
    if(!r||!r.success){ toast((r&&r.data&&r.data.message)||'Nicht zurückgenommen.','err'); return; }
    toast(r.data.message||'Zurückgenommen.');
    S_persAdm.items=[]; S_persAdm.wpUsers=[];
    if(PT.an) ptLaden(); else loadAdmPersonen();
    pfStart();
  }).fail(function(xhr){ toast(errMsg(xhr),'err'); });
});


/* ══ SCHWIMMEN ══════════════════════════════════════════════════ */
function loadSchwimmen(){
  // Schlägt das fehl, MUSS das sichtbar werden. Vorher wurde stillschweigend
  // abgebrochen — auf dem Bildschirm stand dann endlos "Wird geladen…", ohne
  // jeden Hinweis, woran es lag.
  var swFehler=function(text){
    $('#mv-liste').html('<div class="i-notice i-notice-r" style="font-size:13px">'
      +esc(text||'Die Mannschaften konnten nicht geladen werden.')
      +'</div>');
  };
  ajax('lsv07i_schwimmen_get_data').fail(function(xhr){
    swFehler(errMsg(xhr));
  }).done(function(r){
    if(!r||!r.success){
      swFehler((r&&r.data&&r.data.message)||'Die Mannschaften konnten nicht geladen werden.');
      return;
    }
    S.mann=r.data.mannschaften||[];
    S.slots=r.data.slots||[];
    S.alleMann=!!r.data.alle_mannschaften;
    renderMann('');
    fillSel($('#mv-filter'),S.mann,'id','name','Alle Mannschaften');
    fillSel($('#anw-fmann'),S.mann,'id','name','Alle');
    fillSel($('#spr-mann-filter'),S.mann,'id','name','Alle Mannschaften');
    fillSel($('#wk-f-mann'),S.mann,'id','name','Alle');
    fillSel($('#wkstat-mann'),S.mann,'id','name','Alle Mannschaften');
    fillSel($('#refl-mann'),S.mann,'id','name','Mannschaft wählen…');
    fillAnwSlots();
    loadBzMannschaften();
    // Wettkampfliste direkt laden (auch wenn der Tab noch nicht aktiv ist) —
    // aber nur, wenn es den Tab für diesen Nutzer überhaupt gibt. Wer allein
    // das Recht "alle Mannschaften einsehen" hat, bekäme sonst beim Öffnen
    // des Schwimmbereichs eine Fehlermeldung für Daten, die er gar nicht
    // sehen darf.
    var tabs=(LSV07I.access&&LSV07I.access.tabs)||{};
    if(tabs.sw_wk)$('#wk-laden').trigger('click');
  });
}

// Mannschaft
function renderMann(filter){
  var liste=filter?$.grep(S.mann,function(m){return String(m.id)===String(filter);}):S.mann;
  if(!liste.length){$('#mv-liste').html('<div class="i-spin">Keine Mannschaften gefunden.</div>');return;}
  var h='';
  // Wer die Liste nur über das Recht "alle Mannschaften einsehen" sieht,
  // bekommt gesagt, woran er ist — sonst wirkt es wie voller Zugriff.
  var a=LSV07I.access||{};
  if(S.alleMann&&!a.is_admin&&!a.is_schwimmwart){
    h+='<div class="i-notice" id="mv-nur-lesen" style="font-size:12px;margin:0 0 12px">'
      +'Du siehst hier <strong>alle Mannschaften</strong> — nur zum Ansehen. Ändern lassen sich Daten nur in den Mannschaften, für die du als Trainer eingetragen bist.'
      +'</div>';
  }
  $.each(liste,function(i,m){
    h+='<div class="i-card sw-mann-karte">'
      +'<div class="i-card-hd sw-mann-hd"><span>'+esc(m.name)+'</span>'
      +'<span class="sw-mann-anzahl" id="sw-anz-'+m.id+'">…</span></div>'
      +'<div class="i-card-bd" id="sw-m-'+m.id+'"></div></div>';
  });
  $('#mv-liste').html(h);
  $.each(liste,function(i,m){ skel($('#sw-m-'+m.id),'rows',3); });

  // EINE Anfrage für alle Mannschaften. Früher lief je Mannschaft eine
  // eigene — bei einer Handvoll eigener Mannschaften unauffällig, bei allen
  // Mannschaften des Vereins ein Dutzend gleichzeitiger Anfragen, von denen
  // auf kleinen Servern einzelne hängenblieben: dann luden „nicht alle
  // Mannschaften".
  var ids=$.map(liste,function(m){return m.id;});
  ajax('lsv07i_schwimmen_get_schwimmer_alle',{'mannschaft_ids[]':ids}).done(function(r){
    if(!r||!r.success){
      $.each(liste,function(i,m){$('#sw-m-'+m.id).html('<div class="i-muted">Konnte nicht geladen werden.</div>');});
      return;
    }
    var proMann=r.data||{};
    $.each(liste,function(i,m){
      var sw=proMann[String(m.id)]||[];
      $('#sw-anz-'+m.id).text(sw.length===1?'1 Schwimmer':sw.length+' Schwimmer');
      if(!sw.length){$('#sw-m-'+m.id).html('<div class="i-muted">Noch keine Schwimmer zugeordnet.</div>');return;}

      // Bewusst schlank: Name und Attest-Ablauf. Alles Weitere steht im
      // Profil, das sich mit einem Tippen auf die Zeile öffnet.
      var t='<div class="sw-liste">';
      $.each(sw,function(j,s){
        t+='<div class="sw-zeile" data-sid="'+s.id+'" role="button" tabindex="0"'
          +' title="Profil von '+esc(s.first_name+' '+s.last_name)+' öffnen">'
          +'<span class="sw-zeile-name">'+esc(s.last_name+', '+s.first_name)+'</span>'
          +swAttest(s)
          +'<svg class="sw-zeile-pfeil" viewBox="0 0 24 24" fill="none" stroke="currentColor"'
          +' stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">'
          +'<polyline points="9 18 15 12 9 6"/></svg>'
          +'</div>';
      });
      t+='</div>';
      $('#sw-m-'+m.id).html(t);
    });
  }).fail(function(){
    $.each(liste,function(i,m){$('#sw-m-'+m.id).html('<div class="i-muted">Konnte nicht geladen werden.</div>');});
  });
}

/* Attest-Ablauf als Punkt + Datum. Der Punkt zeigt den Zustand auf einen
   Blick, ohne dass eine Beschriftung Platz kostet — wichtig auf dem Handy. */
function swAttest(s){
  if(!s.attest_expires){
    return '<span class="sw-zeile-attest sw-attest-fehlt" title="Kein Attest hinterlegt">'
      +'<span class="sw-attest-punkt"></span><span class="sw-attest-datum">kein Attest</span></span>';
  }
  var klasse=s.attest_status==='abgelaufen'?'sw-attest-abgelaufen'
            :s.attest_status==='laeuft_ab' ?'sw-attest-laeuft'
            :'sw-attest-gueltig';
  var titel =s.attest_status==='abgelaufen'?'Attest abgelaufen'
            :s.attest_status==='laeuft_ab' ?'Attest läuft bald ab'
            :'Attest gültig';
  return '<span class="sw-zeile-attest '+klasse+'" title="'+titel+' bis '+de(s.attest_expires)+'">'
    +'<span class="sw-attest-punkt"></span>'
    +'<span class="sw-attest-datum">'+de(s.attest_expires)+'</span></span>';
}

// Zeile öffnet das Schwimmer-Profil (Maus und Tastatur)
$(document).on('keydown','.sw-zeile',function(e){
  if(e.which===13||e.which===32){ e.preventDefault(); $(this).trigger('click'); }
});
$('#mv-filter').on('change',function(){renderMann($(this).val());});

// Anwesenheit-Mannschafts-Dropdown füllen
function fillAnwSlots(){
  var $s=$('#anw-mann');
  if(!$s.length)return;
  $s.find('option:not(:first-child)').remove();
  // Für jeden Trainer nur die Mannschaften, für die er zuständig ist.
  // Admin/Schwimmwart bekommen alle. Wir nutzen S.slots als Quelle
  // (enthält für den aktuellen User die relevanten Mannschaften).
  var seen={};
  $.each(S.slots||[],function(i,s){
    if(seen[s.mannschaft_id])return;
    seen[s.mannschaft_id]=1;
    var label=esc(s.mannschaft_name)+(s.ist_springer_slot?' (Springer)':'');
    $s.append('<option value="'+s.mannschaft_id+'"'+(s.ist_springer_slot?' style="color:#5b94ff"':'')+'>'+label+'</option>');
  });
  // Die im Mannschaftsbuch festgelegte Standardmannschaft gilt auch hier —
  // es ist dieselbe Frage und dieselbe Person. Nur vorausgewählt, geladen
  // wird nach wie vor erst auf Knopfdruck.
  var standard=parseInt(window.LSV07I&&LSV07I.standard_mannschaft,10)||0;
  if(standard&&!$s.val()&&$s.find('option[value="'+standard+'"]').length){
    $s.val(standard);
  }
}

var curSid=null;



// Admin: Alle Sessions endgültig löschen

// Ausfall rückgängig machen (Button erscheint im Formular wenn Session ausgefallen ist)
$(document).on('click','#anw-ausfall-rueckgaengig',function(){
  var slot=$(this).data('slot'),datum=$(this).data('datum');
  if(!confirm('Ausfall-Markierung für '+de(datum)+' wirklich aufheben?'))return;
  var $b=$(this).beschaeftigt('…');
  ajax('lsv07i_anw_mark_ausfall',{slot_id:slot,datum:datum,ausgefallen:0}).done(function(r){
    if(r.success){
      toast('Ausfall-Markierung aufgehoben.');
      if(curSid)ladeSession(curSid);
    }else toast(r.data&&r.data.message?r.data.message:'Fehler.','err');
  }).fail(function(xhr){toast(errMsg(xhr),'err');}).always(function(){$b.frei('Rückgängig');});
});

function ladeSession(id){
  skel($('#anw-eintraege'),'rows',6);
  $('#anw-form').css('display','block');
  // Statistik-Karte nach oben schieben (nach dem Form)
  $('#anw-stat-card').insertAfter('#anw-form');
  ajax('lsv07i_anw_get_session',{id:id}).done(function(r){
    if(!r.success){toast(r.data.message,'err');return;}
    renderAnwForm(r.data);
  });
}

function renderAnwForm(data){
  var session=data.session,schwimmer=data.schwimmer,trainer=data.trainer,eintraege=data.eintraege;
  // Kommentar zum Training in das Textfeld setzen (kann leer sein)
  $('#anw-kommentar').val(session.kommentar||'');
  var sm={};
  $.each(eintraege,function(i,e){sm[e.teilnehmer_typ+'_'+e.teilnehmer_id]=e.status;});
  if(session.ausgefallen==1){
    var grund=session.ausfall_grund?'<div style="font-size:12px;color:#b45309;margin-top:4px">Grund: '+esc(session.ausfall_grund)+'</div>':'';
    $('#anw-eintraege').html(
      '<div class="i-notice i-notice-y" style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px">'
      +'<div><strong>Training ist als ausgefallen markiert.</strong>'+grund+'</div>'
      +'<button id="anw-ausfall-rueckgaengig" class="i-btn i-btn-g i-btn-sm" data-slot="'+session.slot_id+'" data-datum="'+session.training_datum+'" style="flex-shrink:0">Rückgängig</button>'
      +'</div>'
    );
    $('#anw-save').hide();return;
  }
  var h='';
  if(trainer.length){
    h+='<div style="font-size:11px;font-weight:700;color:#2a5fd0;text-transform:uppercase;letter-spacing:.4px;margin-bottom:6px">Trainer</div>';
    $.each(trainer,function(i,t){
      if(t.ausgeschlossen){
        h+=anwRowAusgeschlossen(t,curSid);
      }else{
        h+=anwRow('trainer',t.id,t.name,sm['trainer_'+t.id]||'abwesend',true,t.is_springer,curSid);
      }
    });
  }
  if(schwimmer.length){
    h+='<div style="font-size:11px;font-weight:700;color:#2a5fd0;text-transform:uppercase;letter-spacing:.4px;margin-top:12px;margin-bottom:8px">Schwimmer</div>';
    h+='<div class="anw-grid">';
    $.each(schwimmer,function(i,s){h+=anwTile('schwimmer',s.id,s.last_name+', '+s.first_name,sm['schwimmer_'+s.id]||'abwesend');});
    h+='</div>';
  }
  if(!h)h='<div class="i-spin">Keine Teilnehmer.</div>';
  $('#anw-eintraege').html(h);$('#anw-save').show();
  anwSaveStatus('saved');
}

// ── Anwesenheits-Status-Styling ──────────────────────────────────
// Status → {icon, Farben}
var ANW_STIL={
  anwesend:  {icon:'✓', bg:'#d1fae5', border:'#059669', text:'#065f46'},
  abwesend:  {icon:'✗', bg:'#fee2e2', border:'#b91c1c', text:'#b91c1c'},
  entschuldigt:{icon:'E',bg:'#fef3c7', border:'#d97706', text:'#b45309'}
};

// Trainer-Zeile (kompakt)
function anwRow(typ,id,name,status,isTr,isSpr,anwId){
  var cur=status||'abwesend';
  var spr=isSpr?' '+bdg('b','Springer'):'';
  var tc=isTr?' i-an-tr':'';
  var isAdmin=LSV07I.access&&(LSV07I.access.is_admin_raw||LSV07I.access.is_schwimmwart);
  function btn(s){
    var st=ANW_STIL[s];
    var aktiv=cur===s;
    return'<button class="i-ab-v2'+(aktiv?' aktiv':'')+'" data-typ="'+typ+'" data-id="'+id+'" data-st="'+s+'" '
      +'style="flex:1;min-width:36px;padding:6px 2px;border:2px solid '+(aktiv?st.border:'#cbd5e1')+';background:'+(aktiv?st.bg:'#f8fafc')+';border-radius:6px;cursor:pointer;font-size:18px;color:'+(aktiv?st.text:'#5b6072')+';font-weight:'+(aktiv?'700':'400')+';transition:all .12s;touch-action:manipulation" title="'+s+'">'+st.icon+'</button>';
  }
  var exclBtn=isAdmin&&anwId
    ?'<button class="i-btn i-btn-r i-btn-sm anw-trainer-excl" data-tid="'+id+'" data-anwid="'+anwId+'" style="font-size:11px;padding:3px 8px;margin-left:8px;flex-shrink:0" title="Trainer aus dieser Session ausschließen">Ausschl.</button>'
    :'';
  return'<div class="i-ar"><div class="i-an'+tc+'">'+esc(name)+spr+exclBtn+'</div><div class="i-abs">'+btn('anwesend')+btn('abwesend')+btn('entschuldigt')+'</div></div>';
}

// Ausgeschlossener Trainer — zeigt Wiedereinfügen-Button
function anwRowAusgeschlossen(t,anwId){
  var isAdmin=LSV07I.access&&(LSV07I.access.is_admin_raw||LSV07I.access.is_schwimmwart);
  var inclBtn=isAdmin&&anwId
    ?'<button class="i-btn i-btn-g i-btn-sm anw-trainer-incl" data-tid="'+t.id+'" data-anwid="'+anwId+'" style="font-size:11px;padding:3px 8px;flex-shrink:0">Einschließen</button>'
    :'';
  return'<div class="i-ar" style="opacity:.5"><div class="i-an i-an-tr" style="text-decoration:line-through">'+esc(t.name)+' <span style="font-size:11px;color:#b91c1c">ausgeschlossen</span>'+inclBtn+'</div><div class="i-abs"></div></div>';
}

// Schwimmer-Kachel (groß)
function anwTile(typ,id,name,status){
  var cur=status||'abwesend';
  function btn(s){
    var st=ANW_STIL[s];
    var aktiv=cur===s;
    return'<button class="i-ab-v2'+(aktiv?' aktiv':'')+'" data-typ="'+typ+'" data-id="'+id+'" data-st="'+s+'" '      +'style="flex:1;padding:8px 4px;border:2px solid '+(aktiv?st.border:'#cbd5e1')+';background:'+(aktiv?st.bg:'#f8fafc')+';border-radius:7px;cursor:pointer;font-size:22px;color:'+(aktiv?st.text:'#5b6072')+';font-weight:'+(aktiv?'700':'400')+';transition:all .12s;touch-action:manipulation" title="'+s+'">'+st.icon+'</button>';
  }
  return'<div class="anw-tile" style="background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.15);border-radius:10px;padding:10px">'
    +'<div style="font-size:12px;font-weight:600;color:#1c1d2e;margin-bottom:8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="'+esc(name)+'">'+esc(name)+'</div>'
    +'<div style="display:flex;gap:5px">'+btn('anwesend')+btn('abwesend')+btn('entschuldigt')+'</div>'
    +'</div>';
}


// Trainer aus Session ausschließen
$(document).on('click','.anw-trainer-excl',function(e){
  e.stopPropagation();
  var tid=$(this).data('tid'),anwId=$(this).data('anwid');
  var trainerName=$(this).closest('.i-an').clone().children('button').remove().end().text().trim();
  var msg='Trainer "'+trainerName+'" dauerhaft aus ALLEN Trainings dieses Slots ausschließen?\n\n(Gilt für jeden '+WD[0]+'-Termin dieser Mannschaft)\n\nRükgängig: Beim nächsten Training auf "Einschließen" klicken.';
  if(!confirm(msg))return;
  var $b=$(this).beschaeftigt('…');
  ajax('lsv07i_anw_trainer_ausschliessen',{anwesenheit_id:anwId,trainer_id:tid}).done(function(r){
    if(r.success){
      var info=r.data&&r.data.slot_info?' für '+r.data.slot_info:'';
      toast('Trainer ausgeschlossen'+info+'.');
      if(curSid)ladeSession(curSid);
    }else toast(r.data&&r.data.message?r.data.message:'Fehler.','err');
  }).always(function(){$b.frei('Ausschl.');});
});

// Trainer wieder einschließen
$(document).on('click','.anw-trainer-incl',function(e){
  e.stopPropagation();
  var tid=$(this).data('tid'),anwId=$(this).data('anwid');
  var $b=$(this).beschaeftigt('…');
  ajax('lsv07i_anw_trainer_einschliessen',{anwesenheit_id:anwId,trainer_id:tid}).done(function(r){
    if(r.success){toast('Trainer wieder eingeschlossen.');if(curSid)ladeSession(curSid);}
    else toast(r.data&&r.data.message?r.data.message:'Fehler.','err');
  }).always(function(){$b.frei('Einschließen');});
});

// Anwesenheits-Button-Klick: nur einer aktiv, nochmal klicken = abwählen (dann Standard anwesend)
$(document).on('click','.i-ab-v2',function(){
  var $btn=$(this);
  var $gruppe=$btn.closest('.i-abs,.anw-tile').find('.i-ab-v2');
  var wasAktiv=$btn.hasClass('aktiv');

  // Alle deaktivieren
  $gruppe.each(function(){
    var s=$(this).data('st');
    var st=ANW_STIL[s];
    $(this).removeClass('aktiv').css({
      'border-color':'#cbd5e1',
      'background':'#f8fafc',
      'color':'#5b6072',
      'font-weight':'400'
    });
  });

  // Wenn war aktiv → auf "abwesend" zurücksetzen (Standard)
  var ziel=wasAktiv?'abwesend':$btn.data('st');
  var $ziel=$gruppe.filter('[data-st="'+ziel+'"]');
  var st=ANW_STIL[ziel];
  $ziel.addClass('aktiv').css({
    'border-color':st.border,
    'background':st.bg,
    'color':st.text,
    'font-weight':'700'
  });

  // Auto-Save: direkt einzelnen Eintrag persistieren
  if(curSid){
    anwSaveStatus('saving');
    ajax('lsv07i_anw_save_eintrag',{
      anwesenheit_id:curSid,
      typ:$ziel.data('typ'),
      teilnehmer_id:$ziel.data('id'),
      status:ziel
    }).done(function(r){
      if(r&&r.success){anwSaveStatus('saved');}
      else{anwSaveStatus('error',r&&r.data&&r.data.message);}
    }).fail(function(xhr){
      anwSaveStatus('error',errMsg(xhr));
    });
  }
});

// Status-Indikator-Helper für Anwesenheit
var anwSaveStatusTimer;
function anwSaveStatus(state, msg){
  var $s=$('#anw-save-status');
  if(!$s.length)return;
  var color='#94a3b8', text='Noch nichts geändert';
  if(state==='dirty'){color='#f59e0b'; text='Ungespeichert…';}
  else if(state==='saving'){color='#5b94ff'; text='Speichert…';}
  else if(state==='saved'){color='#10b981'; text='✓ Gespeichert';}
  else if(state==='error'){color='#ef4444'; text='✗ Fehler'+(msg?': '+msg:'');}
  $s.html('<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:'+color+';vertical-align:middle"></span> <span class="txt">'+esc(text)+'</span>');
  // Nach 2 Sek den "✓ Gespeichert"-State auf neutral zurücksetzen
  if(state==='saved'){
    clearTimeout(anwSaveStatusTimer);
    anwSaveStatusTimer=setTimeout(function(){
      $s.html('<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#10b981;vertical-align:middle"></span> <span class="txt">Alles gespeichert</span>');
    },2000);
  }
}

// Auto-Save Kommentar (debounced)
var anwKommentarTimer;
$(document).on('input','#anw-kommentar',function(){
  clearTimeout(anwKommentarTimer);
  anwSaveStatus('dirty');
  var mann=$('#anw-mann').val(), dat=$('#anw-datum').val();
  var komm=($(this).val()||'').trim();
  if(!mann||!dat)return;
  anwKommentarTimer=setTimeout(function(){
    anwSaveStatus('saving');
    ajax('lsv07i_anw_save_session',{mannschaft_id:mann,datum:dat,kommentar:komm}).done(function(r){
      if(r&&r.success){anwSaveStatus('saved');}
      else{anwSaveStatus('error',r&&r.data&&r.data.message);}
    }).fail(function(xhr){anwSaveStatus('error',errMsg(xhr));});
  },600);
});

$('#anw-save').on('click',function(){
  // Erkennen ob Wettkampf- oder Training-Modus
  var isWk = curWkAnwId && !curSid;
  if(!curSid && !curWkAnwId)return;
  var $b=$(this).beschaeftigt('Speichert…');
  anwSaveStatus('saving');
  var reqs=[];

  if(isWk){
    // Wettkampf-Modus: alle Status-Buttons mit aktivem Font-Weight finden
    $('#anw-eintraege .i-abs, #anw-eintraege .anw-tile').each(function(){
      var $aktiv=$(this).find('.i-ab-wk').filter(function(){
        return $(this).css('font-weight')==='700';
      });
      if(!$aktiv.length)return;
      reqs.push(ajax('lsv07i_wk_anw_save_eintrag',{
        wk_anwesenheit_id:curWkAnwId,
        typ:$aktiv.data('typ'),
        teilnehmer_id:$aktiv.data('id'),
        status:$aktiv.data('st')
      }));
    });
    // Trainer-Abschnitte mitspeichern
    $('.wk-tr-abs').each(function(){
      reqs.push(ajax('lsv07i_wk_anw_save_abschnitte',{
        wk_anwesenheit_id:curWkAnwId,
        trainer_id:$(this).data('tid'),
        abschnitte:parseInt($(this).val(),10)||0
      }));
    });
  } else {
    // Training-Modus: alle aktiven .i-ab-v2-Buttons finden
    $('#anw-eintraege .i-abs, #anw-eintraege .anw-tile').each(function(){
      var $aktiv=$(this).find('.i-ab-v2.aktiv');
      if(!$aktiv.length)return;
      reqs.push(ajax('lsv07i_anw_save_eintrag',{anwesenheit_id:curSid,typ:$aktiv.data('typ'),teilnehmer_id:$aktiv.data('id'),status:$aktiv.data('st')}));
    });
    // Kommentar zum Training mitspeichern
    var mann=$('#anw-mann').val(),dat=$('#anw-datum').val();
    var kommentar=($('#anw-kommentar').val()||'').trim();
    if(mann&&dat){
      reqs.push(ajax('lsv07i_anw_save_session',{mannschaft_id:mann,datum:dat,kommentar:kommentar}));
    }
  }

  if(!reqs.length){
    toast('Keine Einträge gefunden.','err');
    $b.frei('Jetzt speichern');
    anwSaveStatus('saved');
    return;
  }
  $.when.apply($,reqs).done(function(){
    toast('Anwesenheit gespeichert.');
    anwSaveStatus('saved');
  }).fail(function(xhr){
    toast(errMsg(xhr),'err');
    anwSaveStatus('error',errMsg(xhr));
  }).always(function(){$b.frei('Jetzt speichern');});
});;


// Kommentar in der Statistik aufklappen
$(document).on('click','.anw-kom-more',function(e){
  e.preventDefault();e.stopPropagation();
  var $box=$(this).closest('.anw-kom');
  var full=$box.data('full')||'';
  $box.html('<strong style="font-size:11px;text-transform:uppercase;color:var(--c-blue);letter-spacing:.04em">Kommentar</strong><br>'+esc(full));
});
/* Nur die Schwimm-Sessions. Vorher reagierte dieser Klick auf JEDE
   Zeile mit der Klasse i-si — auch auf die vergangenen Triathlon- und
   Fitness-Sessions, und lud dann eine Schwimm-Session ohne Kennung. */
$(document).on('click','#anw-sessions .i-si[data-id]',function(e){
  if($(e.target).closest('button').length)return;
  curSid=$(this).data('id');ladeSession(curSid);$('#anw-form')[0].scrollIntoView({behavior:'smooth'});
});
$(document).on('click','.anw-del-session',function(e){
  e.stopPropagation();
  var id=$(this).data('id');
  var datum=$(this).closest('.i-si').find('div:first-child').text().split('–')[0].trim();
  if(!confirm('Session vom '+datum+' endgültig löschen?\n\nAlle Anwesenheitseinträge werden unwiderruflich gelöscht.'))return;
  var $b=$(this).beschaeftigt('…');
  ajax('lsv07i_anw_delete_session',{id:id}).done(function(r){
    if(r.success){
      toast('Session gelöscht.');
      if(curSid==id){curSid=null;$('#anw-form').css('display','none');}
      $('#anw-suchen').trigger('click');
    }else toast(r.data&&r.data.message?r.data.message:'Fehler.','err');
  }).fail(function(xhr){toast(errMsg(xhr),'err');}).always(function(){$b.frei('Löschen');});
});


// Kommentar-Liste in Statistik aus-/einblenden
$(document).on('click','#stat-kom-toggle',function(){
  var $list=$('#stat-kom-list');
  if($list.is(':visible')){$list.slideUp(150);$(this).text('Einblenden');}
  else{$list.slideDown(150);$(this).text('Ausblenden');}
});

// ═══════════════════════════════════════════════════════════════════════
//  WETTKAMPF-MODUL
// ═══════════════════════════════════════════════════════════════════════

// ── Typ-Switch in der Anwesenheit (Training ⇄ Wettkampf) ───────────────
var anwTyp='training';

// ── Wettkampf-Anwesenheit: Dropdown befüllen ───────────────────────────

var curWkAnwId=null;

function renderWkAnwForm(d){
  var anw=d.anwesenheit,tag=d.tag,mann=d.mannschaft,trainer=d.trainer,schwimmer=d.schwimmer,eintraege=d.eintraege;
  var sm={},abM={};
  $.each(eintraege,function(i,e){
    sm[e.teilnehmer_typ+'_'+e.teilnehmer_id]=e.status;
    if(e.teilnehmer_typ==='trainer')abM[e.teilnehmer_id]=parseInt(e.abschnitte,10)||0;
  });
  var plan=parseInt(tag.abschnitte_plan,10)||1;
  var titel='<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">'
    +'<div><strong>'+esc(tag.wettkampf_name)+'</strong> – '+esc(mann.name)+'</div>'
    +'<div style="font-size:12px;color:#6b6e85">'+de(tag.datum)+' · '+plan+' Abschnitte geplant · '+parseFloat(tag.pauschale).toFixed(2)+' €/Abschnitt</div>'
    +'</div>';
  $('#anw-form-titel').html(titel);
  var h='';
  if(trainer.length){
    h+='<div style="font-size:11px;font-weight:700;color:#2a5fd0;text-transform:uppercase;letter-spacing:.4px;margin-bottom:6px">Trainer</div>';
    $.each(trainer,function(i,t){
      h+=wkAnwTrainerRow(t,sm['trainer_'+t.id]||'abwesend',abM[t.id]||plan,plan);
    });
  }
  if(schwimmer.length){
    h+='<div style="font-size:11px;font-weight:700;color:#2a5fd0;text-transform:uppercase;letter-spacing:.4px;margin-top:12px;margin-bottom:8px">Schwimmer</div>';
    h+='<div class="anw-grid">';
    $.each(schwimmer,function(i,s){h+=wkAnwTile(s.id,s.last_name+', '+s.first_name,sm['schwimmer_'+s.id]||'abwesend');});
    h+='</div>';
  }
  if(!h)h='<div class="i-spin">Keine Teilnehmer.</div>';
  $('#anw-eintraege').html(h);
  $('#anw-form').css('display','block');
  $('#anw-stat-card').insertAfter('#anw-form');
  // Save-Button bleibt sichtbar — Auto-Save speichert direkt, der Button dient
  // als manuelle Bestätigung "alles aktuell gespeichert".
  $('#anw-save').show();
  anwSaveStatus('saved');
}

function wkAnwTrainerRow(t,status,abschnitte,plan){
  var cur=status||'abwesend';
  function btn(s){
    var st=ANW_STIL[s];
    var aktiv=cur===s;
    return'<button class="i-ab-wk" data-wk="1" data-typ="trainer" data-id="'+t.id+'" data-st="'+s+'" '
      +'style="flex:1;min-width:36px;padding:6px 2px;border:2px solid '+(aktiv?st.border:'#cbd5e1')+';background:'+(aktiv?st.bg:'#f8fafc')+';border-radius:6px;cursor:pointer;font-size:18px;color:'+(aktiv?st.text:'#5b6072')+';font-weight:'+(aktiv?'700':'400')+';touch-action:manipulation" title="'+s+'">'+st.icon+'</button>';
  }
  var absCtrl='<input type="number" class="i-ctl wk-tr-abs" data-tid="'+t.id+'" min="0" step="1" value="'+abschnitte+'" style="width:60px;padding:4px;font-size:12px" title="Begleitete Abschnitte">';
  return'<div class="i-ar" style="align-items:center">'
    +'<div class="i-an i-an-tr">'+esc(t.display_name||t.name)+' <span style="font-size:11px;color:#6b6e85">Abschn.: '+absCtrl+'</span></div>'
    +'<div class="i-abs">'+btn('anwesend')+btn('abwesend')+btn('entschuldigt')+'</div>'
    +'</div>';
}

function wkAnwTile(id,name,status){
  var cur=status||'abwesend';
  function btn(s){
    var st=ANW_STIL[s];
    var aktiv=cur===s;
    return'<button class="i-ab-wk" data-wk="1" data-typ="schwimmer" data-id="'+id+'" data-st="'+s+'" '
      +'style="flex:1;padding:8px 4px;border:2px solid '+(aktiv?st.border:'#cbd5e1')+';background:'+(aktiv?st.bg:'#f8fafc')+';border-radius:7px;cursor:pointer;font-size:22px;color:'+(aktiv?st.text:'#5b6072')+';font-weight:'+(aktiv?'700':'400')+';touch-action:manipulation" title="'+s+'">'+st.icon+'</button>';
  }
  return'<div class="anw-tile" style="background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.15);border-radius:10px;padding:10px">'
    +'<div style="font-size:12px;font-weight:600;color:#1c1d2e;margin-bottom:8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="'+esc(name)+'">'+esc(name)+'</div>'
    +'<div style="display:flex;gap:5px">'+btn('anwesend')+btn('abwesend')+btn('entschuldigt')+'</div>'
    +'</div>';
}

// Wettkampf-Status-Button klicken (direktes Speichern, nicht gesammelt)
$(document).on('click','.i-ab-wk',function(){
  if(!curWkAnwId&&!MBWK.tag)return;
  var $btn=$(this);
  var $gruppe=$btn.closest('.i-abs,.anw-tile').find('.i-ab-wk');
  var wasAktiv=$btn.css('font-weight')==='700';
  // Alle zurücksetzen
  $gruppe.each(function(){
    $(this).css({'border-color':'#cbd5e1','background':'#f8fafc','color':'#5b6072','font-weight':'400'});
  });
  var ziel=wasAktiv?'abwesend':$btn.data('st');
  var $ziel=$gruppe.filter('[data-st="'+ziel+'"]');
  var st=ANW_STIL[ziel];
  $ziel.css({'border-color':st.border,'background':st.bg,'color':st.text,'font-weight':'700'});
  // Direkt speichern mit Status-Anzeige (Session erst jetzt anlegen)
  anwSaveStatus('saving');
  wkAnwSicherstellen(function(){
  ajax('lsv07i_wk_anw_save_eintrag',{
    wk_anwesenheit_id:curWkAnwId,
    typ:$btn.data('typ'),
    teilnehmer_id:$btn.data('id'),
    status:ziel
  }).done(function(r){
    if(!r.success){
      toast(r.data&&r.data.message||'Fehler.','err');
      anwSaveStatus('error',r.data&&r.data.message);
      return;
    }
    anwSaveStatus('saved');
  }).fail(function(xhr){
    toast(errMsg(xhr),'err');
    anwSaveStatus('error',errMsg(xhr));
  });
  });
});

// Abschnitte-Änderung speichern (debounced) — mit Status
var wkAbsTimer;
$(document).on('input','.wk-tr-abs',function(){
  var tid=$(this).data('tid');
  var val=parseInt($(this).val(),10)||0;
  clearTimeout(wkAbsTimer);
  anwSaveStatus('dirty');
  wkAbsTimer=setTimeout(function(){
    if(!curWkAnwId&&!MBWK.tag)return;
    anwSaveStatus('saving');
    wkAnwSicherstellen(function(){
    ajax('lsv07i_wk_anw_save_abschnitte',{
      wk_anwesenheit_id:curWkAnwId,trainer_id:tid,abschnitte:val
    }).done(function(r){
      if(r&&r.success)anwSaveStatus('saved');
      else anwSaveStatus('error',r&&r.data&&r.data.message);
    }).fail(function(xhr){anwSaveStatus('error',errMsg(xhr));});
    });
  },500);
});

// ── Wettkampf-Verwaltung (Reiter "Wettkämpfe") ──────────────────────────
$('#wk-laden').on('click',function(){
  var $b=$(this).beschaeftigt('…');
  ajax('lsv07i_wk_list',{mannschaft_id:$('#wk-f-mann').val(),jahr:$('#wk-f-jahr').val()}).done(function(r){
    if(!r.success)return;
    renderWkListe(r.data);
  }).fail(function(xhr){toast(errMsg(xhr),'err');}).always(function(){$b.frei('Laden');});
});

function renderWkListe(rows){
  if(!rows||!rows.length){$('#wk-liste').html('<div class="i-spin">Keine Wettkämpfe.</div>');return;}
  var isAdmin=LSV07I.access&&(LSV07I.access.is_admin_raw||LSV07I.access.is_schwimmwart);
  var h='<div class="i-twrap"><table class="i-tbl"><thead><tr><th>Name</th><th>Von</th><th>Bis</th><th>Mannschaften</th><th>Tage</th><th>Freigabe</th><th></th></tr></thead><tbody>';
  $.each(rows,function(i,w){
    var manns=$.map(w.mannschaften||[],function(m){return esc(m.name);}).join(', ');
    var tage=(w.tage||[]).length;
    var gesAbschn=0;$.each(w.tage||[],function(j,t){gesAbschn+=parseInt(t.abschnitte_plan,10)||0;});
    h+='<tr>'
      +'<td data-label="Name"><strong>'+esc(w.name)+'</strong>'+(w.ort?'<div style="font-size:11px;color:#6b6e85">'+esc(w.ort)+'</div>':'')+'</td>'
      +'<td data-label="Von">'+de(w.datum_von)+'</td>'
      +'<td data-label="Bis">'+de(w.datum_bis)+'</td>'
      +'<td data-label="Mannschaften">'+manns+'</td>'
      +'<td data-label="Tage">'+tage+' Tag(e), '+gesAbschn+' Abschn.</td>'
      +'<td data-label="Freigabe">'+wkFreigabeBadge(w)+'</td>'
      +'<td><button class="i-btn i-btn-g i-btn-sm wk-stamm-edit" data-id="'+w.id+'">Bearbeiten</button></td>'
      +'</tr>';
  });
  h+='</tbody></table></div>';
  $('#wk-liste').html(h);
}

function wkFreigabeBadge(w){
  if(parseInt(w.freigegeben,10)===1) return '<span class="i-bdg i-bdg-g">Freigegeben</span>';
  var hatAusschreibung=($.inArray('ausschreibung',w.dokumente||[])>=0)
    ||parseInt(w.ohne_ausschreibung,10)===1;
  return hatAusschreibung
    ? '<span class="i-bdg i-bdg-a">Wartet auf Freigabe</span>'
    : '<span class="i-bdg i-bdg-r">Ausschreibung fehlt</span>';
}

$(document).on('click','#wk-neu',function(){wkOpenEdit(0);});
$(document).on('click','.wk-stamm-edit',function(){wkOpenEdit($(this).data('id'));});

// Zustand des gerade geöffneten Wettkampfs im Bearbeiten-Dialog:
// Dokumente/Erinnerungsadressen/Freigabe — nur relevant, wenn eine ID existiert.
var WK={id:0,dokumente:{},freigegeben:false};

function wkOpenEdit(id){
  wkDsv7Zuruecksetzen();
  // Mannschafts-Checkboxen aufbauen
  var manns=S.mann||[];
  var h='';
  $.each(manns,function(i,m){
    h+='<label style="display:flex;align-items:center;gap:6px;padding:4px 10px;border:1px solid rgba(255,255,255,0.15);border-radius:16px;background:rgba(255,255,255,0.06);cursor:pointer"><input type="checkbox" class="mwke-mcb" value="'+m.id+'">'+esc(m.name)+'</label>';
  });
  $('#mwke-mann').html(h);
  if(id){
    $('#mwke-ttl').text('Wettkampf bearbeiten');
    $('#mwke-del').show();
    ajax('lsv07i_wk_get',{id:id}).done(function(r){
      if(!r.success){toast(r.data.message,'err');return;}
      var w=r.data;
      $('#mwke-id').val(w.id);
      $('#mwke-name').val(w.name);
      $('#mwke-ort').val(w.ort);
      $('#mwke-von').val(w.datum_von);
      $('#mwke-bis').val(w.datum_bis);
      $('#mwke-meldeschluss').val(wkDsv7Zeit(w.meldeschluss));
      $('.mwke-mcb').each(function(){
        if(w.mannschaft_ids.indexOf(parseInt($(this).val(),10))>=0)$(this).prop('checked',true);
      });
      wkRenderTage(w.tage);
      wkErweiterungenZeigen(w);
      wkDsv7GespZeigen(w.dsv_datei);
      openModal('m-wkedit');
    });
  }else{
    $('#mwke-ttl').text('Wettkampf anlegen');
    $('#mwke-del').hide();
    $('#mwke-id,#mwke-name,#mwke-ort').val('');
    var heute=heuteLokal();
    $('#mwke-von,#mwke-bis').val(heute);
    $('#mwke-meldeschluss').val('');
    // Bei Neuanlage direkt den ersten Tag generieren
    wkRenderTage([{datum:heute,abschnitte_plan:1}]);
    $('#mwke-ohne-ausschreibung').prop('checked',false);
    WK={id:0,dokumente:{},freigegeben:false,pendingAusschreibung:null,links:[]};
    wkLinksRendern();
    // Die Ausschreibung ist schon beim Anlegen wählbar — sie wird direkt nach
    // dem Speichern hochgeladen. Meldeergebnis/Protokoll und der
    // Freigabe-Block ergeben erst danach Sinn und bleiben zunächst aus.
    $('#mwke-erw').show();
    wkDokZeileRendern($('#mwke-dok-ausschreibung'));
    $('#mwke-dok-meldeergebnis,#mwke-dok-protokoll,#mwke-freigabe-block').hide();
    openModal('m-wkedit');
  }
}

// Dokumente, Erinnerungsadressen und Freigabestatus für einen geladenen
// Wettkampf anzeigen. Wird auch direkt nach dem ersten Speichern eines
// neuen Wettkampfs aufgerufen (dann mit leeren Listen).
function wkErweiterungenZeigen(w){
  WK={
    id:parseInt(w.id,10),
    dokumente:{},
    freigegeben:!!parseInt(w.freigegeben,10)
  };
  $.each(w.dokumente||[],function(i,d){WK.dokumente[d.typ]=d;});
  $('#mwke-ohne-ausschreibung').prop('checked',parseInt(w.ohne_ausschreibung,10)===1);
  WK.links=$.map(w.links||[],function(l){return {titel:l.titel||'',url:l.url||''};});
  wkLinksRendern();
  $('#mwke-erw').show();
  $('#mwke-dok-meldeergebnis,#mwke-dok-protokoll').show();
  wkDokZeileRendern($('#mwke-dok-ausschreibung'));
  wkDokZeileRendern($('#mwke-dok-meldeergebnis'));
  wkDokZeileRendern($('#mwke-dok-protokoll'));

  var kannFreigeben=!!(window.LSV07I&&LSV07I.access&&LSV07I.access.can_wk_approve);
  $('#mwke-freigabe-block').toggle(kannFreigeben);
  if(kannFreigeben) wkFreigabeStatusRendern(w);
}

// ── Frei benannte Links ───────────────────────────────────────────────────
// Werden wie Mannschaften und Tage erst beim Speichern mitgeschickt, damit
// sie auch beim Anlegen schon eingetragen werden können.
function wkLinksRendern(){
  var liste=(WK&&WK.links)||[];
  if(!liste.length){
    $('#mwke-link-liste').html('<div class="i-muted" style="font-size:12px;margin-bottom:8px">'
      +'Noch keine Links hinterlegt.</div>');
    return;
  }
  var h='';
  $.each(liste,function(i,l){
    h+='<div class="mwke-link-zeile" data-i="'+i+'">'
      +'<input type="text" class="i-ctl mwke-link-f" data-f="titel" value="'+esc(l.titel||'')+'"'
      +' placeholder="Name des Knopfes, z. B. Ausschreibung" maxlength="60" aria-label="Name des Knopfes">'
      +'<input type="url" class="i-ctl mwke-link-f" data-f="url" value="'+esc(l.url||'')+'"'
      +' placeholder="https://…" aria-label="Adresse des Links" inputmode="url">'
      +'<button type="button" class="i-btn i-btn-r i-btn-sm mwke-link-del" title="Link entfernen">✕</button>'
      +'</div>';
  });
  $('#mwke-link-liste').html(h);
}

// Haken "keine Ausschreibung": Hinweis an der Dokumentenzeile und der
// Freigabe-Block muessen sofort mitziehen, nicht erst nach dem Speichern.
$(document).on('change','#mwke-ohne-ausschreibung',function(){
  wkDokZeileRendern($('#mwke-dok-ausschreibung'));
  if($('#mwke-freigabe-block').is(':visible')) wkFreigabeStatusRendern({freigegeben:WK.freigegeben?1:0});
});

$(document).on('click','#mwke-link-neu',function(){
  WK.links=WK.links||[];
  if(WK.links.length>=10){toast('Mehr als 10 Links je Wettkampf sind nicht vorgesehen.','err');return;}
  WK.links.push({titel:'',url:''});
  wkLinksRendern();
  $('#mwke-link-liste .mwke-link-zeile').last().find('[data-f="titel"]').trigger('focus');
});

$(document).on('input change','.mwke-link-f',function(){
  var i=parseInt($(this).closest('.mwke-link-zeile').data('i'),10);
  if(isNaN(i)||!WK.links||!WK.links[i])return;
  WK.links[i][$(this).data('f')]=$(this).val();
});

$(document).on('click','.mwke-link-del',function(){
  var i=parseInt($(this).closest('.mwke-link-zeile').data('i'),10);
  if(isNaN(i)||!WK.links)return;
  WK.links.splice(i,1);
  wkLinksRendern();
});

// ── Dokumente (Ausschreibung/Meldeergebnis/Protokoll) ─────────────────────
function wkDokZeileRendern($el){
  var typ=$el.data('typ'), label=$el.data('label');
  var doc=WK.dokumente[typ];
  var h='<div class="mwke-dok-lbl">'+esc(label)+'</div>';
  // Vor dem ersten Speichern vorgemerkte Ausschreibung: Dateiname zeigen,
  // aber noch kein Download-Link (es gibt serverseitig noch nichts).
  if(!doc&&typ==='ausschreibung'&&WK.pendingAusschreibung){
    h+='<div class="mwke-dok-zeile">'
      +'<span class="mwke-dok-datei">'+esc(WK.pendingAusschreibung.name)+'</span>'
      +'<span class="mwke-dok-vorgemerkt">wird beim Speichern hochgeladen</span>'
      +'<label class="i-btn i-btn-g i-btn-sm mwke-dok-ersetzen">Ändern<input type="file" accept="application/pdf" class="mwke-dok-input" data-typ="'+typ+'" hidden></label>'
      +'</div>';
    $el.html(h);
    return;
  }
  if(doc){
    var url=LSV07I.ajax_url+'?action=lsv07i_wk_dok_download&id='+doc.id+'&nonce='+encodeURIComponent(LSV07I.nonce);
    h+='<div class="mwke-dok-zeile">'
      +'<a href="'+esc(url)+'" target="_blank" rel="noopener" class="mwke-dok-datei">'+esc(doc.dateiname)+'</a>'
      +'<label class="i-btn i-btn-g i-btn-sm mwke-dok-ersetzen">Ersetzen<input type="file" accept="application/pdf" class="mwke-dok-input" data-typ="'+typ+'" hidden></label>'
      +'<button type="button" class="i-btn i-btn-r i-btn-sm mwke-dok-del" data-id="'+doc.id+'" data-typ="'+typ+'">Löschen</button>'
      +'</div>';
  }else{
    h+='<div class="mwke-dok-zeile">'
      +'<label class="i-btn i-btn-p i-btn-sm mwke-dok-upload">Hochladen<input type="file" accept="application/pdf" class="mwke-dok-input" data-typ="'+typ+'" hidden></label>'
      +(typ==='ausschreibung'
          ?($('#mwke-ohne-ausschreibung').is(':checked')
              ?'<span class="mwke-dok-vorgemerkt">nicht erforderlich</span>'
              :'<span class="mwke-dok-hinweis">Pflicht vor der Freigabe</span>')
          :'')
      +'</div>';
  }
  $el.html(h);
}

// Ein Wettkampf-Dokument hochladen. Wird sowohl beim direkten Auswählen
// benutzt als auch beim Anlegen, wenn die Ausschreibung schon vorgemerkt
// war und unmittelbar nach dem Speichern nachgereicht wird.
function wkDokUpload(datei,typ,$zeile){
  var fd=new FormData();
  fd.append('action','lsv07i_wk_dok_upload');
  fd.append('nonce',LSV07I.nonce);
  fd.append('wettkampf_id',WK.id);
  fd.append('typ',typ);
  fd.append('datei',datei);
  if($zeile&&$zeile.length)$zeile.css('opacity',.6);
  return $.ajax({url:LSV07I.ajax_url,type:'POST',data:fd,processData:false,contentType:false,dataType:'json',timeout:30000})
    .done(function(r){
      if(!r||!r.success){toast((r&&r.data&&r.data.message)||'Upload fehlgeschlagen.','err');return;}
      WK.dokumente[typ]=r.data.dokument;
      if($zeile&&$zeile.length)wkDokZeileRendern($zeile);
    })
    .always(function(){if($zeile&&$zeile.length)$zeile.css('opacity','');});
}

$(document).on('change','.mwke-dok-input',function(){
  var datei=this.files&&this.files[0];
  if(!datei)return;
  var typ=$(this).data('typ');
  if(datei.type!=='application/pdf'){toast('Nur PDF-Dateien sind erlaubt.','err');this.value='';return;}
  if(datei.size>10*1024*1024){toast('Datei ist zu groß (maximal 10 MB).','err');this.value='';return;}
  var $zeile=$(this).closest('.mwke-dok');
  // Noch nicht gespeichert: Datei vormerken statt abzulehnen. Sie wird
  // direkt nach dem Speichern automatisch hochgeladen — so bleibt das
  // Anlegen inklusive Ausschreibung ein einziger Arbeitsschritt.
  if(!WK.id){
    if(typ!=='ausschreibung'){toast('Bitte zuerst speichern.','err');this.value='';return;}
    WK.pendingAusschreibung=datei;
    wkDokZeileRendern($zeile);
    toast('Ausschreibung vorgemerkt — sie wird beim Speichern hochgeladen.');
    return;
  }
  wkDokUpload(datei,typ,$zeile).done(function(r){
    if(!r||!r.success)return;
    // Mit der Ausschreibung wird der Wettkampf freigebbar — erst dann geht
    // die "bitte freigeben"-Mail raus. Ergebnis direkt hier melden.
    var mailInfo=wkFreigabeMailText(r.data.freigabe_mail);
    if(mailInfo&&mailInfo.fehler) toast(mailInfo.text,'err');
    else toast((r.data.message||'Datei hochgeladen.')+(mailInfo?' '+mailInfo.text:''));
  })
    .fail(function(xhr){toast(errMsg(xhr),'err');});
});

$(document).on('click','.mwke-dok-del',function(){
  var id=$(this).data('id'), typ=$(this).data('typ');
  if(!confirm('Dokument wirklich löschen?'))return;
  var $zeile=$(this).closest('.mwke-dok');
  ajax('lsv07i_wk_dok_delete',{id:id}).done(function(r){
    if(!r.success){toast((r.data&&r.data.message)||'Fehler.','err');return;}
    delete WK.dokumente[typ];
    wkDokZeileRendern($zeile);
    toast('Dokument gelöscht.');
  }).fail(function(xhr){toast(errMsg(xhr),'err');});
});

// ── Freigabe ────────────────────────────────────────────────────────────
function wkFreigabeStatusRendern(w){
  var $s=$('#mwke-freigabe-status');
  if(WK.freigegeben){
    $s.removeClass('i-notice-a i-notice-r').addClass('i-notice-g')
      .html('✓ Freigegeben'+(w.freigegeben_am?' am '+de(w.freigegeben_am.slice(0,10)):'')+(w.freigegeben_von_name?' von '+esc(w.freigegeben_von_name):'')+'. Sichtbar auf der öffentlichen Übersichtsseite.');
    $('#mwke-freigeben').hide();
    $('#mwke-unapprove').show();
  }else{
    // Ohne Ausschreibung ist die Freigabe nur dann blockiert, wenn nicht
    // ausdruecklich vermerkt ist, dass es zu diesem Wettkampf keine gibt.
    var ohne=$('#mwke-ohne-ausschreibung').is(':checked');
    var fehlt=!WK.dokumente.ausschreibung&&!ohne;
    $s.removeClass('i-notice-g').addClass(fehlt?'i-notice-r':'i-notice-a')
      .text(fehlt?'Wartet auf Freigabe — die Ausschreibung fehlt noch.':'Wartet auf Freigabe.');
    $('#mwke-freigeben').show().prop('disabled',fehlt);
    $('#mwke-unapprove').hide();
  }
}
$('#mwke-freigeben').on('click',function(){
  if(!WK.id)return;
  var $b=$(this).beschaeftigt('…');
  ajax('lsv07i_wk_approve',{id:WK.id}).done(function(r){
    if(!r.success){toast((r.data&&r.data.message)||'Fehler.','err');return;}
    WK.freigegeben=true;
    toast(r.data.message||'Freigegeben.');
    schrittWeiter('Freigegeben');
    wkFreigabeStatusRendern({freigegeben_am:heuteLokal(),freigegeben_von_name:LSV07I.user_name});
    $('#wk-laden').trigger('click');
  }).fail(function(xhr){toast(errMsg(xhr),'err');}).always(function(){$b.frei('Jetzt freigeben');});
});
$('#mwke-unapprove').on('click',function(){
  if(!WK.id)return;
  if(!confirm('Freigabe wirklich zurückziehen?\n\nDer Wettkampf verschwindet dann von der öffentlichen Übersichtsseite.'))return;
  ajax('lsv07i_wk_unapprove',{id:WK.id}).done(function(r){
    if(!r.success){toast((r.data&&r.data.message)||'Fehler.','err');return;}
    WK.freigegeben=false;
    toast(r.data.message||'Freigabe zurückgezogen.');
    wkFreigabeStatusRendern({});
    $('#wk-laden').trigger('click');
  }).fail(function(xhr){toast(errMsg(xhr),'err');});
});

function wkRenderTage(tage){
  var h='';
  $.each(tage||[],function(i,t){
    h+='<div class="mwke-tagrow" style="display:flex;gap:8px;align-items:center;margin-bottom:4px">'
      +'<input type="date" class="i-ctl mwke-tag-d" value="'+t.datum+'" style="width:150px">'
      +'<input type="number" class="i-ctl mwke-tag-a" value="'+t.abschnitte_plan+'" min="1" max="10" style="width:90px" title="Abschnitte">'
      +'<span class="i-muted" style="font-size:11px">Abschn.</span>'
      +'<button type="button" class="i-btn i-btn-r i-btn-sm mwke-tag-del" style="font-size:10px">&times;</button>'
      +'</div>';
  });
  $('#mwke-tage').html(h);
}
$(document).on('click','.mwke-tag-del',function(){$(this).closest('.mwke-tagrow').remove();});

/* ── DSV7-Ausschreibung im Wettkampf-Editor (9.17.0) ───────────────────
   Die Datei wird auf dem Server gelesen und als Vorschau gezeigt — „jetzt"
   neben „aus der Datei", je Zeile ein Haken. Übernehmen füllt nur das
   Formular; gespeichert wird wie immer mit „Speichern". Die
   Wettkampfliste der Meldung folgt danach aus derselben Datei (der Server
   liest sie dafür neu). Die Datei selbst wird nirgends abgelegt.        */
var WKDSV7={datei:null,daten:null,anzahl:0,gespeichert:false,liste:false};

function wkDsv7Zuruecksetzen(){
  WKDSV7={datei:null,daten:null,anzahl:0,gespeichert:false,liste:false};
  $('#mwke-dsv7').val('');
  $('#mwke-dsv7-gesp').empty();
  $('#mwke-dsv7-info').empty();
}

/* 9.38.1: gespeicherte DSV-Ausschreibung anzeigen, herunterladen, erneut einlesen */
function wkDsv7GespZeigen(g){
  var $b=$('#mwke-dsv7-gesp');
  if(!g||!g.dateiname){ $b.empty(); return; }
  $b.html('<div class="mwke-dsv7-gesp"><span>Gespeichert: <strong>'+esc(g.dateiname)+'</strong>'
    +(g.format?' (Format '+g.format+')':'')+' · '+esc(de(String(g.gespeichert_am||'').slice(0,10)))+'</span>'
    +'<button type="button" class="i-btn i-btn-g i-btn-sm" id="mwke-dsv7-erneut">Erneut einlesen</button>'
    +'<button type="button" class="i-btn i-btn-g i-btn-sm" id="mwke-dsv7-laden">Herunterladen</button></div>');
}
$(document).on('click','#mwke-dsv7-erneut',function(){
  var wid=parseInt($('#mwke-id').val(),10)||0; if(!wid) return;
  var $b=$(this).beschaeftigt('…');
  ajax('lsv07i_wk_dsv7_vorschau',{wettkampf_id:wid,gespeichert:'1'}).done(function(r){
    if(!r||!r.success){ toast((r&&r.data&&r.data.message)||'Fehler.','err'); return; }
    WKDSV7={datei:null,daten:r.data,anzahl:0,gespeichert:true,liste:false};
    wkDsv7Vorschau(r.data);
  }).fail(function(xhr){ toast(errMsg(xhr),'err'); }).always(function(){ $b.frei('Erneut einlesen'); });
});
$(document).on('click','#mwke-dsv7-laden',function(){
  var wid=parseInt($('#mwke-id').val(),10)||0; if(!wid) return;
  ajax('lsv07i_wk_dsv7_datei',{wettkampf_id:wid}).done(function(r){
    if(!r||!r.success){ toast((r&&r.data&&r.data.message)||'Fehler.','err'); return; }
    var bin=atob(r.data.daten), bytes=new Uint8Array(bin.length);
    for(var i=0;i<bin.length;i++) bytes[i]=bin.charCodeAt(i);
    var url=URL.createObjectURL(new Blob([bytes],{type:r.data.mime})), a=document.createElement('a');
    a.href=url; a.download=r.data.dateiname; document.body.appendChild(a); a.click();
    setTimeout(function(){ URL.revokeObjectURL(url); a.remove(); },1000);
  }).fail(function(xhr){ toast(errMsg(xhr),'err'); });
});

function wkDsv7Zeit(iso){ // 'YYYY-MM-DD HH:MM:SS' → 'YYYY-MM-DDTHH:MM'
  var m=String(iso||'').match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/);
  return m?m[1]+'T'+m[2]:'';
}
function wkDsv7ZeitText(iso){
  var m=String(iso||'').match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/);
  return m?de(m[1])+' '+m[2]:'';
}
function wkDsv7Jg(w){
  if(!w.wertungen) return w.jg_von||w.jg_bis?meldJgText(w):'nicht geprüft';
  return $.map(w.wertungen,function(x){ var t=meldJgText({jg_von:x[0],jg_bis:x[1]})||'offen'; return t+(x[2]==='M'||x[2]==='W'||x[2]==='D'?' ('+x[2].toLowerCase()+')':''); }).join(', ');
}
function wkDsv7Hs(hs){ hs=parseInt(hs,10)||0;
  // 9.40.1: Zeiten immer im DSV-Format HH:MM:SS,hh
  var z2=function(n){ return (n<10?'0':'')+n; }; if(hs>0) return z2(Math.floor(hs/360000))+':'+z2(Math.floor(hs/6000)%60)+':'+z2(Math.floor(hs/100)%60)+','+z2(hs%100);
  var m=Math.floor(hs/6000), s=Math.floor(hs%6000/100), h=hs%100;
  return (m?m+':'+String(s).padStart(2,'0'):String(s))+','+String(h).padStart(2,'0'); }

$(document).on('change','#mwke-dsv7',function(){
  var datei=this.files&&this.files[0];
  if(!datei) return;
  if(datei.size>1024*1024){ toast('Die Datei ist zu gross (höchstens 1 MB).','err'); this.value=''; return; }
  var fd=new FormData();
  fd.append('action','lsv07i_wk_dsv7_vorschau'); fd.append('nonce',LSV07I.nonce);
  fd.append('wettkampf_id',parseInt($('#mwke-id').val(),10)||0); fd.append('datei',datei);
  WKDSV7.gespeichert=false;
  $('#mwke-dsv7-info').html('<span class="i-muted">Wird gelesen…</span>');
  $.ajax({url:LSV07I.ajax_url,type:'POST',data:fd,processData:false,contentType:false,dataType:'json',timeout:30000})
   .done(function(r){
     if(!r||!r.success){ $('#mwke-dsv7-info').empty(); toast((r&&r.data&&r.data.message)||'Die Datei konnte nicht gelesen werden.','err'); $('#mwke-dsv7').val(''); return; }
     WKDSV7.datei=datei; WKDSV7.daten=r.data;
     // Feld leeren: Dieselbe Datei lässt sich so erneut wählen (sonst meldet
     // der Browser keine Änderung). Der Name steht im Hinweis.
     $('#mwke-dsv7').val('');
     var fmt=parseInt(r.data&&r.data.daten&&r.data.daten.format,10)||0;
     $('#mwke-dsv7-info').html('<span class="i-muted" style="font-size:12px">Gelesen: '+esc(datei.name)+(fmt?' (DSV-Standard Format '+fmt+')':'')+'</span>');
     wkDsv7Vorschau(r.data);
   })
   .fail(function(xhr){ $('#mwke-dsv7-info').empty(); toast(errMsg(xhr),'err'); $('#mwke-dsv7').val(''); });
});

function wkDsv7Vorschau(v){
  var d=v.daten||{}, h='';
  if(!v.ok){
    h+='<div class="i-notice i-notice-r"><strong>Diese Datei lässt sich nicht übernehmen.</strong><br>'+$.map(v.fehler||[],esc).join('<br>')+'</div>';
  }
  if(v.hinweise&&v.hinweise.length){
    h+='<div class="i-notice i-notice-a"><strong>Bitte prüfen'+(v.ok?' — übernommen wird nur, was eindeutig ist':'')+':</strong><ul class="dsv7-hinweise">'
      +$.map(v.hinweise,function(t){ return '<li>'+esc(t)+'</li>'; }).join('')+'</ul></div>';
  }
  if(v.ok){
    var jetzt={name:$.trim($('#mwke-name').val()), ort:$.trim($('#mwke-ort').val()),
      zeitraum:$('#mwke-von').val()&&$('#mwke-bis').val()?de($('#mwke-von').val())+' – '+de($('#mwke-bis').val()):'',
      meldeschluss:$('#mwke-meldeschluss').val()?wkDsv7ZeitText($('#mwke-meldeschluss').val().replace('T',' ')):''};
    var ve=d.veranstaltung||{};
    var neu={name:ve.name||'', ort:ve.ort||'', zeitraum:de(d.datum_von)+' – '+de(d.datum_bis)
      +' ('+$.map(d.tage||[],function(t){ return de(t.datum)+': '+t.abschnitte_plan+' Abschn.'; }).join(', ')+')',
      meldeschluss:d.meldeschluss?wkDsv7ZeitText(d.meldeschluss):''};
    var neuerWk=!(parseInt($('#mwke-id').val(),10)>0);
    var gleich=function(a,b){ return String(a||'').toLowerCase()===String(b||'').toLowerCase(); };
    var zeile=function(k,titel,a,b,an,hinweis){
      return '<tr><td>'+titel+'</td><td>'+(a?esc(a):'<span class="i-muted">leer</span>')+'</td><td>'+(b?esc(b):'<span class="i-muted">—</span>')
        +(hinweis?'<div class="i-muted" style="font-size:11px">'+esc(hinweis)+'</div>':'')+'</td>'
        +'<td style="text-align:center"><input type="checkbox" class="dsv7-hk" data-k="'+k+'"'+(an?' checked':'')+(b?'':' disabled')+' aria-label="'+esc(titel)+' übernehmen"></td></tr>';
    };
    var vorZ=function(k){ return !jetzt[k]||neuerWk||gleich(jetzt[k],neu[k].split(' (')[0]); };
    var n=(d.wettkaempfe||[]).length, alt=parseInt(v.liste_jetzt,10)||0;
    h+='<table class="i-tbl dsv7-tab"><thead><tr><th>Angabe</th><th>Jetzt</th><th>Aus der Datei</th><th>Übernehmen</th></tr></thead><tbody>'
      +zeile('name','Name',jetzt.name,neu.name,vorZ('name'))
      +zeile('ort','Ort',jetzt.ort,neu.ort,vorZ('ort'))
      +zeile('zeitraum','Tage und Abschnitte',jetzt.zeitraum,neu.zeitraum,!jetzt.zeitraum||neuerWk||gleich(jetzt.zeitraum,neu.zeitraum.split(' (')[0]),
        neuerWk?'':'Fallen Tage weg, gehen dort erfasste Anwesenheiten verloren.')
      +zeile('meldeschluss','Meldeschluss',jetzt.meldeschluss,neu.meldeschluss,!!neu.meldeschluss&&(vorZ('meldeschluss')))
      +zeile('liste','Wettkampfliste der Meldung',alt?alt+' Wettkämpfe':'',n+' Wettkämpfe',!alt,
        alt?'Ersetzt die vorhandene Liste. Gespeicherte Meldungen bleiben, wie sie sind.':'Wird nach dem Speichern übernommen.')
      +'</tbody></table>';
    // 9.38.0: Angaben, die die Meldedateien (DSV7/DSV8/Lenex) brauchen
    var BAHN_T={'16':'16 m','20':'20 m','25':'25 m (Kurzbahn)','33':'33 m','50':'50 m (Langbahn)','FW':'Freiwasser','X':'sonstige'};
    var ZM_T={HANDZEIT:'Handzeit',AUTOMATISCH:'automatisch',HALBAUTOMATISCH:'halbautomatisch'};
    var bahn=String(ve.bahn||'').toUpperCase(), zm=String(ve.zeitmessung||'').toUpperCase();
    var abs=$.map($.isArray(d.abschnitte)?d.abschnitte:$.map(d.abschnitte||{},function(x){ return [x]; }),function(a){
      return 'Abschn. '+a.nr+': '+de(a.datum)+(a.anfang?(a.relativ?' (relativ) ':' ')+a.anfang+' Uhr':' – Anfangszeit fehlt');
    });
    h+='<div class="i-notice dsv7-meta" style="font-size:12px"><strong>Für die Meldedateien</strong> (wird mit der Wettkampfliste übernommen): '
      +'Bahnlänge '+esc(BAHN_T[bahn]||(bahn||'fehlt'))+' · Zeitmessung '+esc(ZM_T[zm]||(zm||'fehlt'))
      +(abs.length?'<br>'+esc(abs.join(' · ')):'')+'</div>';
    h+='<details class="dsv7-wk"><summary>Wettkämpfe ansehen ('+n+')</summary><div class="i-twrap"><table class="i-tbl"><thead><tr>'
      +'<th>Nr.</th><th>Abschn.</th><th>Strecke</th><th>Geschl.</th><th>Jahrgänge</th><th>Pflichtzeit</th></tr></thead><tbody>';
    $.each(d.wettkaempfe||[],function(i,w){
      h+='<tr><td>'+esc(w.nr)+(w.art==='V'?' <span class="i-muted">V</span>':'')+'</td><td>'+esc(String(w.abschnitt))+'</td>'
        +'<td>'+esc(w.strecke_text||w.strecke)+'</td><td>'+({W:'w',M:'m',D:'divers',X:'mixed'}[w.geschlecht]||'')+'</td>'
        +'<td>'+esc(wkDsv7Jg(w))+'</td><td>'+esc($.map(w.pflicht||[],function(p){ return wkDsv7Hs(p[2])+' ('+(meldJgText({jg_von:p[0],jg_bis:p[1]})||'alle')+')'; }).join(', '))+'</td></tr>';
    });
    h+='</tbody></table></div></details>';
  }
  $('#dsv7-inhalt').html(h);
  $('#dsv7-uebernehmen').prop('disabled',!v.ok);
  openModal('m-dsv7');
}

$(document).on('click','#dsv7-uebernehmen',function(){
  var v=WKDSV7.daten; if(!v||!v.ok) return;
  var d=v.daten, an=function(k){ return $('#dsv7-inhalt .dsv7-hk[data-k="'+k+'"]').is(':checked:not(:disabled)'); }, teile=[];
  if(an('name')){ $('#mwke-name').val(d.veranstaltung.name); teile.push('Name'); }
  if(an('ort')){ $('#mwke-ort').val(d.veranstaltung.ort); teile.push('Ort'); }
  if(an('zeitraum')){ $('#mwke-von').val(d.datum_von); $('#mwke-bis').val(d.datum_bis); wkRenderTage(d.tage); teile.push('Tage'); }
  if(an('meldeschluss')){ $('#mwke-meldeschluss').val(wkDsv7Zeit(d.meldeschluss)); teile.push('Meldeschluss'); }
  // 9.38.1: Die Datei (und ihre Eckdaten) wird immer beim Wettkampf
  // gespeichert — auch wenn die Wettkampfliste bleiben soll.
  WKDSV7.liste=an('liste');
  WKDSV7.anzahl=WKDSV7.liste?(d.wettkaempfe||[]).length:0;
  closeModal('m-dsv7',true);
  $('#mwke-dsv7-info').html('<div class="i-notice i-notice-g" style="margin-top:6px">'
    +(teile.length?esc(teile.join(', '))+' eingetragen. ':'')
    +(WKDSV7.anzahl?'Die Wettkampfliste ('+WKDSV7.anzahl+' Wettkämpfe) wird beim Speichern übernommen. ':'Die Wettkampfliste bleibt, wie sie ist. ')
    +'Die DSV-Datei wird mit Bahnlänge, Zeitmessung und Abschnitten beim Wettkampf gespeichert. Zum Übernehmen auf „Speichern" tippen.</div>');
});

// Nach dem Speichern: Wettkampfliste aus derselben Datei übernehmen
function wkDsv7Nachreichen(wettkampfId){
  if(!(WKDSV7.datei||WKDSV7.gespeichert)||!WKDSV7.daten||!wettkampfId) return;
  var fd=new FormData();
  fd.append('action','lsv07i_wk_dsv7_uebernehmen'); fd.append('nonce',LSV07I.nonce);
  fd.append('wettkampf_id',wettkampfId); fd.append('liste',WKDSV7.liste?'1':'0');
  if(WKDSV7.gespeichert) fd.append('gespeichert','1'); else fd.append('datei',WKDSV7.datei);
  $.ajax({url:LSV07I.ajax_url,type:'POST',data:fd,processData:false,contentType:false,dataType:'json',timeout:30000})
   .done(function(r){
     if(!r||!r.success){ toast('Wettkampf gespeichert, aber die Wettkampfliste nicht: '+((r&&r.data&&r.data.message)||'unbekannter Fehler'),'err'); return; }
     wkDsv7Zuruecksetzen();
     wkDsv7GespZeigen(r.data.gespeichert);
     $('#mwke-dsv7-info').html('<div class="i-notice i-notice-g" style="margin-top:6px">'+esc(r.data.message||'Wettkampfliste übernommen.')+'</div>');
     toast(r.data.message||'Wettkampfliste übernommen.');
   })
   .fail(function(xhr){ toast('Wettkampf gespeichert, aber die Wettkampfliste nicht: '+errMsg(xhr),'err'); });
}


// Hilfsfunktion: String-basierte Datums-Iteration ohne Zeitzonen-Fallen.
// JavaScript's toISOString() arbeitet in UTC, was bei lokalen Mitternacht-
// Zeitstempeln Daten um einen Tag verschiebt (in MEZ/MESZ negativ).
// Deshalb rein mit YYYY-MM-DD-Strings rechnen.
function wkIsoAddDay(iso){
  // iso = 'YYYY-MM-DD' → gibt den Folgetag als YYYY-MM-DD zurück
  var p=iso.split('-');
  var d=new Date(Date.UTC(parseInt(p[0],10),parseInt(p[1],10)-1,parseInt(p[2],10)));
  d.setUTCDate(d.getUTCDate()+1);
  var y=d.getUTCFullYear(),
      m=String(d.getUTCMonth()+1).padStart(2,'0'),
      dd=String(d.getUTCDate()).padStart(2,'0');
  return y+'-'+m+'-'+dd;
}

// Beim Datum-von/bis-Ändern Tage automatisch generieren.
// Bestehende Tage im Bereich behalten, fehlende ergänzen, Tage außerhalb entfernen.
$(document).on('change','#mwke-von, #mwke-bis',function(){
  var von=$('#mwke-von').val(),bis=$('#mwke-bis').val();
  if(!von||!bis)return;
  if(von>bis){
    // Falls bis < von: bis auf von setzen, damit der User sinnvoll weiterarbeiten kann
    $('#mwke-bis').val(von);
    bis=von;
  }
  // Bestehende Tage einsammeln (Datum → Abschnitte-Wert)
  var bestehende={};
  $('.mwke-tagrow').each(function(){
    var d=$(this).find('.mwke-tag-d').val();
    var a=parseInt($(this).find('.mwke-tag-a').val(),10)||1;
    if(d)bestehende[d]=a;
  });
  // Neue Liste: jeder Tag im Bereich; bestehende Abschnittswerte übernehmen
  var tageArr=[];
  var cur=von;
  // Sicherheitsgrenze gegen versehentliche 10-Jahres-Bereiche
  var maxSchritte=62;
  while(cur<=bis && maxSchritte-- > 0){
    tageArr.push({datum:cur,abschnitte_plan:bestehende[cur]||1});
    cur=wkIsoAddDay(cur);
  }
  wkRenderTage(tageArr);
});

// Beschreibt das Ergebnis der automatischen Freigabe-Anfrage-Mail. Ein
// fehlgeschlagener Versand blieb früher komplett unsichtbar — dadurch war
// "es kommt keine Mail an" von außen nicht zu unterscheiden von "es wurde
// gar nicht erst versucht". Liefert {text, fehler} oder null.
function wkFreigabeMailText(m){
  if(!m||!m.status)return null;
  // Schon verschickt bzw. noch nicht so weit — beides ist kein Fehler und
  // braucht keine eigene Meldung.
  if(m.status==='bereits_gesendet')return null;
  if(m.status==='warte_auf_ausschreibung')
    return {text:'Die Freigabe-Anfrage geht raus, sobald die Ausschreibung hochgeladen ist.',fehler:false};
  if(m.status==='gesendet')
    return {text:'Freigabe-Anfrage an '+m.anzahl+' Empfänger verschickt.',fehler:false};
  if(m.status==='keine_empfaenger')
    return {text:'Achtung: Es ist niemand als Empfänger der Freigabe-Anfrage hinterlegt — es wurde keine Mail verschickt. '
      +'Bitte unter Admin → Mails eine Adresse mit Haken bei „Freigabe-Anfrage" eintragen.',fehler:true};
  if(m.status==='deaktiviert')
    return {text:'Hinweis: Die Freigabe-Anfrage-Mail ist unter Admin → Mails ausgeschaltet — es wurde keine Mail verschickt.',fehler:true};
  return {text:'Die Freigabe-Anfrage-Mail konnte nicht verschickt werden (der Server hat den Versand abgelehnt). '
    +'Bitte unter Admin → Mails den Testmail-Knopf prüfen — meist fehlt die SMTP-Konfiguration.',fehler:true};
}

$('#mwke-save').on('click',function(){
  var id=$('#mwke-id').val();
  var name=$('#mwke-name').val().trim();
  var ort=$('#mwke-ort').val().trim();
  var von=$('#mwke-von').val();
  var bis=$('#mwke-bis').val();
  if(!name||!ort||!von||!bis){feldFehler('Name, Ort, Datum von und bis sind Pflicht.','#mwke-name','#mwke-ort','#mwke-von','#mwke-bis');return;}
  if(von>bis){feldFehler('"Datum von" muss vor oder gleich "Datum bis" liegen.','#mwke-von','#mwke-bis');return;}
  var mann=[];$('.mwke-mcb:checked').each(function(){mann.push(parseInt($(this).val(),10));});
  if(!mann.length){toast('Mindestens eine Mannschaft auswählen.','err');return;}

  // Wichtig: Tage-Liste IMMER aus dem Datumsbereich neu generieren,
  // um sicherzustellen dass der erste/letzte Tag nicht durch verpasste
  // change-Events fehlt. Bestehende Abschnittswerte behalten.
  var bestehende={};
  $('.mwke-tagrow').each(function(){
    var d=$(this).find('.mwke-tag-d').val();
    var a=parseInt($(this).find('.mwke-tag-a').val(),10)||1;
    if(d)bestehende[d]=a;
  });
  var tage=[], cur=von, maxSchritte=62;
  while(cur<=bis && maxSchritte-- > 0){
    tage.push({datum:cur,abschnitte_plan:bestehende[cur]||1});
    cur=wkIsoAddDay(cur);
  }

  var warNeu=!id;
  var $b=$(this).beschaeftigt('…');
  ajax('lsv07i_wk_save',{
    id:id,name:name,ort:ort,
    datum_von:von,datum_bis:bis,
    mannschaft_ids_json:JSON.stringify(mann),
    tage_json:JSON.stringify(tage),
    ohne_ausschreibung:$('#mwke-ohne-ausschreibung').is(':checked')?1:0,
    meldeschluss:$('#mwke-meldeschluss').val()||'',
    links_json:JSON.stringify($.map((WK&&WK.links)||[],function(l){
      return {titel:(l.titel||''),url:(l.url||'')};
    }))
  }).done(function(r){
    if(!r.success){toast(r.data.message,'err');return;}
    wkDsv7Nachreichen(parseInt(r.data.id,10)||id);
    // Der Mail-Hinweis muss ZULETZT kommen: Toasts überschreiben sich
    // gegenseitig, und eine fehlgeschlagene Freigabe-Mail ist die wichtigere
    // Information als die reine Speicher-Bestätigung.
    var mailInfo=wkFreigabeMailText(r.data.freigabe_mail);

    // Der Jahresfilter der Liste steht auf dem laufenden Jahr. Ein Wettkampf
    // im Folgejahr wäre nach dem Speichern nicht zu sehen und wirkte dadurch
    // wie "nicht angelegt". Filter deshalb auf das Jahr des Wettkampfs
    // nachziehen, damit er anschließend garantiert in der Liste steht.
    var wkJahr=(von||'').slice(0,4);
    if(wkJahr&&$('#wk-f-jahr').val()!==wkJahr) $('#wk-f-jahr').val(wkJahr);

    var pending=WK.pendingAusschreibung;
    if(warNeu){
      $('#mwke-id').val(r.data.id);
      $('#mwke-ttl').text('Wettkampf bearbeiten');
      $('#mwke-del').show();
      WK.id=parseInt(r.data.id,10);
      WK.pendingAusschreibung=null;
      $('#mwke-dok-meldeergebnis,#mwke-dok-protokoll').show();
      var kannFreigeben=!!(window.LSV07I&&LSV07I.access&&LSV07I.access.can_wk_approve);
      $('#mwke-freigabe-block').toggle(kannFreigeben);
      if(kannFreigeben) wkFreigabeStatusRendern({freigegeben:0});

      if(pending){
        // Vorgemerkte Ausschreibung jetzt nachreichen — damit ist das Anlegen
        // in einem Schritt fertig und die Freigabe-Mail geht direkt raus.
        wkDokUpload(pending,'ausschreibung',$('#mwke-dok-ausschreibung'))
          .done(function(u){
            if(!u||!u.success){
              toast('Wettkampf angelegt, aber die Ausschreibung konnte nicht hochgeladen werden: '
                +((u&&u.data&&u.data.message)||'unbekannter Fehler'),'err');
              return;
            }
            if(kannFreigeben) wkFreigabeStatusRendern({freigegeben:0});
            var mi=wkFreigabeMailText(u.data.freigabe_mail);
            if(mi&&mi.fehler) toast(mi.text,'err');
            else toast('Wettkampf angelegt, Ausschreibung hochgeladen.'+(mi?' '+mi.text:''));
          })
          .fail(function(xhr){
            toast('Wettkampf angelegt, aber die Ausschreibung konnte nicht hochgeladen werden: '+errMsg(xhr),'err');
          })
          .always(function(){$('#wk-laden').trigger('click');});
      }else{
        if(mailInfo&&mailInfo.fehler) toast(mailInfo.text,'err');
        else toast('Wettkampf angelegt.'+(mailInfo?' '+mailInfo.text:'')+' Bitte jetzt die Ausschreibung als PDF hochladen.');
      }
    }else{
      var txt='Wettkampf gespeichert ('+tage.length+' Tag'+(tage.length!==1?'e':'')+').'
        +(r.data.freigabe_zurueckgezogen?' Die Freigabe wurde zurückgezogen, da sich die Daten geändert haben.':'');
      closeModal('m-wkedit');
      if(mailInfo&&mailInfo.fehler) toast(mailInfo.text,'err');
      else toast(txt+(mailInfo?' '+mailInfo.text:''));
    }
    $('#wk-laden').trigger('click');
  }).fail(function(xhr){toast(errMsg(xhr),'err');}).always(function(){$b.frei('Speichern');});
});

$('#mwke-del').on('click',function(){
  var id=$('#mwke-id').val();
  if(!id)return;
  if(!confirm('Wettkampf wirklich löschen?\n\nAlle Anwesenheiten und automatisch erzeugte Abrechnungs-Einträge werden mit entfernt.'))return;
  ajax('lsv07i_wk_delete',{id:id}).done(function(r){
    if(!r.success){toast(r.data.message,'err');return;}
    toast('Wettkampf gelöscht.');
    closeModal('m-wkedit');
    $('#wk-laden').trigger('click');
  });
});

// ── Wettkampf-Statistik ────────────────────────────────────────────────
$('#wkstat-laden').on('click',function(){
  var $b=$(this).beschaeftigt('…');
  ajax('lsv07i_wk_statistik',{mannschaft_id:$('#wkstat-mann').val(),von:$('#wkstat-von').val(),bis:$('#wkstat-bis').val()}).done(function(r){
    if(!r.success)return;
    var g=r.data.wk_tage_gesamt,sw=r.data.schwimmer||[];
    if(!sw.length){$('#wkstat-content').html('<span class="i-muted">Keine Daten.</span>');return;}
    var h='<span class="i-muted">Wettkampftage gesamt (im Filter): <strong>'+g+'</strong></span>'
      +'<div class="i-twrap" style="margin-top:8px"><table class="i-tbl"><thead><tr><th>Name</th><th>Anw.</th><th>Abw.</th><th>Ents.</th><th>Quote</th></tr></thead><tbody>';
    $.each(sw,function(i,s){
      var eig=s.gesamt||0;
      var q=eig>0?Math.round(s.anwesend/eig*100):0;
      var qc=q>=75?'g':q>=50?'a':'r';
      h+='<tr><td data-label="Name">'+esc(s.name)+'</td>'
        +'<td data-label="Anw.">'+bdg('g',s.anwesend)+'</td>'
        +'<td data-label="Abw.">'+bdg('r',s.abwesend)+'</td>'
        +'<td data-label="Ents.">'+bdg('a',s.entschuldigt)+'</td>'
        +'<td data-label="Quote">'+bdg(qc,q+'%')+' <span style="font-size:11px;color:#6b6e85">von '+eig+'</span></td></tr>';
    });
    h+='</tbody></table></div>';
    $('#wkstat-content').html(h);
  }).fail(function(xhr){toast(errMsg(xhr),'err');}).always(function(){$b.frei('Laden');});
});

// ── Offene Wettkampftage in der Abrechnung nachtragen ──────────────────
$(document).on('click','#tr-wkoffen-jetzt',function(){
  $('#tr-add-wk-offen').trigger('click');
});
$(document).on('click','#tr-add-wk-offen',function(){
  var abrId=window._curAbrId||$('#mwk-abr-id').val();
  if(!abrId){toast('Keine Abrechnung aktiv.','err');return;}
  skel($('#mwko-liste'),'rows',4);
  openModal('m-wkoffen');
  ajax('lsv07i_wk_offene_tage',{abrechnung_id:abrId}).done(function(r){
    if(!r.success){toast(r.data.message,'err');return;}
    var rows=r.data;
    if(!rows.length){$('#mwko-liste').html('<div class="i-muted">Keine offenen Wettkampftage gefunden.</div>');return;}
    var h='<div class="i-twrap"><table class="i-tbl"><thead><tr><th>Datum</th><th>Wettkampf</th><th>Mannschaft</th><th>Abschn.</th><th>Status</th><th></th></tr></thead><tbody>';
    $.each(rows,function(i,t){
      var statusBdg=t.eigener_status==='anwesend'?bdg('g','anwesend'):bdg('b','nicht erfasst');
      h+='<tr>'
        +'<td data-label="Datum">'+de(t.datum)+'</td>'
        +'<td data-label="Wettkampf">'+esc(t.wettkampf_name)+'</td>'
        +'<td data-label="Mannschaft">'+esc(t.mannschaft_name||'')+'</td>'
        +'<td data-label="Abschn."><input type="number" class="i-ctl wko-abs" min="1" max="10" value="'+t.abschnitte_plan+'" style="width:60px;padding:4px"></td>'
        +'<td data-label="Status">'+statusBdg+'</td>'
        +'<td data-label=""><button class="i-btn i-btn-p i-btn-sm wko-add" data-abr="'+abrId+'" data-datum="'+t.datum+'" data-name="'+esc(t.wettkampf_name)+'" data-tagid="'+t.wettkampf_tag_id+'" data-mannid="'+t.mannschaft_id+'">Hinzufügen</button></td>'
        +'</tr>';
    });
    h+='</tbody></table></div>';
    $('#mwko-liste').html(h);
  }).fail(function(xhr){toast(errMsg(xhr),'err');});
});

$(document).on('click','.wko-add',function(){
  var $r=$(this).closest('tr');
  var abs=parseInt($r.find('.wko-abs').val(),10)||1;
  var $b=$(this).beschaeftigt('…');
  // Nutzt den bestehenden save_wettkampf-Endpoint mit Wettkampftag-Bezug
  ajax('lsv07i_abr_save_wettkampf',{
    abrechnung_id:$(this).data('abr'),
    datum:$(this).data('datum'),
    name:$(this).data('name'),
    abschnitte:abs,
    wettkampf_tag_id:$(this).data('tagid'),
    mannschaft_id:$(this).data('mannid')
  }).done(function(r){
    if(!r.success){toast(r.data&&r.data.message||'Fehler.','err');return;}
    toast('Wettkampftag hinzugefügt.');
    $r.fadeOut(200,function(){$(this).remove();});
    // Abrechnung neu laden falls offen
    if($('#tr-laden').length)$('#tr-laden').trigger('click');
  }).fail(function(xhr){toast(errMsg(xhr),'err');}).always(function(){$b.frei('Hinzufügen');});
});

// Wettkampf-Mannschaft-Filter und Statistik-Dropdowns mit S.mann füllen
/* (entfernt in v7.37.0: wkFillFilterDropdowns war ungenutzt — die
   Wettkampf-Filter-Dropdowns befüllt loadSchwimmen() via fillSel.) */
// Wird vom Schwimmen-Loader automatisch mit-befüllt (siehe loadSchwimmen).

$('#spr-laden').on('click',function(){
  var von=$('#spr-von').val(),bis=$('#spr-bis').val();
  if(!von||!bis){feldFehler('Bitte Zeitraum angeben.','#spr-von','#spr-bis');return;}
  var $b=$(this).beschaeftigt('…');
  skel($('#spr-grid'),'rows',3);
  ajax('lsv07i_springer_get_plan',{von:von,bis:bis}).done(function(r){
    if(r.success){r.data.mannschaft_filter=$('#spr-mann-filter').val();renderSpr(r.data);}
  }).fail(function(xhr){toast(errMsg(xhr),'err');}).always(function(){$b.frei('Anzeigen');});
});
// Mannschaftsfilter live anwenden ohne neu laden
$('#spr-mann-filter').on('change',function(){
  if(window._sprLastData){window._sprLastData.mannschaft_filter=$(this).val();renderSpr(window._sprLastData);}
});

function renderSpr(d){
  window._sprLastData=d;
  var slots=d.slots||[],springer=d.springer||[],eigen=d.eigene_mannschaften||[],cm=d.count_map||{},af=d.ausfall_set||{},tid=d.trainer_id,von=d.von,bis=d.bis;
  var mannFilter=d.mannschaft_filter||'';
  var list=[];
  var vd=new Date(von),bd=new Date(bis);
  for(var cur=new Date(vd);cur<=bd;cur.setDate(cur.getDate()+1)){
    var iso=cur.toISOString().slice(0,10);
    var wt=cur.getDay()||7;
    $.each(slots,function(i,s){
      if(parseInt(s.wochentag)!==wt)return;
      if(mannFilter&&String(s.mannschaft_id)!==String(mannFilter))return;  // Mannschaftsfilter
      var key=s.id+'_'+iso;
      var isEigen=$.inArray(String(s.mannschaft_id),eigen)>=0;
      var isAuf=!!af[key];
      var anz=cm[key]||0;
      var isEin=false;$.each(springer,function(j,sp){if(sp.slot_id==s.id&&sp.training_datum===iso&&sp.trainer_id==tid)isEin=true;});
      var alle=$.grep(springer,function(sp){return sp.slot_id==s.id&&sp.training_datum===iso;});
      list.push({s:s,iso:iso,key:key,isEigen:isEigen,isAuf:isAuf,anz:anz,isEin:isEin,alle:alle});
    });
  }
  if(!list.length){$('#spr-grid').html('<span class="i-muted">Keine Trainings im Zeitraum.</span>');return;}
  var h='<div class="i-sg">';
  $.each(list,function(i,t){
    var sb='';
    if(t.isAuf)sb=bdg('r','Ausgefallen');
    else if(t.isEigen)sb=bdg('b','Eigene Mannschaft');
    else if(t.anz>=2)sb=bdg('a','Belegt 2/2');
    var sn=t.alle.length?$.map(t.alle,function(sp){return esc(sp.trainer_name);}).join(', '):'–';
    var btn='';
    if(!t.isEigen&&!t.isAuf){
      if(t.isEin)btn='<button class="i-btn i-btn-g i-btn-sm spr-aus" data-slot="'+t.s.id+'" data-dat="'+t.iso+'">Austragen</button>';
      else if(t.anz<2)btn='<button class="i-btn i-btn-p i-btn-sm spr-ein" data-slot="'+t.s.id+'" data-dat="'+t.iso+'">Als Springer eintragen</button>';
    }
    h+='<div class="i-sc'+(t.isAuf?' aus':'')+'"><div class="i-sc-t">'+esc(t.s.mannschaft_name)+' '+sb+'</div><div class="i-sc-m">'+WD[t.s.wochentag]+', '+de(t.iso)+' | '+String(t.s.zeit_von||'').slice(0,5)+'-'+String(t.s.zeit_bis||'').slice(0,5)+'</div><div class="i-sc-s">Springer ('+t.anz+'/2): <strong>'+sn+'</strong></div>'+btn+'</div>';
  });
  h+='</div>';$('#spr-grid').html(h);
}
$(document).on('click','.spr-ein',function(){
  var $b=$(this).prop('disabled',true);
  ajax('lsv07i_springer_eintragen',{slot_id:$(this).data('slot'),datum:$(this).data('dat')}).done(function(r){
    if(r.success){toast('Als Springer eingetragen.');schrittWeiter('Eingetragen');$('#spr-laden').trigger('click');}else toast(r.data.message,'err');
  }).fail(function(xhr){toast(errMsg(xhr),'err');}).always(function(){$b.prop('disabled',false);});
});
$(document).on('click','.spr-aus',function(){
  if(!confirm('Springer-Schicht austragen?'))return;
  var $b=$(this).prop('disabled',true);
  ajax('lsv07i_springer_austragen',{slot_id:$(this).data('slot'),datum:$(this).data('dat')}).done(function(r){
    if(r.success){toast('Ausgetragen.');$('#spr-laden').trigger('click');}else toast(r.data.message,'err');
  }).fail(function(xhr){toast(errMsg(xhr),'err');}).always(function(){$b.prop('disabled',false);});
});

/* ══ VERWALTUNG ════════════════════════════════════════════════ */
var VW={abr:[],profile:null};
function ladeVwAbr(status){
  status=status||'';
  var imArchiv=$('#vw-archiv').val()==='1';
  // Die Überschrift sagt mit, in welcher der beiden Ansichten man gerade ist.
  $('#vw-titel').text(imArchiv?'Archivierte Abrechnungen':'Eingereichte Abrechnungen');
  skel($('#vw-liste'),'rows',5);
  ajax('lsv07i_abr_get_alle',{status:status,archiv:imArchiv?1:0}).done(function(r){
    if(!r.success){toast(r.data&&r.data.message?r.data.message:'Fehler beim Laden.','err');$('#vw-liste').html('<span class="i-muted">Fehler beim Laden.</span>');return;}
    if(!r.data.length){
      $('#vw-liste').html('<span class="i-muted">'
        +(imArchiv?'Das Archiv ist leer.':'Keine Abrechnungen.')+'</span>');
      return;
    }
    var isAdmin=LSV07I.access&&LSV07I.access.is_admin;
    var isAdminRaw=LSV07I.access&&LSV07I.access.is_admin_raw;
    var h='';
    $.each(r.data,function(i,a){
      var rg=a.rueckgabe_grund?'<div class="i-notice i-notice-r" style="margin-bottom:8px"><strong>Rückgabe-Grund:</strong> '+esc(a.rueckgabe_grund)+'</div>':'';
      // Trainingstage
      var tbl='';
      if(a.trainingstage&&a.trainingstage.length){
        tbl='<div style="margin-top:10px;font-size:11px;font-weight:700;color:#6b6e85;text-transform:uppercase;letter-spacing:.4px">Trainingstage</div>';
        tbl+='<div class="i-twrap"><table class="i-tbl"><thead><tr><th>Datum</th><th>Mannschaft</th><th>Std.</th><th>Quelle</th><th>Betrag</th></tr></thead><tbody>';
        var g=0,satz=parseFloat(a.stundensatz||0);
        $.each(a.trainingstage,function(j,t){g+=parseFloat(t.stunden);tbl+='<tr><td data-label="Datum">'+de(t.datum)+'</td><td data-label="Mannschaft">'+esc(t.mannschaft_name)+'</td><td data-label="Std.">'+parseFloat(t.stunden).toFixed(2)+'</td><td data-label="Quelle">'+bdg('b',t.quelle)+'</td><td data-label="Betrag">'+eur(parseFloat(t.stunden)*satz)+'</td></tr>';});
        tbl+='<tr style="font-weight:700;background:rgba(255,255,255,0.08)"><td colspan="2">Gesamt Training</td><td data-label="Std.">'+g.toFixed(2)+' Std.</td><td data-label=""></td><td data-label="Betrag">'+eur(a.training_betrag)+'</td></tr>';
        if(a.anzahl_mit_vorbereitung>0){
          tbl+='<tr style="background:rgba(91,148,255,0.08)"><td colspan="2">+15 Min &times; '+a.anzahl_mit_vorbereitung+'</td><td data-label="Std.">'+parseFloat(a.vorbereitung_stunden||0).toFixed(2)+' Std.</td><td data-label=""></td><td data-label="Betrag">'+eur(a.vorbereitung_betrag)+'</td></tr>';
        }
        tbl+='</tbody></table></div>';
      }
      // Wettkämpfe
      if(a.wettkampf&&a.wettkampf.length){
        tbl+='<div style="margin-top:10px;font-size:11px;font-weight:700;color:#6b6e85;text-transform:uppercase;letter-spacing:.4px">Wettkämpfe</div>';
        tbl+='<div class="i-twrap"><table class="i-tbl"><thead><tr><th>Datum</th><th>Wettkampf</th><th>Abschnitte</th><th>Betrag</th></tr></thead><tbody>';
        $.each(a.wettkampf,function(j,w){tbl+='<tr><td data-label="Datum">'+de(w.datum)+'</td><td data-label="Wettkampf">'+esc(w.name||'Wettkampf')+'</td><td data-label="Abschnitte">'+w.abschnitte+'</td><td data-label="Betrag">'+eur(w.betrag)+'</td></tr>';});
        tbl+='<tr style="font-weight:700;background:rgba(255,255,255,0.08)"><td colspan="3">Gesamt Wettkämpfe</td><td>'+eur(a.wettkampf_betrag)+'</td></tr></tbody></table></div>';
      }
      // Sonderabrechnung (Tag + Stunden, kein Mannschaftsbezug)
      if(a.sonder&&a.sonder.length){
        tbl+='<div style="margin-top:10px;font-size:11px;font-weight:700;color:#6b6e85;text-transform:uppercase;letter-spacing:.4px">Sonderabrechnung</div>';
        tbl+='<div class="i-twrap"><table class="i-tbl"><thead><tr><th>Datum</th><th>Beschreibung</th><th>Std.</th><th>Betrag</th></tr></thead><tbody>';
        $.each(a.sonder,function(j,t){tbl+='<tr><td data-label="Datum">'+de(t.datum)+'</td><td data-label="Beschreibung">'+esc(t.beschreibung||'')+'</td><td data-label="Std.">'+parseFloat(t.stunden).toFixed(2)+'</td><td data-label="Betrag">'+eur(parseFloat(t.stunden)*parseFloat(a.stundensatz||0))+'</td></tr>';});
        tbl+='<tr style="font-weight:700;background:rgba(255,255,255,0.08)"><td colspan="2">Gesamt Sonderabrechnung</td><td data-label="Std.">'+parseFloat(a.sonder_stunden||0).toFixed(2)+' Std.</td><td data-label="Betrag">'+eur(a.sonder_betrag)+'</td></tr></tbody></table></div>';
      }
      // Kilometer
      if(a.kilometer&&a.kilometer.length){
        tbl+='<div style="margin-top:10px;font-size:11px;font-weight:700;color:#6b6e85;text-transform:uppercase;letter-spacing:.4px">Fahrtkosten</div>';
        tbl+='<div class="i-twrap"><table class="i-tbl"><thead><tr><th>Datum</th><th>Beschreibung</th><th>km</th><th>Betrag</th></tr></thead><tbody>';
        $.each(a.kilometer,function(j,k){var tg=Math.max(1,parseInt(k.tage)||1);var tginfo=tg>1?' <span style="color:#7c7f94;font-size:11px">('+tg+' Tage)</span>':'';tbl+='<tr><td data-label="Datum">'+de(k.datum)+'</td><td data-label="Beschreibung">'+esc(k.beschreibung||'Fahrt')+'</td><td data-label="km">'+parseFloat(k.km).toFixed(1)+tginfo+'</td><td data-label="Betrag">'+eur(k.betrag)+'</td></tr>';});
        tbl+='<tr style="font-weight:700;background:rgba(255,255,255,0.08)"><td colspan="3">Gesamt Fahrtkosten</td><td>'+eur(a.km_betrag)+'</td></tr></tbody></table></div>';
      }
      // Gesamtbetrag
      var vwVorbSpan = (a.anzahl_mit_vorbereitung > 0)
        ? '<span style="color:#6b6e85">+15 Min &times; '+a.anzahl_mit_vorbereitung+': <strong>'+eur(a.vorbereitung_betrag)+'</strong></span>'
        : '';
      var vwSonderSpan = (a.sonder_betrag>0)
        ? '<span style="color:#6b6e85">Sonderabrechnung: <strong>'+eur(a.sonder_betrag)+'</strong></span>'
        : '';
      var summe='<div style="margin-top:10px;padding:8px 12px;background:rgba(91,148,255,0.12);border-radius:6px;display:flex;flex-wrap:wrap;gap:12px;align-items:center;font-size:12px">'
        +'<span style="color:#6b6e85">Stundensatz: <strong>'+eur(a.stundensatz)+'/Std.</strong></span>'
        +'<span style="color:#6b6e85">Training: <strong>'+eur(a.training_betrag)+'</strong></span>'
        +vwVorbSpan
        +'<span style="color:#6b6e85">Wettkämpfe: <strong>'+eur(a.wettkampf_betrag)+'</strong></span>'
        +'<span style="color:#6b6e85">Fahrtkosten: <strong>'+eur(a.km_betrag)+'</strong></span>'
        +vwSonderSpan
        +'<span style="margin-left:auto;font-size:14px;font-weight:700;color:#5b94ff">Gesamt: '+eur(a.gesamt)+'</span>'
        +'</div>';
      // Aktionsbuttons: Schwimmwart/Admin sehen je nach Status unterschiedliche Aktionen
      var acts='';
      if(a.abr_status==='eingereicht'){
        acts='<button class="i-btn i-btn-ok i-btn-sm vw-ok" data-id="'+a.id+'">Genehmigen</button> <button class="i-btn i-btn-r i-btn-sm vw-rg" data-id="'+a.id+'">Zurückgeben</button>';
      } else if(isAdmin&&a.abr_status==='genehmigt'&&!parseInt(a.bezahlt||0,10)){
        // Admin kann eine genehmigte, noch nicht bezahlte Abrechnung zurückgeben
        // (der Server erlaubt Zurückgeben nur aus eingereicht/genehmigt)
        acts='<button class="i-btn i-btn-r i-btn-sm vw-rg" data-id="'+a.id+'">Zurückgeben</button>';
      }
      // Nur echte Administratoren dürfen Abrechnungen löschen – in jedem Status
      // (Entwurf, eingereicht, zurückgegeben, genehmigt).
      // Archivieren blendet nur aus — deshalb für die Verwaltung, nicht nur
      // für Administratoren. Im Archiv wird daraus "Zurückholen".
      var istArchiviert=parseInt(a.archiviert,10)===1;
      acts+=' <button class="i-btn i-btn-g i-btn-sm vw-arch" data-id="'+a.id+'" data-ziel="'+(istArchiviert?0:1)+'">'
        +(istArchiviert?'Zurückholen':'Archivieren')+'</button>';
      if(isAdminRaw){
        acts+=' <button class="i-btn i-btn-g i-btn-sm vw-zu" data-id="'+a.id+'">Zuordnen</button>';
        acts+=' <button class="i-btn i-btn-r i-btn-sm vw-del" data-id="'+a.id+'" data-name="'+esc(a.trainer_name+' – '+a.quartal+' '+a.jahr)+'">Löschen</button>';
      }
      // Hängt die Abrechnung an einem stillgelegten Trainer-Profil, wird sie
      // vom Trainer nie mehr geladen — genau so entstehen zwei Abrechnungen
      // für dasselbe Quartal. Das gehört sichtbar gemacht.
      var verwaist=(a.trainer_aktiv!==null&&a.trainer_aktiv!==undefined&&parseInt(a.trainer_aktiv,10)===0);
      var warn=verwaist
        ? '<div class="i-notice i-notice-a" style="margin-bottom:8px;font-size:12px">Das Trainer-Profil dieser Abrechnung ist deaktiviert — der Trainer kann sie nicht mehr öffnen. Über <strong>Zuordnen</strong> lässt sie sich an das aktive Profil hängen.</div>'
        : '';
      var body=warn+rg+(tbl?summe+tbl:'<span class="i-muted">Keine Einträge.</span>');
      h+='<div class="i-vi"><div class="i-vh kw-vh" data-aid="'+a.id+'"><div><div style="font-weight:600;font-size:13px">'+esc(a.trainer_name)+' – '+a.quartal+' '+a.jahr+' '+sBdg(a.abr_status)+bereichLabel(a.bereich)+(verwaist?' '+bdg('a','Profil inaktiv'):'')+(istArchiviert?' '+bdg('b','Archiviert'):'')+'</div>'+(a.eingereicht_am?'<div style="font-size:12px;color:#6b6e85">Eingereicht: '+de(a.eingereicht_am.slice(0,10))+'</div>':'')+'</div><div style="display:flex;gap:6px">'+acts+'</div></div><div class="i-vb" id="vb-'+a.id+'">'+body+'</div></div>';
    });
    VW.abr=r.data;
    $('#vw-liste').html(h);
  }).fail(function(xhr){toast(errMsg(xhr),'err');$('#vw-liste').html('<span class="i-muted">Fehler beim Laden.</span>');});
}
$('#vw-laden').on('click',function(){ladeVwAbr($('#vw-filter').val());});
// Der Wechsel zwischen Aktuellen und Archiv lädt direkt neu — ohne den
// Umweg über "Laden" sucht man den Knopf sonst vergeblich.
$(document).on('change','#vw-archiv',function(){ladeVwAbr($('#vw-filter').val());});

// Archivieren blendet nur aus: die Abrechnung bleibt vollständig erhalten
// und ist im Archiv weiterhin zu öffnen.
$(document).on('click','.vw-arch',function(e){
  e.stopPropagation();
  var id=$(this).data('id'), ziel=parseInt($(this).data('ziel'),10)?1:0;
  var $b=$(this).beschaeftigt(ziel?'Archiviert…':'Holt zurück…');
  ajax('lsv07i_abr_archivieren',{abrechnung_id:id,archiviert:ziel}).done(function(r){
    if(r&&r.success){
      toast((r.data&&r.data.message)||(ziel?'Abrechnung archiviert.':'Abrechnung zurückgeholt.'));
      ladeVwAbr($('#vw-filter').val());
      return;
    }
    toast((r&&r.data&&r.data.message)||'Fehler.','err');
    $b.frei(ziel?'Archivieren':'Zurückholen');
  }).fail(function(xhr){
    toast(errMsg(xhr),'err');
    $b.frei(ziel?'Archivieren':'Zurückholen');
  });
});

/* ── Abrechnung zuordnen ───────────────────────────────────────────────
   Eine Abrechnung wird über Trainer-Profil, Sparte, Quartal und Jahr
   gefunden. Stimmt eines davon nicht mit dem überein, was der Trainer beim
   Öffnen anfragt, bleibt sie unsichtbar — hier lässt sie sich umhängen. */
function abrzuProfileFuellen(gewaehlt){
  var $s=$('#abrzu-trainer');
  var bauen=function(){
    var h='';
    $.each(VW.profile||[],function(_,t){
      var name=t.display_name||t.name||('Profil '+t.id);
      var zus=[];
      if(parseInt(t.aktiv,10)!==1)zus.push('deaktiviert');
      if(parseInt(t.profile_am_konto,10)>1)zus.push('mehrere Profile am Konto');
      zus.push((parseInt(t.abrechnungen,10)||0)+' Abr.');
      h+='<option value="'+t.id+'">'+esc(name)+' — '+esc(zus.join(', '))+'</option>';
    });
    $s.html(h||'<option value="">Keine Trainer-Profile gefunden</option>');
    if(gewaehlt)$s.val(String(gewaehlt));
  };
  if(VW.profile){bauen();return;}
  $s.html('<option value="">Wird geladen…</option>');
  ajax('lsv07i_abr_trainer_profile').done(function(r){
    VW.profile=(r&&r.success)?(r.data||[]):[];
    bauen();
  }).fail(function(xhr){
    $s.html('<option value="">Fehler beim Laden</option>');
    toast(errMsg(xhr),'err');
  });
}

$(document).on('click','.vw-zu',function(e){
  e.stopPropagation();
  var id=parseInt($(this).data('id'),10);
  var a=null;
  $.each(VW.abr||[],function(_,z){if(parseInt(z.id,10)===id)a=z;});
  if(!a){toast('Abrechnung nicht gefunden. Bitte neu laden.','err');return;}
  $('#abrzu-id').val(id);
  $('#abrzu-bereich').val(a.bereich||'schwimmen');
  $('#abrzu-quartal').val(a.quartal||'Q1');
  $('#abrzu-jahr').val(a.jahr||new Date().getFullYear());
  $('#abrzu-aktuell').html('Aktuell: <strong>'+esc(a.trainer_name||'ohne Profil')+'</strong> — '
    +esc(a.quartal+' '+a.jahr)+', '+esc(a.bereich||'schwimmen')
    +(parseInt(a.trainer_aktiv,10)===0?' <span style="color:#7c2d12">(Profil deaktiviert)</span>':''));
  abrzuProfileFuellen(a.trainer_id);
  openModal('m-abr-zu');
});

$('#abrzu-save').on('click',function(){
  var id=parseInt($('#abrzu-id').val(),10);
  var tid=parseInt($('#abrzu-trainer').val(),10);
  if(!id){toast('Keine Abrechnung ausgewählt.','err');return;}
  if(!tid){feldFehler('Bitte ein Trainer-Profil auswählen.','#abrzu-trainer');return;}
  var $b=$(this).beschaeftigt('Ordnet zu…');
  ajax('lsv07i_abr_zuordnen',{
    abrechnung_id:id, trainer_id:tid,
    bereich:$('#abrzu-bereich').val(),
    quartal:$('#abrzu-quartal').val(),
    jahr:$('#abrzu-jahr').val()
  }).done(function(r){
    if(r&&r.success){
      closeModal('m-abr-zu');
      toast('Abrechnung zugeordnet.');
      VW.profile=null;                       // Zähler neu holen
      ladeVwAbr($('#vw-filter').val());
    }else{
      toast((r&&r.data&&r.data.message)||'Zuordnen fehlgeschlagen.','err');
    }
  }).fail(function(xhr){toast(errMsg(xhr),'err');})
    .always(function(){$b.frei('Zuordnen');});
});

// Admin löscht eine noch nicht eingereichte (Entwurf-)Abrechnung
$(document).on('click','.vw-del',function(e){
  e.stopPropagation();
  var id=$(this).data('id');var name=$(this).data('name');
  if(!confirm('Abrechnung "'+name+'" wirklich unwiderruflich löschen?\n\nAlle Trainingstage, Wettkämpfe und Fahrtkosten dieser Abrechnung werden mitgelöscht.'))return;
  var $b=$(this).beschaeftigt('Löscht…');
  ajax('lsv07i_abr_delete_abrechnung',{abrechnung_id:id}).done(function(r){
    if(r.success){toast('Abrechnung gelöscht.');ladeVwAbr($('#vw-filter').val());}
    else{toast((r.data&&r.data.message)||'Löschen fehlgeschlagen.','err');$b.frei('Löschen');}
  }).fail(function(xhr){toast(errMsg(xhr),'err');$b.frei('Löschen');});
});

// ── Schwimmen: Trainer-Tab (Schwimmwart/Admin) ────────────────────
function loadSwTrainer(){
  if($('#sw-trainer-liste').find('table').length)return; // already loaded
  ajax('lsv07i_schwimmen_get_trainer').done(function(r){
    if(!r.success){$('#sw-trainer-liste').html('<span class="i-muted">Fehler beim Laden.</span>');return;}
    var trainer=r.data.trainer||[];
    // Mannschaften aus der Antwort nehmen (Fallback auf bereits geladene S.mann)
    var mannListe=r.data.mannschaften||S.mann||[];
    if(!trainer.length){$('#sw-trainer-liste').html('<span class="i-muted">Keine Trainer.</span>');return;}
    var h='<div class="i-twrap"><table class="i-tbl"><thead><tr><th>Name</th><th>Telefon</th><th>E-Mail</th><th>Mannschaft(en)</th></tr></thead><tbody>';
    $.each(trainer,function(i,t){
      var ids=t.mannschaft_ids?String(t.mannschaft_ids).split(',').map(function(x){return x.trim();}):[];
      var mn=ids.map(function(id){var m=null;$.each(mannListe,function(j,mm){if(String(mm.id)===id)m=mm;});return m?esc(m.name):'';}).filter(Boolean).join(', ')||'–';
      var dn=t.display_name||t.name;
      h+='<tr>'
        +'<td data-label="Name"><strong>'+esc(dn)+'</strong></td>'
        +'<td data-label="Telefon">'+esc(t.telefon||'–')+'</td>'
        +'<td data-label="E-Mail">'+(t.email_privat||t.email?esc(t.email_privat||t.email):'–')+'</td>'
        +'<td data-label="Mannschaften">'+mn+'</td>'
        +'</tr>';
    });
    h+='</tbody></table></div>';
    $('#sw-trainer-liste').html(h).data('trainer',trainer);
  }).fail(function(xhr){$('#sw-trainer-liste').html('<span class="i-muted">Fehler beim Laden.</span>');});
}

// ── Triathlon: Trainer-Übersicht (Triathlonwart) ──────────────────
function loadTriTrainerUb(){
  if($('#tri-trainer-ub-liste').find('table').length)return;
  ajax('lsv07i_tri_get_trainer').done(function(r){
    if(!r.success||!r.data.length){$('#tri-trainer-ub-liste').html('<span class="i-muted">Keine Trainer.</span>');return;}
    var h='<div class="i-twrap"><table class="i-tbl"><thead><tr><th>Name</th><th>E-Mail</th><th>Gruppen</th></tr></thead><tbody>';
    $.each(r.data,function(i,t){
      var gids=t.gruppe_ids?t.gruppe_ids.split(','):[];
      var gNamen=gids.map(function(gid){var g=S_tri.gruppen.find(function(x){return String(x.id)===gid;});return g?esc(g.name):'?';}).join(', ')||'–';
      h+='<tr>'
        +'<td data-label="Name"><strong>'+esc(t.name)+'</strong></td>'
        +'<td data-label="E-Mail">'+(t.email?'<a href="mailto:'+esc(t.email)+'" style="color:#5b94ff">'+esc(t.email)+'</a>':'–')+'</td>'
        +'<td data-label="Gruppen">'+gNamen+'</td>'
        +'</tr>';
    });
    h+='</tbody></table></div>';
    $('#tri-trainer-ub-liste').html(h);
  });
}

// ── Fitness: Trainer-Übersicht (Fitnesswart) ──────────────────
function loadFitTrainerUb(){
  if($('#fit-trainer-ub-liste').find('table').length)return;
  ajax('lsv07i_fit_get_trainer').done(function(r){
    if(!r.success||!r.data.length){$('#fit-trainer-ub-liste').html('<span class="i-muted">Keine Trainer.</span>');return;}
    var h='<div class="i-twrap"><table class="i-tbl"><thead><tr><th>Name</th><th>E-Mail</th><th>Gruppen</th></tr></thead><tbody>';
    $.each(r.data,function(i,t){
      var gids=t.gruppe_ids?t.gruppe_ids.split(','):[];
      var gNamen=gids.map(function(gid){var g=S_fit.gruppen.find(function(x){return String(x.id)===gid;});return g?esc(g.name):'?';}).join(', ')||'–';
      h+='<tr>'
        +'<td data-label="Name"><strong>'+esc(t.name)+'</strong></td>'
        +'<td data-label="E-Mail">'+(t.email?'<a href="mailto:'+esc(t.email)+'" style="color:#5b94ff">'+esc(t.email)+'</a>':'–')+'</td>'
        +'<td data-label="Gruppen">'+gNamen+'</td>'
        +'</tr>';
    });
    h+='</tbody></table></div>';
    $('#fit-trainer-ub-liste').html(h);
  });
}

// ── Schwimmwart: Trainer-Übersicht ────────────────────────────────
$(document).on('click','[data-panel="i-p-vw-trainer"]',function(){
  if($('#vw-trainer-liste').find('.i-spin,.i-lade-fehler').length)loadVwTrainer();
});
function loadVwTrainer(){
  skel($('#vw-trainer-liste'),'rows',4);
  ajax('lsv07i_admin_get_data').done(function(r){
    if(!r.success){$('#vw-trainer-liste').html('<span class="i-muted">Fehler.</span>');return;}
    var trainer=r.data.trainer||[];
    if(!trainer.length){$('#vw-trainer-liste').html('<span class="i-muted">Keine Trainer.</span>');return;}
    var h='<div class="i-twrap"><table class="i-tbl"><thead><tr><th>Name</th><th>Telefon</th><th>E-Mail</th><th>Mannschaft(en)</th></tr></thead><tbody>';
    $.each(trainer,function(i,t){
      var ids=t.mannschaft_ids?String(t.mannschaft_ids).split(',').map(function(x){return x.trim();}):[],
          mn=ids.map(function(id){var m=null;$.each(S.mann,function(j,mm){if(String(mm.id)===id)m=mm;});return m?esc(m.name):'';}).filter(Boolean).join(', ')||'–';
      var dn=t.display_name||t.name;
      h+='<tr style="cursor:pointer" class="vw-tr-row" data-id="'+t.id+'">'
        +'<td data-label="Name"><strong>'+esc(dn)+'</strong></td>'
        +'<td data-label="Telefon">'+esc(t.telefon||'–')+'</td>'
        +'<td data-label="E-Mail">'+(t.email_privat||t.email?esc(t.email_privat||t.email):'–')+'</td>'
        +'<td data-label="Mannschaften">'+mn+'</td>'
        +'</tr>';
    });
    h+='</tbody></table></div>';
    $('#vw-trainer-liste').html(h);
    // Store for popup
    $('#vw-trainer-liste').data('trainer',trainer);
  });
}

$(document).on('click','.vw-tr-row',function(){
  var id=$(this).data('id');
  var trainer=$('#vw-trainer-liste').data('trainer')||[];
  var t=trainer.find(function(x){return x.id==id;});
  if(!t)return;
  showTrainerDetailPopup(t);
});

function showTrainerDetailPopup(t){
  function jaNein(v){return parseInt(v)?'<span style="color:#22c55e;font-weight:600">✓ Ja</span>':'<span style="color:#7c7f94">✗ Nein</span>';}
  function datFmt(v){return v&&v!=='0000-00-00'?de(v):'<span class="i-muted">–</span>';}
  var ids=t.mannschaft_ids?String(t.mannschaft_ids).split(',').map(function(x){return x.trim();}):[];
  var mn=ids.map(function(id){var m=null;$.each(S.mann,function(j,mm){if(String(mm.id)===id)m=mm;});return m?esc(m.name):'';}).filter(Boolean).join(', ')||'–';
  var h='<div style="padding:14px">'
    +'<h3 style="margin:0 0 14px;font-size:16px;color:#1c1d2e">'+esc(t.display_name||t.name)+'</h3>'
    +'<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px 20px;font-size:13px">'
    +'<div><span class="i-muted">Telefon</span><br>'+esc(t.telefon||'–')+'</div>'
    +'<div><span class="i-muted">Geburtsdatum</span><br>'+datFmt(t.geburtsdatum)+'</div>'
    +'<div><span class="i-muted">E-Mail Privat</span><br>'+(t.email_privat?'<a href="mailto:'+esc(t.email_privat)+'" style="color:#5b94ff">'+esc(t.email_privat)+'</a>':'–')+'</div>'
    +'<div><span class="i-muted">E-Mail Geschäftl.</span><br>'+(t.email_geschaeft?'<a href="mailto:'+esc(t.email_geschaeft)+'" style="color:#5b94ff">'+esc(t.email_geschaeft)+'</a>':'–')+'</div>'
    +'<div><span class="i-muted">Mannschaften</span><br>'+mn+'</div>'
    +'<div>&nbsp;</div>'
    +'</div>'
    +'<div style="margin-top:12px;padding-top:12px;border-top:1px solid #e2ecf5;display:grid;grid-template-columns:1fr 1fr;gap:6px 20px;font-size:13px">'
    +'<div><span class="i-muted">Trainervertrag</span><br>'+jaNein(t.trainervertrag)+'</div>'
    +'<div><span class="i-muted">Trainerlizenz</span><br>'+jaNein(t.trainerlizenz)+(t.lizenznummer?' <span class="i-muted">('+esc(t.lizenznummer)+')</span>':'')+'</div>'
    +'<div><span class="i-muted">Führungszeugnis bis</span><br>'+datFmt(t.fuehrungszeugnis)+'</div>'
    +'<div><span class="i-muted">Lizenz gültig bis</span><br>'+datFmt(t.lizenz_gueltig)+'</div>'
    +'<div><span class="i-muted">Rettungsschwimmer bis</span><br>'+datFmt(t.rettungsschwimmer)+'</div>'
    +'<div><span class="i-muted">Verhaltenskodex</span><br>'+jaNein(t.verhaltenskodex)+'</div>'
    +'<div><span class="i-muted">Datenschutz unterz.</span><br>'+jaNein(t.datenschutz)+'</div>'
    +'</div>'
    +'</div>';
  $('#m-trainer-detail-ttl').text(t.display_name||t.name||'');
  $('#m-trainer-detail-bd').html(h);
  openModal('m-trainer-detail');
}
$(document).on('click','.i-vh',function(e){
  if($(e.target).is('button')||$(e.target).closest('button').length)return;
  var aid=$(this).data('aid');
  $('#vb-'+aid).toggleClass('open');
});
$(document).on('click','.vw-ok',function(e){
  e.stopPropagation();if(!confirm('Genehmigen?'))return;
  var id=$(this).data('id');
  ajax('lsv07i_abr_genehmigen',{abrechnung_id:id}).done(function(r){if(r.success){toast('Genehmigt.');schrittWeiter('Genehmigt');ladeVwAbr($('#vw-filter').val());}else toast(r.data.message,'err');});
});
$(document).on('click','.vw-rg',function(e){
  e.stopPropagation();$('#rg-id').val($(this).data('id'));$('#rg-grund').val('');openModal('m-rg');
});
$('#rg-send').on('click',function(){
  var g=$('#rg-grund').val().trim();if(!g){feldFehler('Bitte Grund angeben.','#rg-grund');return;}
  var $b=$(this).beschaeftigt('Sendet…');
  ajax('lsv07i_abr_zurueckgeben',{abrechnung_id:$('#rg-id').val(),grund:g}).done(function(r){
    if(r.success){closeModal('m-rg');toast('Zurückgegeben.');ladeVwAbr($('#vw-filter').val());}else toast(r.data.message,'err');
  }).always(function(){$b.frei('Zurückgeben');});
});
var S_kwData = [];  // gecachte KW-Daten

/* ── Kassen-App (9.36.0): Export-Datei + Einrichtung ──────────────────
   Die Datei baut der Server (verschlüsselt, unterschrieben); hier wird
   sie nur als Download angeboten. Nichts davon bleibt im Browser liegen. */
function kwAppLaden(){
  $('#kw-app-stand').html('<span class="i-muted">Wird geladen…</span>');
  ajax('lsv07i_kassenapp_info',{},{still:true}).done(function(r){
    if(!r||!r.success){
      $('#kw-app-stand').html('<span class="i-muted">'+esc(r&&r.data&&r.data.message||'Fehler beim Laden.')+'</span>'
        +(r&&r.data&&r.data.liste?' <button id="kw-app-liste-neu" class="i-btn i-btn-g">Liste zurücksetzen</button>':''));
      $('#kw-app-export').prop('disabled',true); return;
    }
    var d=r.data, s='';
    s+='<b>'+d.anzahl+'</b> '+(d.anzahl===1?'Abrechnung':'Abrechnungen')+' offen, zusammen <b>'+eur(d.summe)+'</b>.';
    if(!d.apps.length) s+='<br><span style="color:#c0392b">Noch kein Computer hinterlegt — erst unten einrichten.</span>';
    $('#kw-app-stand').html(s);
    $('#kw-app-export').prop('disabled',!(d.anzahl&&d.apps.length));
    $('#kw-app-pruef').val(d.pruef_code);
    $('#kw-app-pruef-fp').text(d.pruef_fp);
    var l='';
    if(!d.apps.length) l='<span class="i-muted">Noch keiner.</span>';
    $.each(d.apps,function(i,a){
      l+='<div style="display:flex;gap:8px;align-items:center;padding:6px 0;border-bottom:1px solid rgba(127,127,127,.2)">'
        +'<div style="flex:1"><b>'+esc(a.name)+'</b><br><span class="i-muted" style="font-family:monospace;font-size:12px">'+esc(a.fp)+'</span> <span class="i-muted">· seit '+esc(de(String(a.am).slice(0,10)))+'</span></div>'
        +'<button class="i-btn i-btn-g kw-app-del" data-id="'+esc(a.id)+'" data-name="'+esc(a.name)+'">Entfernen</button></div>';
    });
    $('#kw-app-liste').html(l);
  });
}
$(document).on('click','.i-tab[data-panel="i-p-kw-app"]',kwAppLaden);
$(document).on('click','#kw-app-pruef-kopie',function(){
  var v=$('#kw-app-pruef').val(); if(!v) return;
  var fertig=function(){ toast('Prüfschlüssel kopiert.'); };
  if(navigator.clipboard&&window.isSecureContext) navigator.clipboard.writeText(v).then(fertig,function(){ $('#kw-app-pruef').trigger('select'); });
  else { $('#kw-app-pruef').trigger('select'); try{ document.execCommand('copy'); fertig(); }catch(e){} }
});
$(document).on('click','#kw-app-add',function(){
  var name=$.trim($('#kw-app-name').val()), code=$.trim($('#kw-app-code').val());
  if(!name||!code){ toast('Bitte Name und App-Schlüssel eingeben.','err'); return; }
  var $b=$(this).beschaeftigt('Prüfe…');
  ajax('lsv07i_kassenapp_schluessel_add',{name:name,code:code}).done(function(r){
    if(r&&r.success){ $('#kw-app-name,#kw-app-code').val(''); toast(r.data.message); kwAppLaden(); }
    else toast(r&&r.data&&r.data.message||'Fehler.','err');
  }).always(function(){ $b.frei('Hinterlegen'); });
});
$(document).on('click','.kw-app-del',function(){
  var id=$(this).data('id'), name=$(this).data('name');
  if(!confirm('Computer „'+name+'“ entfernen? Neue Exporte kann er dann nicht mehr öffnen.')) return;
  ajax('lsv07i_kassenapp_schluessel_del',{id:id}).done(function(r){
    if(r&&r.success){ toast(r.data.message); kwAppLaden(); } else toast(r&&r.data&&r.data.message||'Fehler.','err');
  });
});
$(document).on('click','#kw-app-liste-neu',function(){
  if(!confirm('Liste der Computer zurücksetzen? Danach müssen alle Computer neu hinterlegt werden.')) return;
  ajax('lsv07i_kassenapp_liste_neu',{}).done(function(r){ if(r&&r.success){ toast(r.data.message); kwAppLaden(); } else toast(r&&r.data&&r.data.message||'Fehler.','err'); });
});
$(document).on('click','#kw-app-export',function(){
  var $b=$(this).beschaeftigt('Erstelle…');
  ajax('lsv07i_kassenapp_export',{}).done(function(r){
    if(!r||!r.success){ toast(r&&r.data&&r.data.message||'Export fehlgeschlagen.','err'); return; }
    var blob=new Blob([r.data.inhalt],{type:'application/octet-stream'});
    var url=URL.createObjectURL(blob), a=document.createElement('a');
    a.href=url; a.download=r.data.dateiname; document.body.appendChild(a); a.click();
    setTimeout(function(){ URL.revokeObjectURL(url); a.remove(); },1000);
    toast(r.data.anzahl+' Abrechnungen ('+String(r.data.summe.toFixed(2)).replace('.',',')+' €) exportiert. Datei jetzt per E-Mail an die Finanzabteilung schicken.');
  }).always(function(){ $b.frei('Export-Datei erstellen'); });
});

$('#kw-laden').on('click', function () {
  var isAdmin=LSV07I.access&&LSV07I.access.is_admin_raw;
  var $btn = $(this).beschaeftigt('Laden…');
  skel($('#kw-liste'),'rows',5);
  ajax('lsv07i_abr_get_alle', {status: 'genehmigt'}).done(function (r) {
    if (!r.success) { toast(r.data && r.data.message ? r.data.message : 'Fehler beim Laden.', 'err'); $('#kw-liste').html('<span class="i-muted">Fehler beim Laden.</span>'); return; }
    S_kwData = r.data || [];
    if (!S_kwData.length) { $('#kw-liste').html('<span class="i-muted">Keine genehmigten Abrechnungen.</span>'); return; }
    var h = '';
    $.each(S_kwData, function (i, a) {
      var tage = a.trainingstage || [], wk = a.wettkampf || [], km = a.kilometer || [];
      var tTbl = '', wkTbl = '', kmTbl = '', sonderTbl = '';
      if (tage.length) {
        tTbl = '<div class="kw-section-lbl">Trainingstage</div><table class="i-tbl"><thead><tr><th>Datum</th><th>Mannschaft</th><th>Stunden</th><th>Betrag</th></tr></thead><tbody>';
        $.each(tage, function (j, t) { tTbl += '<tr><td data-label="Datum">' + de(t.datum) + '</td><td data-label="Mannschaft">' + esc(t.mannschaft_name) + '</td><td data-label="Stunden">' + parseFloat(t.stunden).toFixed(2) + '</td><td data-label="Betrag">' + eur(parseFloat(t.stunden) * (parseFloat(a.stundensatz) || 0)) + '</td></tr>'; });
        tTbl += '<tr style="font-weight:700;background:rgba(255,255,255,0.08)"><td colspan="2">Gesamt Training</td><td data-label="Stunden">' + parseFloat(a.training_stunden || 0).toFixed(2) + ' Std.</td><td data-label="Betrag">' + eur(a.training_betrag) + '</td></tr>';
        if (a.anzahl_mit_vorbereitung > 0) {
          tTbl += '<tr style="background:rgba(91,148,255,0.08)"><td colspan="2">+15 Min &times; ' + a.anzahl_mit_vorbereitung + '</td><td data-label="Stunden">' + parseFloat(a.vorbereitung_stunden || 0).toFixed(2) + ' Std.</td><td data-label="Betrag">' + eur(a.vorbereitung_betrag) + '</td></tr>';
        }
        tTbl += '</tbody></table>';
      }
      if (wk.length) {
        wkTbl = '<div class="kw-section-lbl">Wettkämpfe</div><table class="i-tbl"><thead><tr><th>Datum</th><th>Wettkampf</th><th>Abschnitte</th><th>Betrag</th></tr></thead><tbody>';
        $.each(wk, function (j, w) { wkTbl += '<tr><td data-label="Datum">' + de(w.datum) + '</td><td data-label="Wettkampf">' + esc(w.name || 'Wettkampf') + '</td><td data-label="Abschn.">' + w.abschnitte + '</td><td data-label="Betrag">' + eur(w.betrag) + '</td></tr>'; });
        wkTbl += '<tr style="font-weight:700;background:rgba(255,255,255,0.08)"><td colspan="3">Gesamt Wettkämpfe</td><td data-label="Betrag">' + eur(a.wettkampf_betrag) + '</td></tr></tbody></table>';
      }
      if (km.length) {
        kmTbl = '<div class="kw-section-lbl">Fahrtkosten</div><table class="i-tbl"><thead><tr><th>Datum</th><th>Beschreibung</th><th>km</th><th>Betrag</th></tr></thead><tbody>';
        $.each(km, function (j, k) { kmTbl += '<tr><td data-label="Datum">' + de(k.datum) + '</td><td data-label="Beschreibung">' + esc(k.beschreibung || 'Fahrt') + '</td><td data-label="km">' + parseFloat(k.km).toFixed(1) + '</td><td data-label="Betrag">' + eur(k.betrag) + '</td></tr>'; });
        kmTbl += '<tr style="font-weight:700;background:rgba(255,255,255,0.08)"><td colspan="3">Gesamt Fahrtkosten</td><td data-label="Betrag">' + eur(a.km_betrag) + '</td></tr></tbody></table>';
      }
      var sonder = a.sonder || [];
      if (sonder.length) {
        sonderTbl = '<div class="kw-section-lbl">Sonderabrechnung</div><table class="i-tbl"><thead><tr><th>Datum</th><th>Beschreibung</th><th>Std.</th><th>Betrag</th></tr></thead><tbody>';
        $.each(sonder, function (j, t) { sonderTbl += '<tr><td data-label="Datum">' + de(t.datum) + '</td><td data-label="Beschreibung">' + esc(t.beschreibung || '') + '</td><td data-label="Std.">' + parseFloat(t.stunden).toFixed(2) + '</td><td data-label="Betrag">' + eur(parseFloat(t.stunden) * (parseFloat(a.stundensatz) || 0)) + '</td></tr>'; });
        sonderTbl += '<tr style="font-weight:700;background:rgba(255,255,255,0.08)"><td colspan="3">Gesamt Sonderabrechnung</td><td>' + eur(a.sonder_betrag) + '</td></tr></tbody></table>';
      }
      var vorbZeile = (a.anzahl_mit_vorbereitung > 0)
        ? '<span>+15 Min × ' + a.anzahl_mit_vorbereitung + ': <strong>' + eur(a.vorbereitung_betrag) + '</strong></span>'
        : '';
      var sonderZeile = (a.sonder_betrag > 0)
        ? '<span>Sonderabrechnung: <strong>' + eur(a.sonder_betrag) + '</strong></span>'
        : '';
      var sumBox = '<div class="kw-summe-box">'
        + '<span>Stundensatz: <strong>' + eur(a.stundensatz) + '/Std.</strong></span>'
        + '<span>Training: <strong>' + eur(a.training_betrag) + '</strong></span>'
        + vorbZeile
        + '<span>Wettkämpfe: <strong>' + eur(a.wettkampf_betrag) + '</strong></span>'
        + '<span>Fahrtkosten: <strong>' + eur(a.km_betrag) + '</strong></span>'
        + sonderZeile
        + '<span class="kw-gesamt">Gesamt: ' + eur(a.gesamt) + '</span>'
        + '</div>';
      h += '<div class="i-vi kw-vi" style="margin-bottom:10px">'
        + '<div class="i-vh kw-vh" data-kwid="' + a.id + '">'
          + '<div>'
            + '<div style="font-weight:600;font-size:13px">' + esc(a.trainer_name) + ' – ' + a.quartal + ' ' + a.jahr + (a.bezahlt=='1'?' '+bdg('g','Bezahlt'):'') + bereichLabel(a.bereich) + '</div>'
            + (a.genehmigt_am ? '<div style="font-size:12px;color:#6b6e85">Genehmigt: ' + de(a.genehmigt_am.slice(0, 10)) + (a.bezahlt_am?' | Bezahlt: '+de(a.bezahlt_am.slice(0,10)):'') + '</div>' : '')
          + '</div>'
          + '<div style="display:flex;gap:6px">'
            + (a.bezahlt=='1'
                ? '<button class="i-btn i-btn-sm i-btn-g kw-unbezahlt-btn" data-kwid="' + a.id + '">Bezahlt ↩</button>'
                : '<button class="i-btn i-btn-sm i-btn-ok kw-bezahlt-btn" data-kwid="' + a.id + '">Als bezahlt markieren</button>')
            + '<button class="i-btn i-btn-sm i-btn-g kw-pdf-btn" data-kwid="' + a.id + '">PDF</button>'
            + (isAdmin ? '<button class="i-btn i-btn-sm i-btn-r kw-del-btn" data-kwid="' + a.id + '">Löschen</button>' : '')
          + '</div>'
        + '</div>'
        + '<div class="i-vb" id="kw-body-' + a.id + '">'
          + sumBox + tTbl + wkTbl + kmTbl + sonderTbl
          + (!tage.length && !wk.length && !km.length ? '<span class="i-muted">Keine Einträge.</span>' : '')
        + '</div>'
        + '</div>';
    });
    $('#kw-liste').html(h);
  }).fail(function (xhr) { toast(errMsg(xhr), 'err'); $('#kw-liste').html('<span class="i-muted">Fehler beim Laden.</span>'); })
    .always(function () { $btn.frei('Laden'); });
});

// KW Akkordeon – eigene Klasse, kein Konflikt mit VW
$(document).on('click', '.kw-vh', function (e) {
  if ($(e.target).is('button') || $(e.target).closest('button').length) return;
  var id = $(this).data('kwid');
  $('#kw-body-' + id).toggleClass('open');
});

// PDF aus gecachten Daten – kein extra AJAX nötig
$(document).on('click', '.kw-pdf-btn', function (e) {
  e.stopPropagation();
  var id = $(this).data('kwid');
  var a = null;
  $.each(S_kwData, function (i, x) { if (x.id == id) { a = x; return false; } });
  if (!a) { toast('Daten nicht gefunden. Bitte neu laden.', 'err'); return; }
  kwGeneratePdf(a);
});

/* Rückfrage IM Knopf statt confirm(): Den Browser-Dialog kann man
   abschalten („Keine weiteren Dialoge“, manche App-Ansichten am Handy) —
   dann liefert confirm() stumm „Abbrechen“, und der Knopf tat nichts.
   Erster Tipp: Knopf fragt („Wirklich? Nochmal tippen“), zweiter Tipp
   innerhalb von 4 Sekunden: ausführen. */
function zweiterTipp($b, frage) {
  if ($b.data('sicher')) { clearTimeout($b.data('sicherUhr')); $b.data('sicher', 0).removeClass('i-btn-r').text($b.data('sicherText')); return true; }
  $b.data('sicherText', $b.text()).data('sicher', 1).addClass('i-btn-r').text(frage);
  $b.data('sicherUhr', setTimeout(function () { $b.data('sicher', 0).removeClass('i-btn-r').text($b.data('sicherText')); }, 4000));
  return false;
}

// Bezahlt markieren
$(document).on('click', '.kw-bezahlt-btn', function (e) {
  e.stopPropagation();
  var id = $(this).data('kwid');
  if (!zweiterTipp($(this), 'Bezahlt? Nochmal tippen')) return;
  var $b = $(this).prop('disabled', true);
  ajax('lsv07i_abr_bezahlt', {abrechnung_id: id, bezahlt: 1}).done(function (r) {
    if (r.success) {
      // Aktualisiere den gecachten Eintrag und rendere neu
      $.each(S_kwData, function (i, x) { if (x.id == id) { S_kwData[i] = r.data; return false; } });
      $('#kw-laden').trigger('click');
      toast('Als bezahlt markiert.');
      schrittWeiter('Bezahlt');
    } else { toast(r.data && r.data.message ? r.data.message : 'Fehler.', 'err'); }
  }).fail(function (xhr) { toast(errMsg(xhr), 'err'); }).always(function () { $b.prop('disabled', false); });
});

// Bezahlt zurücksetzen
$(document).on('click', '.kw-unbezahlt-btn', function (e) {
  e.stopPropagation();
  var id = $(this).data('kwid');
  if (!zweiterTipp($(this), 'Zurücknehmen? Nochmal tippen')) return;
  var $b = $(this).prop('disabled', true);
  ajax('lsv07i_abr_bezahlt', {abrechnung_id: id, bezahlt: 0}).done(function (r) {
    if (r.success) {
      $.each(S_kwData, function (i, x) { if (x.id == id) { S_kwData[i] = r.data; return false; } });
      $('#kw-laden').trigger('click');
      toast('Bezahlt-Markierung entfernt.');
    } else { toast(r.data && r.data.message ? r.data.message : 'Fehler.', 'err'); }
  }).fail(function (xhr) { toast(errMsg(xhr), 'err'); }).always(function () { $b.prop('disabled', false); });
});

// Abrechnung löschen
$(document).on('click', '.kw-del-btn', function (e) {
  e.stopPropagation();
  var id = $(this).data('kwid');
  var name = $(this).closest('.kw-vi').find('.kw-vh > div > div:first-child').text();
  if (!confirm('Abrechnung "' + name.trim() + '" wirklich endgültig löschen?\n\nDiese Aktion kann nicht rückgängig gemacht werden!')) return;
  var $b = $(this).prop('disabled', true);
  ajax('lsv07i_abr_delete_abrechnung', {abrechnung_id: id}).done(function (r) {
    if (r.success) {
      S_kwData = S_kwData.filter(function (x) { return x.id != id; });
      $('#kw-laden').trigger('click');
      toast('Abrechnung gelöscht.');
    } else { toast(r.data && r.data.message ? r.data.message : 'Fehler.', 'err'); }
  }).fail(function (xhr) { toast(errMsg(xhr), 'err'); }).always(function () { $b.prop('disabled', false); });
});

/* Gemeinsame Formatierer für jsPDF-Ausgaben. Bewusst getrennt vom UI-eur():
   jsPDF-Standardfonts (Latin-1) stellen das Euro-Zeichen nicht dar, daher
   'EUR' statt '€'. Von kwGeneratePdf UND kwGenerateJahrPdf genutzt.       */
function pdfEur(n) { return parseFloat(n || 0).toFixed(2).replace('.', ',') + ' EUR'; }
function pdfDe(s) { if (!s) return ''; var p = s.split('-'); return p[2] + '.' + p[1] + '.' + p[0]; }
/* Text für jsPDF entschärfen: Umlaute kann Latin-1, aber Euro-Zeichen und
   typografische Striche/Anführungszeichen (die aus Namen und Streckentexten
   durchaus kommen) würden als Kästchen erscheinen. */
function pdfText(s) {
  return String(s === null || s === undefined ? '' : s)
    .replace(/€/g, 'EUR')
    .replace(/[–—]/g, '-')
    .replace(/[„“”]/g, '"')
    .replace(/[‚‘’]/g, "'")
    .replace(/…/g, '...');
}

function kwGeneratePdf(a) {
  if (!window.jspdf || !window.jspdf.jsPDF) { toast('PDF-Bibliothek nicht geladen. Bitte Seite neu laden.', 'err'); return; }
  pdfLogo(function (logo) { kwGeneratePdfMitLogo(a, logo); });
}
function kwGeneratePdfMitLogo(a, logo) {
  var fmtEur = pdfEur, fmtDe = pdfDe;
  var doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' });
  var pageW = doc.internal.pageSize.getWidth();
  var mL = 15, mR = 15, y = 18;
  var colBlue = [30, 58, 95], colGray = [90, 90, 90], colLine = [200, 200, 200], colHead = [232, 238, 249];

  function checkPage(need) {
    if (y + (need || 8) > doc.internal.pageSize.getHeight() - 15) { doc.addPage(); y = 18; }
  }
  // Kopf mit Seitenlogo
  var sub = 'Trainer: ' + a.trainer_name;
  if (a.genehmigt_am) sub += '   |   Genehmigt am: ' + fmtDe(a.genehmigt_am.slice(0, 10));
  y = pdfKopf(doc, logo, 'Abrechnung ' + a.quartal + ' ' + a.jahr, sub, mL);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10);
  if (a.bezahlt == '1' && a.bezahlt_am) {
    doc.setTextColor(21, 128, 61); doc.text('Bezahlt am: ' + fmtDe(a.bezahlt_am.slice(0, 10)), mL, y); y += 5;
  }
  y += 3;
  // Zusammenfassungs-Box: Items dynamisch in 2 Spalten, damit die Box mit
  // wächst, wenn eine +15-Min-Vorbereitungszeile hinzukommt.
  var items = [
    'Stundensatz: ' + fmtEur(a.stundensatz) + '/Std.',
    'Training: ' + fmtEur(a.training_betrag)
  ];
  if (a.anzahl_mit_vorbereitung > 0) {
    items.push('+15 Min x ' + a.anzahl_mit_vorbereitung + ': ' + fmtEur(a.vorbereitung_betrag));
  }
  items.push('Wettkaempfe: ' + fmtEur(a.wettkampf_betrag));
  items.push('Fahrtkosten: ' + fmtEur(a.km_betrag));
  var rows2 = Math.ceil(items.length / 2);
  var boxH = rows2 * 6 + 6;
  doc.setFillColor(238, 243, 252); doc.roundedRect(mL, y, pageW - mL - mR, boxH, 2, 2, 'F');
  doc.setFontSize(9); doc.setTextColor.apply(doc, colGray); doc.setFont('helvetica', 'normal');
  items.forEach(function (txt, i) {
    var col = i % 2, row = Math.floor(i / 2);
    doc.text(txt, mL + 4 + col * 56, y + 6 + row * 6);
  });
  doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor.apply(doc, colBlue);
  doc.text('Gesamt: ' + fmtEur(a.gesamt), pageW - mR - 4, y + boxH / 2 + 1.5, { align: 'right' });
  y += boxH + 6;

  // Tabellen-Helfer
  function table(titel, cols, widths, rows, sumRow) {
    checkPage(20);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor.apply(doc, colBlue);
    doc.text(titel, mL, y); y += 2;
    doc.setDrawColor.apply(doc, colLine); doc.line(mL, y, pageW - mR, y); y += 4;
    // Kopfzeile
    var x = mL;
    doc.setFillColor.apply(doc, colHead); doc.rect(mL, y - 3.5, pageW - mL - mR, 6, 'F');
    doc.setFontSize(8.5); doc.setTextColor(40, 40, 40); doc.setFont('helvetica', 'bold');
    cols.forEach(function (c, i) {
      var alignRight = (i === cols.length - 1);
      doc.text(c, alignRight ? x + widths[i] - 2 : x + 1, y, { align: alignRight ? 'right' : 'left' });
      x += widths[i];
    });
    y += 4;
    // Datenzeilen
    doc.setFont('helvetica', 'normal'); doc.setTextColor(30, 30, 30);
    rows.forEach(function (r) {
      checkPage(6);
      x = mL;
      r.forEach(function (cell, i) {
        var alignRight = (i === r.length - 1);
        doc.text(String(cell), alignRight ? x + widths[i] - 2 : x + 1, y, { align: alignRight ? 'right' : 'left' });
        x += widths[i];
      });
      doc.setDrawColor(235, 235, 235); doc.line(mL, y + 1.5, pageW - mR, y + 1.5);
      y += 5;
    });
    // Summenzeile(n) — sumRow kann eine einzelne Zeile oder ein Array
    // mehrerer Zeilen sein (z.B. Gesamt Training + separate +15-Min-Zeile).
    if (sumRow) {
      var sumRows = Array.isArray(sumRow[0]) ? sumRow : [sumRow];
      sumRows.forEach(function (sr) {
        checkPage(6); x = mL;
        doc.setFillColor(243, 244, 246); doc.rect(mL, y - 3.5, pageW - mL - mR, 6, 'F');
        doc.setFont('helvetica', 'bold'); doc.setTextColor(30, 30, 30);
        sr.forEach(function (cell, i) {
          if (cell === null) return;
          var alignRight = (i === sr.length - 1);
          doc.text(String(cell), alignRight ? x + widths[i] - 2 : x + 1, y, { align: alignRight ? 'right' : 'left' });
          x += widths[i];
        });
        y += 6;
      });
    }
    y += 4;
  }

  var tage = a.trainingstage || [], wk = a.wettkampf || [], km = a.kilometer || [];
  var innerW = pageW - mL - mR;
  if (tage.length) {
    var rows = tage.map(function (t) {
      return [fmtDe(t.datum), t.mannschaft_name || '', parseFloat(t.stunden).toFixed(2), fmtEur(parseFloat(t.stunden) * (parseFloat(a.stundensatz) || 0))];
    });
    var trainSumRows = [['Gesamt Training', '', parseFloat(a.training_stunden || 0).toFixed(2) + ' Std.', fmtEur(a.training_betrag)]];
    if (a.anzahl_mit_vorbereitung > 0) {
      trainSumRows.push(['+15 Min x ' + a.anzahl_mit_vorbereitung, '', parseFloat(a.vorbereitung_stunden || 0).toFixed(2) + ' Std.', fmtEur(a.vorbereitung_betrag)]);
    }
    table('Trainingstage', ['Datum', 'Mannschaft', 'Stunden', 'Betrag'],
      [innerW * 0.22, innerW * 0.46, innerW * 0.14, innerW * 0.18], rows, trainSumRows);
  }
  if (wk.length) {
    var rows2 = wk.map(function (w) { return [fmtDe(w.datum), w.name || 'Wettkampf', String(w.abschnitte), fmtEur(w.betrag)]; });
    table('Wettkaempfe', ['Datum', 'Wettkampf', 'Abschnitte', 'Betrag'],
      [innerW * 0.22, innerW * 0.46, innerW * 0.14, innerW * 0.18], rows2,
      ['Gesamt Wettkaempfe', '', '', fmtEur(a.wettkampf_betrag)]);
  }
  if (km.length) {
    var rows3 = km.map(function (k) { return [fmtDe(k.datum), k.beschreibung || 'Fahrt', parseFloat(k.km).toFixed(1), fmtEur(k.betrag)]; });
    table('Fahrtkosten', ['Datum', 'Beschreibung', 'km', 'Betrag'],
      [innerW * 0.22, innerW * 0.46, innerW * 0.14, innerW * 0.18], rows3,
      ['Gesamt Fahrtkosten', '', '', fmtEur(a.km_betrag)]);
  }

  var fname = 'Abrechnung_' + a.quartal + '_' + a.jahr + '_' + (a.trainer_name || '').replace(/[^a-zA-Z0-9]+/g, '_') + '.pdf';
  doc.save(fname);
}


/* ══ TRAINER ════════════════════════════════════════════════════ */
function initQ(){var q=Math.ceil((new Date().getMonth()+1)/3);$('#tr-quartal').val('Q'+q);$('#tr-sonder-quartal').val('Q'+q);}

var S_config={km_satz:0.30,km_min:0,wk_pauschale:25};

$('#tr-laden').on('click',function(){
  var $b=$(this).beschaeftigt('Laden…');
  ajax('lsv07i_abr_get_or_create',{quartal:$('#tr-quartal').val(),jahr:$('#tr-jahr').val()}).done(function(r){
    if(!r.success){toast(r.data.message,'err');return;}
    S.abr=r.data;
    if(r.data.config)S_config=r.data.config;
    if(r.data.mannschaften)S.mann=r.data.mannschaften;
    S.abrMann=r.data.abr_mannschaften||null;
    renderTrAbr(r.data);
  }).fail(function(xhr){toast(errMsg(xhr),'err');}).always(function(){$b.frei('Laden / Erstellen');});
});

function eur(n){return parseFloat(n||0).toFixed(2).replace('.',',')+'&nbsp;€';}

function renderTrAbr(abr){
  // Aktiven Sub-Tab merken um ihn nach dem Rendern wiederherzustellen
  var activePanel=$('#i-p-tr-training').parent().find('>.i-panel:visible').attr('id')||'i-p-tr-training';
  var ed=abr.abr_status==='entwurf'||abr.abr_status==='zurueck';
  $('#tr-titel').text('Abrechnung '+abr.quartal+' '+abr.jahr);
  var sb='<div class="i-sb s-'+abr.abr_status+'"><strong>Status:</strong>&nbsp;'+sBdg(abr.abr_status);
  if(abr.abr_status==='zurueck'&&abr.rueckgabe_grund)sb+=' &nbsp;–&nbsp; <span style="color:#b91c1c">'+esc(abr.rueckgabe_grund)+'</span>';
  sb+='</div>';

  // Gesamtübersicht
  var satz=parseFloat(abr.stundensatz||0);
  var vorbBetrag=parseFloat(abr.vorbereitung_betrag||0);
  var vorbStunden=parseFloat(abr.vorbereitung_stunden||0);
  var anzMitVorb=parseInt(abr.anzahl_mit_vorbereitung||0,10);

  sb+='<div class="i-abr-summe">'
    +'<div class="i-abr-summe-item"><span class="i-abr-summe-label">Stundensatz</span><span class="i-abr-summe-val">'+eur(satz)+'/Std.</span></div>'
    +'<div class="i-abr-summe-item"><span class="i-abr-summe-label">Training ('+parseFloat(abr.training_stunden||0).toFixed(2).replace('.',',')+' Std.)</span><span class="i-abr-summe-val">'+eur(abr.training_betrag)+'</span></div>';
  // Vorbereitung-Zeile nur wenn mindestens 1 Training markiert ist
  if(anzMitVorb>0){
    sb+='<div class="i-abr-summe-item"><span class="i-abr-summe-label">+15 Min × '+anzMitVorb+' ('+vorbStunden.toFixed(2).replace('.',',')+' Std.)</span><span class="i-abr-summe-val">'+eur(vorbBetrag)+'</span></div>';
  }
  sb+='<div class="i-abr-summe-item"><span class="i-abr-summe-label">Wettkämpfe</span><span class="i-abr-summe-val">'+eur(abr.wettkampf_betrag)+'</span></div>'
    +'<div class="i-abr-summe-item"><span class="i-abr-summe-label">Kilometergeld</span><span class="i-abr-summe-val">'+eur(abr.km_betrag)+'</span></div>'
    +'<div class="i-abr-summe-item"><span class="i-abr-summe-label">Gesamt</span><span class="i-abr-summe-val total">'+eur(abr.gesamt)+'</span></div>'
    +'</div>';

  $('#tr-statusbar').html(sb);
  $('#tr-aktionen').html(ed?'<button class="i-btn i-btn-p" id="tr-einreichen">Einreichen</button>':'');
  $('#tr-add-tag').css('display',ed?'inline-flex':'none');
  $('#tr-add-wk').css('display',ed?'inline-flex':'none');
  $('#tr-add-wk-offen').css('display',ed?'inline-flex':'none');
  $('#tr-add-km').css('display',ed?'inline-flex':'none');
  $('#tr-detail-card').css('display','block');
  window._curAbrId=abr.id;

  // Proaktiver Hinweis auf evtl. fehlende Wettkampftage: Der automatische
  // Vorschlag beim Laden füllt nur EXPLIZIT als "anwesend" markierte Tage
  // (siehe prefill_wettkampf im Backend — bewusst so, damit nicht ungefragt
  // eine Anwesenheit unterstellt wird, die niemand bestätigt hat). Tage, bei
  // denen der Trainer nur der zuständigen Mannschaft zugeordnet ist, OHNE
  // dass jemand seine Anwesenheit eingetragen hat, werden NICHT automatisch
  // übernommen — genau das führte bisher dazu, dass Wettkämpfe "manchmal"
  // fehlten, weil das Nachtragen-Werkzeug (Button unten) leicht übersehen
  // wurde. Hier wird still im Hintergrund geprüft, ob es offene Tage gibt,
  // und falls ja, ein auffälliger Hinweis mit direktem Link dorthin gezeigt.
  $('#tr-wkoffen-hinweis').remove();
  if(ed && abr.id){
    ajax('lsv07i_wk_offene_tage',{abrechnung_id:abr.id}).done(function(r){
      if(r.success && r.data && r.data.length){
        var n=r.data.length;
        var hinweis='<div id="tr-wkoffen-hinweis" class="i-notice i-notice-a" style="margin-top:10px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">'
          +'<span>⚠ '+n+' Wettkampftag'+(n>1?'e':'')+' evtl. noch nicht in dieser Abrechnung erfasst.</span>'
          +'<button class="i-btn i-btn-p i-btn-sm" id="tr-wkoffen-jetzt">Jetzt prüfen</button>'
          +'</div>';
        $('#tr-statusbar').append(hinweis);
      }
    });
  }

  // Trainingstage als Karten — mit Vorbereitungs-Checkbox pro Eintrag
  var tage=abr.trainingstage||[];
  if(!tage.length){
    $('#tr-tage').html('<div class="abr-empty">Noch keine Trainingstage. Wurden Anwesenheiten für dieses Quartal eingetragen, werden sie hier automatisch übernommen.</div>');
  } else {
    var h='';
    $.each(tage.slice().sort(function(a,b){return a.datum.localeCompare(b.datum);}),function(i,t){
      var std=parseFloat(t.stunden).toFixed(2).replace('.',',');
      var origBetrag=parseFloat(t.stunden)*satz;
      var vorbAktiv=parseInt(t.vorbereitung_aktiv||0,10)===1;
      var bonusBetrag=vorbAktiv?(0.25*satz):0;
      var zeilenSumme=origBetrag+bonusBetrag;
      var acts=ed?'<button class="i-btn i-btn-g i-btn-sm tr-edit" data-id="'+t.id+'" title="Bearbeiten">✏️</button> <button class="i-btn i-btn-r i-btn-sm tr-del" data-id="'+t.id+'" title="Löschen">🗑</button>':'';
      var quelle=t.quelle==='anwesenheit'?'<span class="abr-bdg abr-bdg-anw">aus Anwesenheit</span>'
                :t.quelle==='springer'?'<span class="abr-bdg abr-bdg-spr">Springer</span>'
                :'<span class="abr-bdg abr-bdg-man">manuell</span>';
      var begrHint=t.begruendung?' <span class="abr-bdg abr-bdg-info" title="'+esc(t.begruendung)+'">Begr.</span>':'';
      /* Weicht die Zahl von der Trainingszeit des Tages ab, steht es daneben.
         Sonst wäre nach einer Korrektur nicht mehr zu sehen, dass überhaupt
         korrigiert wurde — und der Wart prüft genau das. */
      var planHint='';
      if(t.stunden_plan!==null&&t.stunden_plan!==undefined&&t.stunden_plan!==''){
        var planStd=parseFloat(t.stunden_plan);
        if(Math.abs(planStd-parseFloat(t.stunden))>=0.005){
          planHint=' <span class="abr-bdg abr-bdg-info" title="Die Trainingszeit dieses Tages sieht '
            +planStd.toFixed(2).replace('.',',')+' Stunden vor.">'
            +planStd.toFixed(2).replace('.',',')+' laut Plan</span>';
        }
      }
      // Checkbox-Toggle nur im Bearbeitungs-Modus (eingereicht/genehmigt = Lock)
      var vorbCtrl;
      if(ed){
        vorbCtrl='<label class="abr-vorb-toggle'+(vorbAktiv?' on':'')+'">'
                +'<input type="checkbox" class="tr-vorb" data-id="'+t.id+'"'+(vorbAktiv?' checked':'')+'>'
                +'<span class="abr-vorb-text">+15 Min</span>'
                +'</label>';
      } else {
        vorbCtrl=vorbAktiv?'<span class="abr-vorb-static on">+15 Min</span>':'';
      }
      h+='<div class="abr-card abr-card-training'+(vorbAktiv?' has-bonus':'')+'">'
        +'<div class="abr-card-head">'
        +'<div class="abr-card-date">'+de(t.datum)+'</div>'
        +'<div class="abr-card-title">'+esc(t.mannschaft_name||'Training')+'</div>'
        +'<div class="abr-card-actions">'+acts+'</div>'
        +'</div>'
        +'<div class="abr-card-body">'
        +'<div class="abr-card-tags">'+quelle+begrHint+planHint+'</div>'
        +'<div class="abr-card-time">'
        +'<span class="abr-time-base">'+std+' Std.</span>';
      if(vorbAktiv){
        h+='<span class="abr-time-bonus">+ 0,25 Std. Vorbereitung</span>';
      }
      h+='</div>'
        +'<div class="abr-card-amount">'
        +(satz>0?'<span class="abr-amount-base">'+eur(origBetrag)+'</span>':'')
        +(vorbAktiv&&satz>0?'<span class="abr-amount-bonus">+ '+eur(bonusBetrag)+'</span>':'')
        +(satz>0&&vorbAktiv?'<span class="abr-amount-total">= '+eur(zeilenSumme)+'</span>':'')
        +'</div>'
        +'<div class="abr-card-toggle">'+vorbCtrl+'</div>'
        +'</div>'
        +'</div>';
    });
    $('#tr-tage').html(h);
  }

  // Wettkämpfe als Karten
  var wk=abr.wettkampf||[];
  if(!wk.length){
    $('#tr-wk-liste').html('<div class="abr-empty">Noch keine Wettkämpfe eingetragen.</div>');
  } else {
    var h2='';
    $.each(wk.slice().sort(function(a,b){return a.datum.localeCompare(b.datum);}),function(i,w){
      var acts=ed?'<button class="i-btn i-btn-g i-btn-sm wk-edit" data-id="'+w.id+'" title="Bearbeiten">✏️</button> <button class="i-btn i-btn-r i-btn-sm wk-del" data-id="'+w.id+'" title="Löschen">🗑</button>':'';
      var n=parseInt(w.abschnitte||1,10);
      h2+='<div class="abr-card abr-card-wk">'
        +'<div class="abr-card-head">'
        +'<div class="abr-card-date">'+de(w.datum)+'</div>'
        +'<div class="abr-card-title">'+esc(w.name||'Wettkampf')+'</div>'
        +'<div class="abr-card-actions">'+acts+'</div>'
        +'</div>'
        +'<div class="abr-card-body">'
        +'<div class="abr-card-detail">'+n+' Abschnitt'+(n!==1?'e':'')+' × '+eur(w.pauschale)+'</div>'
        +'<div class="abr-card-amount"><span class="abr-amount-total">'+eur(w.betrag)+'</span></div>'
        +'</div>'
        +'</div>';
    });
    $('#tr-wk-liste').html(h2);
  }

  // Kilometer als Karten
  var km=abr.kilometer||[];
  var km_min=S_config.km_min||0;
  if(km_min>0){$('#tr-km-info').html('Mindestens <strong>'+km_min+' km</strong> erforderlich. Satz: <strong>'+S_config.km_satz+' €/km</strong>.').css('display','block');}
  else{$('#tr-km-info').hide().html('');}
  if(!km.length){
    $('#tr-km-liste').html('<div class="abr-empty">Noch keine Fahrtkosten eingetragen.</div>');
  } else {
    var h3='';
    $.each(km.slice().sort(function(a,b){return a.datum.localeCompare(b.datum);}),function(i,k){
      var acts=ed?'<button class="i-btn i-btn-g i-btn-sm km-edit" data-id="'+k.id+'" title="Bearbeiten">✏️</button> <button class="i-btn i-btn-r i-btn-sm km-del" data-id="'+k.id+'" title="Löschen">🗑</button>':'';
      h3+='<div class="abr-card abr-card-km">'
        +'<div class="abr-card-head">'
        +'<div class="abr-card-date">'+de(k.datum)+'</div>'
        +'<div class="abr-card-title">'+esc(k.beschreibung||'Fahrt')+'</div>'
        +'<div class="abr-card-actions">'+acts+'</div>'
        +'</div>'
        +'<div class="abr-card-body">'
        +'<div class="abr-card-detail">'+parseFloat(k.km).toFixed(1).replace('.',',')+' km × '+parseFloat(k.satz).toFixed(4).replace('.',',')+' €/km</div>'
        +'<div class="abr-card-amount"><span class="abr-amount-total">'+eur(k.betrag)+'</span></div>'
        +'</div>'
        +'</div>';
    });
    $('#tr-km-liste').html(h3);
  }

  // Zusammenfassung
  var anzMitVorb=parseInt(abr.anzahl_mit_vorbereitung||0,10);
  $('#tr-summary').html(
    '<div class="abr-sum">'
    +'<div class="abr-sum-row"><span>Trainings:</span><strong>'+tage.length+' <span class="abr-sum-sub">('+parseFloat(abr.training_stunden||0).toFixed(2).replace('.',',')+' Std.)</span></strong></div>'
    +(anzMitVorb>0
       ?'<div class="abr-sum-row abr-sum-row-bonus"><span>+15 Min × '+anzMitVorb+' Trainings:</span><strong>'+parseFloat(abr.vorbereitung_stunden||0).toFixed(2).replace('.',',')+' Std.</strong></div>'
       :'')
    +'<div class="abr-sum-row"><span>Wettkämpfe:</span><strong>'+wk.length+'</strong></div>'
    +'<div class="abr-sum-row"><span>Fahrtkosten:</span><strong>'+km.length+'</strong></div>'
    +'<div class="abr-sum-row abr-sum-total"><span>Gesamt:</span><strong>'+eur(abr.gesamt)+'</strong></div>'
    +'</div>'
  );
  $('#tr-summary-card').css('display','block');
  // Aktiven Sub-Tab wiederherstellen
  if(activePanel&&activePanel!=='i-p-tr-training'){
    var $panel=$('#'+activePanel);
    if($panel.length){
      $panel.siblings('.i-panel').css('display','none');
      $panel.css('display','block');
      // Entsprechenden Tab-Button aktivieren
      $panel.closest('.i-card-bd').find('.i-tabs .i-tab').each(function(){
        if($(this).data('panel')===activePanel){$(this).addClass('on');}else{$(this).removeClass('on');}
      });
    }
  }
}

$(document).on('click','#tr-einreichen',function(){
  if(!confirm('Abrechnung einreichen? Danach keine Bearbeitung mehr möglich.'))return;
  var $b=$(this).prop('disabled',true);
  ajax('lsv07i_abr_einreichen',{abrechnung_id:S.abr.id}).done(function(r){if(r.success){S.abr=r.data;renderTrAbr(r.data);toast('Abrechnung eingereicht.');schrittWeiter('Eingereicht');}else toast(r.data.message,'err');}).always(function(){$b.prop('disabled',false);});
});

// ── Trainingstage ────────────────────────────────────────────────
// Vorbereitungs-Checkbox pro Training toggeln (Auto-Save)
$(document).on('change','.tr-vorb',function(){
  var $cb=$(this);
  var id=$cb.data('id');
  var on=$cb.is(':checked')?1:0;
  $cb.prop('disabled',true);
  // Optimistisches UI-Update vor Server-Antwort
  $cb.closest('.abr-vorb-toggle').toggleClass('on', on===1);
  ajax('lsv07i_abr_toggle_vorbereitung',{id:id, on:on}).done(function(r){
    if(r.success){
      S.abr=r.data;
      renderTrAbr(r.data);
    } else {
      toast(r.data&&r.data.message||'Fehler.','err');
      $cb.prop('checked',!on).closest('.abr-vorb-toggle').toggleClass('on',!on);
    }
  }).fail(function(){
    toast('Speichern fehlgeschlagen.','err');
    $cb.prop('checked',!on).closest('.abr-vorb-toggle').toggleClass('on',!on);
  }).always(function(){$cb.prop('disabled',false);});
});

$(document).on('click','.tr-del',function(){
  if(!confirm('Eintrag löschen?'))return;
  var $b=$(this).prop('disabled',true);
  ajax('lsv07i_abr_delete_trainingstag',{id:$(this).data('id')}).done(function(r){if(r.success){S.abr=r.data;renderTrAbr(r.data);toast('Gelöscht.');}else toast(r.data.message,'err');}).always(function(){$b.prop('disabled',false);});
});
/* 9.41.1: Mannschaft beim manuellen Training — Schwimmen, Fitness,
   Triathlon, nach Sparte gruppiert. Ein Name, den es nicht mehr gibt
   (Gruppe umbenannt), bleibt beim Bearbeiten erhalten. */
function matMannFuellen(aktuell){
  var $s=$('#mat-mann'),liste=S.abrMann||$.map(S.mann||[],function(m){return {sparte:'Schwimmen',name:m.name};});
  var h='<option value="">Wählen…</option>',grp={},reihe=[],da=false;
  $.each(liste,function(i,m){if(!grp[m.sparte]){grp[m.sparte]=[];reihe.push(m.sparte);}grp[m.sparte].push(m.name);if(m.name===aktuell)da=true;});
  if(aktuell&&!da)h+='<option value="'+esc(aktuell)+'">'+esc(aktuell)+'</option>';
  $.each(reihe,function(i,sp){
    h+='<optgroup label="'+esc(sp)+'">';
    $.each(grp[sp],function(j,n){h+='<option value="'+esc(n)+'">'+esc(n)+'</option>';});
    h+='</optgroup>';
  });
  $s.html(h).val(aktuell||'');
}
$(document).on('click','.tr-edit',function(){
  var tid=$(this).data('id');var t=null;
  $.each(S.abr&&S.abr.trainingstage||[],function(i,tt){if(tt.id==tid)t=tt;});
  if(!t)return;
  $('#mat-id').val(t.id);$('#mat-abr-id').val(S.abr.id);$('#mat-datum').val(t.datum);$('#mat-std').val(t.stunden);$('#mat-begr').val(t.begruendung||'');
  matMannFuellen(t.mannschaft_name||'');
  $('#mat-ttl').text('Training bearbeiten');
  // Begründung ist beim Bearbeiten optional
  $('#mat-begr-lbl').html('Begründung <span style="color:#6b6e85;font-weight:400;font-size:11px">(optional)</span>');
  openModal('m-tag');
});
$('#tr-add-tag').on('click',function(){
  if(!S.abr){toast('Bitte erst Abrechnung laden.','err');return;}
  $('#mat-id').val('');$('#mat-datum').val('');$('#mat-begr').val('');$('#mat-std').val('1.5');$('#mat-abr-id').val(S.abr.id);
  matMannFuellen('');
  $('#mat-ttl').text('Training manuell hinzufügen');
  $('#mat-begr-lbl').html('Begründung * <span style="color:#6b6e85;font-weight:400;font-size:11px">(Pflicht für manuelle Einträge)</span>');
  openModal('m-tag');
});
$('#mat-save').on('click',function(){
  var datum=$('#mat-datum').val(),std=$('#mat-std').val(),begr=$('#mat-begr').val().trim();
  var isNew=!$('#mat-id').val();
  if(!datum||!std||parseFloat(std)<=0){feldFehler('Bitte Datum und Stunden angeben.','#mat-datum','#mat-std');return;}
  if(isNew&&!begr){feldFehler('Bitte eine Begründung für manuell hinzugefügte Trainings angeben.','#mat-begr');return;}
  var $b=$(this).beschaeftigt('Speichern…');
  ajax('lsv07i_abr_save_trainingstag',{abrechnung_id:$('#mat-abr-id').val(),id:$('#mat-id').val(),datum:datum,mannschaft_name:$('#mat-mann').val(),stunden:std,begruendung:begr}).done(function(r){
    if(r.success){S.abr=r.data;renderTrAbr(r.data);closeModal('m-tag');toast('Gespeichert.');}else toast(r.data.message,'err');
  }).always(function(){$b.frei('Speichern');});
});

// ── Wettkämpfe ───────────────────────────────────────────────────
$('#tr-add-wk').on('click',function(){
  if(!S.abr)return;
  $('#mwk-id,#mwk-name').val('');$('#mwk-datum').val('');$('#mwk-abschnitte').val('1');
  $('#mwk-abr-id').val(S.abr.id);updateWkBerechnung();$('#m-wk-ttl').text('Wettkampf hinzufügen');openModal('m-wk');
});
$(document).on('click','.wk-edit',function(){
  var wid=$(this).data('id');var w=null;
  $.each(S.abr&&S.abr.wettkampf||[],function(i,ww){if(ww.id==wid)w=ww;});
  if(!w)return;
  $('#mwk-id').val(w.id);$('#mwk-abr-id').val(S.abr.id);$('#mwk-datum').val(w.datum);$('#mwk-name').val(w.name||'');$('#mwk-abschnitte').val(w.abschnitte);
  updateWkBerechnung();$('#m-wk-ttl').text('Wettkampf bearbeiten');openModal('m-wk');
});
$(document).on('click','.wk-del',function(){
  if(!confirm('Wettkampf löschen?'))return;
  var $b=$(this).prop('disabled',true);
  ajax('lsv07i_abr_delete_wettkampf',{id:$(this).data('id')}).done(function(r){if(r.success){S.abr=r.data;renderTrAbr(r.data);toast('Gelöscht.');}else toast(r.data.message,'err');}).always(function(){$b.prop('disabled',false);});
});
function updateWkBerechnung(){
  var abschnitte=parseInt($('#mwk-abschnitte').val()||1);
  var pauschale=S_config.wk_pauschale||25;
  var betrag=abschnitte*pauschale;
  $('#mwk-berechnung').html(abschnitte+' Abschnitt'+(abschnitte!=1?'e':'')+' × '+eur(pauschale)+' = <strong>'+eur(betrag)+'</strong>').css('display','block');
}
$('#mwk-abschnitte').on('input',updateWkBerechnung);
$('#mwk-save').on('click',function(){
  var datum=$('#mwk-datum').val(),abschn=$('#mwk-abschnitte').val();
  if(!datum||!abschn){feldFehler('Datum und Abschnitte angeben.','#mwk-datum','#mwk-abschnitte');return;}
  var $b=$(this).beschaeftigt('Speichern…');
  ajax('lsv07i_abr_save_wettkampf',{abrechnung_id:$('#mwk-abr-id').val(),id:$('#mwk-id').val(),datum:datum,name:$('#mwk-name').val(),abschnitte:abschn}).done(function(r){
    if(r.success){S.abr=r.data;renderTrAbr(r.data);closeModal('m-wk');toast('Wettkampf gespeichert.');}else toast(r.data.message,'err');
  }).always(function(){$b.frei('Speichern');});
});

// ── Kilometergeld ────────────────────────────────────────────────
$('#tr-add-km').on('click',function(){
  if(!S.abr)return;
  $('#mkm-id,#mkm-beschr').val('');$('#mkm-datum').val('');$('#mkm-km').val('');$('#mkm-tage').val('1');
  $('#mkm-abr-id').val(S.abr.id);$('#mkm-berechnung').hide();$('#m-km-ttl').text('Fahrtkosten hinzufügen');openModal('m-km');
});
$(document).on('click','.km-edit',function(){
  var kid=$(this).data('id');var k=null;
  $.each(S.abr&&S.abr.kilometer||[],function(i,kk){if(kk.id==kid)k=kk;});
  if(!k)return;
  $('#mkm-id').val(k.id);$('#mkm-abr-id').val(S.abr.id);$('#mkm-datum').val(k.datum);$('#mkm-beschr').val(k.beschreibung||'');
  // Gespeichert ist die Gesamtstrecke (einfach × 2 × Tage). Im Feld zeigen wir
  // wieder die einfache Strecke und die Anzahl Tage, da der Nutzer diese eingibt.
  var tage=Math.max(1,parseInt(k.tage)||1);
  $('#mkm-tage').val(tage);
  $('#mkm-km').val(Math.round((parseFloat(k.km)/(2*tage))*100)/100);
  updateKmBerechnung();$('#m-km-ttl').text('Fahrtkosten bearbeiten');openModal('m-km');
});
$(document).on('click','.km-del',function(){
  if(!confirm('Fahrtkosten-Eintrag löschen?'))return;
  var $b=$(this).prop('disabled',true);
  ajax('lsv07i_abr_delete_kilometer',{id:$(this).data('id')}).done(function(r){if(r.success){S.abr=r.data;renderTrAbr(r.data);toast('Gelöscht.');}else toast(r.data.message,'err');}).always(function(){$b.prop('disabled',false);});
});
function updateKmBerechnung(){
  var kmEinfach=parseFloat($('#mkm-km').val()||0);
  var tage=Math.max(1,parseInt($('#mkm-tage').val())||1);
  var satz=S_config.km_satz||0.30;
  var min=S_config.km_min||0;
  if(kmEinfach<=0){$('#mkm-berechnung').hide();return;}
  var fahrten=2*tage;
  var kmGesamt=kmEinfach*fahrten;
  var betrag=kmGesamt*satz;
  var txt=kmEinfach.toFixed(1)+' km × '+fahrten+' Fahrten ('+tage+(tage===1?' Tag':' Tage')+' × Hin/Rück) = '+kmGesamt.toFixed(1)+' km × '+satz+' €/km = <strong>'+eur(betrag)+'</strong>';
  if(min>0&&kmEinfach<min) txt+=' <span style="color:#b91c1c">(Minimum '+min+' km nicht erreicht – wird abgelehnt)</span>';
  $('#mkm-berechnung').html(txt).css('display','block');
}
$('#mkm-km').on('input',updateKmBerechnung);
$('#mkm-tage').on('input',updateKmBerechnung);
$('#mkm-save').on('click',function(){
  var datum=$('#mkm-datum').val(),km=$('#mkm-km').val(),tage=$('#mkm-tage').val();
  if(!datum||!km||parseFloat(km)<=0){feldFehler('Datum und km angeben.','#mkm-datum','#mkm-km');return;}
  if(!tage||parseInt(tage)<1){feldFehler('Bitte mindestens 1 Tag angeben.','#mkm-tage');return;}
  var $b=$(this).beschaeftigt('Speichern…');
  ajax('lsv07i_abr_save_kilometer',{abrechnung_id:$('#mkm-abr-id').val(),id:$('#mkm-id').val(),datum:datum,beschreibung:$('#mkm-beschr').val(),km:km,tage:tage}).done(function(r){
    if(r.success){S.abr=r.data;renderTrAbr(r.data);closeModal('m-km');toast('Fahrtkosten gespeichert.');}else toast(r.data.message,'err');
  }).always(function(){$b.frei('Speichern');});
});

// ── Stammdaten ───────────────────────────────────────────────────
function loadStammdaten(){
  // Admin legt per get_or_create automatisch ein Trainer-Profil an — immer laden
  ajax('lsv07i_abr_get_stammdaten').done(function(r){
    if(!r.success)return;
    var d=r.data.stammdaten||{};
    var cfg=r.data.config||{};
    var satz=parseFloat(d.stundensatz||0);
    $('#sd-satz').val(satz>0?satz:'');
    /* Seit 9.34.2 trägt jede Trainerin und jeder Trainer den eigenen
       Stundensatz selbst ein. Änderungen protokolliert der Server;
       eingereichte Abrechnungen behalten ihren Satz. */
    $('#sd-satz').prop('readonly',false);
    $('#sd-iban').val(d.iban||'');$('#sd-bic').val(d.bic||'');
    $('#sd-empfaenger').val(d.empfaenger_name||'');
    $('#sd-strasse').val(d.strasse||'');$('#sd-plz').val(d.plz||'');$('#sd-ort').val(d.ort||'');
    if(cfg.km_satz)S_config.km_satz=cfg.km_satz;
    if(cfg.km_min!==undefined)S_config.km_min=cfg.km_min;
    if(cfg.wk_pauschale)S_config.wk_pauschale=cfg.wk_pauschale;
    // Stundensatz sofort in laufende Abrechnung einpflegen
    if(S.abr&&satz>0){
      S.abr.stundensatz=satz;
      abrRecalc(S.abr);
      renderTrAbr(S.abr);
    }
  });
}

// Zentrale Berechnung — spiegelt das Backend (load_abrechnung) wider.
// Vorbereitungs-Bonus = 0.25h × Anzahl Trainings MIT vorbereitung_aktiv=1.
function abrRecalc(a){
  if(!a)return;
  var satz=parseFloat(a.stundensatz||0);
  var tage=a.trainingstage||[];
  var anzahlMitVorb=0;
  $.each(tage,function(i,t){
    if(parseInt(t.vorbereitung_aktiv||0,10)===1)anzahlMitVorb++;
  });
  var stunden=parseFloat(a.training_stunden||0);
  a.anzahl_trainings=tage.length;
  a.anzahl_mit_vorbereitung=anzahlMitVorb;
  a.training_betrag=Math.round(stunden*satz*100)/100;
  a.vorbereitung_stunden=Math.round(anzahlMitVorb*0.25*100)/100;
  a.vorbereitung_betrag=Math.round(a.vorbereitung_stunden*satz*100)/100;
  a.gesamt=Math.round(
    (a.training_betrag + a.vorbereitung_betrag
     + parseFloat(a.wettkampf_betrag||0)
     + parseFloat(a.km_betrag||0)) * 100
  )/100;
}

$('#sd-save').on('click',function(){
  var satz=$('#sd-satz').val();
  var satzFrei=!$('#sd-satz').prop('readonly');
  if(satzFrei&&satz!==''&&!(parseFloat(satz)>0&&parseFloat(satz)<=9999.99)){feldFehler('Bitte einen gültigen Stundensatz eingeben.','#sd-satz');return;}
  var $b=$(this).beschaeftigt('Speichern…');
  var daten={
    iban:$('#sd-iban').val(),
    bic:$('#sd-bic').val(),
    empfaenger_name:$('#sd-empfaenger').val(),
    strasse:$('#sd-strasse').val(),
    plz:$('#sd-plz').val(),
    ort:$('#sd-ort').val()
  };
  // Stundensatz nur mitschicken, wenn man ihn ändern darf
  if(satzFrei&&satz!=='')daten.stundensatz=satz;
  ajax('lsv07i_abr_save_stammdaten',daten).done(function(r){
    if(r.success){
      toast('Stammdaten gespeichert.');
      if(S.abr&&satzFrei&&satz!==''){
        S.abr.stundensatz=parseFloat(satz);
        abrRecalc(S.abr);
        renderTrAbr(S.abr);
      }
    }else toast(r.data.message,'err');
  }).always(function(){$b.frei('Stammdaten speichern');});
});

/* ══ SUPPORT-MODUS (9.35.0) ═══════════════════════════════════════
   Für den Support: im Admin-Bereich Zugriff anfragen, nach Zustimmung die
   Ansicht öffnen. In der Ansicht unten eine Leiste „Ansicht von … · nur
   lesen“ mit Restzeit und „Beenden“. Für die betrachtete Person oben eine
   Karte mit offenen Anfragen (Erlauben/Ablehnen) und erlaubten Zugriffen
   (Beenden). Die Sperren liegen auf dem Server — hier ist nur Anzeige. */
var SUP=(window.LSV07I&&LSV07I.support)||{};
function supAjax(action,data,opt){ return ajax(action,$.extend({nonce:SUP.nonce},data||{}),opt); }
function supZeit(d){ if(!d)return''; var t=String(d); return de(t.slice(0,10))+' '+t.slice(11,16); }
var SUP_STATUS={offen:'wartet auf Zustimmung',erlaubt:'erlaubt',laeuft:'läuft',abgelehnt:'abgelehnt',
  zurueckgezogen:'zurückgezogen',verfallen:'verfallen (24 Std.)',beendet:'beendet',abgelaufen:'abgelaufen (30 Min.)',widerrufen:'von der Person beendet'};
var SUP_MARKE={offen:'a',erlaubt:'g',laeuft:'b',abgelehnt:'r',widerrufen:'r'};

// Leiste in der Ansicht einer anderen Person
function supLeiste(){
  if(!SUP.aktiv) return;
  var bis=Date.now()+(parseInt(SUP.rest,10)||0)*1000;
  $('#lsv-support-leiste').html('<span class="lsv-sup-txt"><strong>Support-Ansicht:</strong> '+esc(SUP.ziel_name||'')
    +' · <strong>nur lesen</strong> · endet in <span id="lsv-sup-rest">–</span></span>'
    +'<button type="button" class="i-btn i-btn-sm lsv-sup-ende" id="lsv-sup-beenden">Ansicht beenden</button>').show();
  $('body').addClass('lsv-support-an');
  var t=null;
  function tick(){
    var s=Math.max(0,Math.round((bis-Date.now())/1000));
    $('#lsv-sup-rest').text(Math.floor(s/60)+':'+String(s%60).padStart(2,'0')+' Min');
    if(s<=0){ clearInterval(t); location.reload(); }
  }
  t=setInterval(tick,1000); tick();
}
$(document).on('click','#lsv-sup-beenden',function(){
  $(this).prop('disabled',true);
  supAjax('lsv07i_support_beenden',{},{still:true}).always(function(){ location.reload(); });
});

// Anfragen an mich (betrachtete Person)
function supAnMich(){
  if(SUP.aktiv) return;                          // nie aus der Ansicht heraus
  ajax('lsv07i_support_an_mich',{},{still:true}).done(function(r){
    var $k=$('#lsv-support-anfragen');
    if(!r||!r.success){ $k.hide(); return; }
    var d=r.data||{}, h='';
    $.each(d.offen||[],function(i,a){
      h+='<div class="lsv-sup-karte offen" data-id="'+a.id+'"><div class="lsv-sup-k-txt">'
        +'<strong>Support-Anfrage von '+esc(a.person)+'</strong><br>'
        +'Möchte deine Ansicht im internen Bereich höchstens 30&nbsp;Minuten ansehen – <strong>nur ansehen</strong>, ändern lässt sich dabei nichts.'
        +(a.grund?'<div class="lsv-sup-grund">Grund: „'+esc(a.grund)+'“</div>':'')
        +'<div class="i-muted" style="font-size:11px">Angefragt am '+esc(supZeit(a.angefragt_am))+' · ohne Antwort verfällt sie nach 24 Stunden</div></div>'
        +'<div class="lsv-sup-k-knoepfe"><button type="button" class="i-btn i-btn-p i-btn-sm sup-erlauben" data-id="'+a.id+'">Erlauben</button>'
        +'<button type="button" class="i-btn i-btn-g i-btn-sm sup-ablehnen" data-id="'+a.id+'">Ablehnen</button></div></div>';
    });
    $.each(d.erlaubt||[],function(i,a){
      var laeuft=a.status==='laeuft';
      h+='<div class="lsv-sup-karte erlaubt" data-id="'+a.id+'"><div class="lsv-sup-k-txt">'
        +(laeuft?'<strong>'+esc(a.person)+' sieht gerade deine Ansicht</strong> (nur lesen, bis '+esc(String(a.bis).slice(11,16))+' Uhr).'
                :'<strong>'+esc(a.person)+' darf deine Ansicht öffnen</strong> (nur lesen, höchstens 30&nbsp;Minuten).')
        +'</div><div class="lsv-sup-k-knoepfe"><button type="button" class="i-btn i-btn-r i-btn-sm sup-widerrufen" data-id="'+a.id+'">Zugriff beenden</button></div></div>';
    });
    $k.html(h).toggle(h!=='');
  });
}
function supEntscheid(action,daten,$b){
  $b.prop('disabled',true);
  ajax(action,daten).done(function(r){
    if(r&&r.success){ toast(r.data.message||'Gespeichert.'); supAnMich(); }
    else $b.prop('disabled',false);
  }).fail(function(){ $b.prop('disabled',false); });
}
$(document).on('click','.sup-erlauben',function(){ supEntscheid('lsv07i_support_entscheiden',{id:$(this).data('id'),erlauben:1},$(this)); });
$(document).on('click','.sup-ablehnen',function(){ supEntscheid('lsv07i_support_entscheiden',{id:$(this).data('id'),erlauben:0},$(this)); });
$(document).on('click','.sup-widerrufen',function(){
  if(!confirm('Zugriff jetzt beenden?')) return;
  supEntscheid('lsv07i_support_widerrufen',{id:$(this).data('id')},$(this));
});

// Admin-Reiter „Support-Modus“
function supLaden(){
  supAjax('lsv07i_support_personen',{},{still:true}).done(function(r){
    if(!r||!r.success) return;
    var alt=$('#sup-person').val(), h='<option value="">Person wählen…</option>';
    $.each(r.data.personen||[],function(i,p){ h+='<option value="'+(parseInt(p.id,10)||0)+'">'+esc(p.name)+'</option>'; });
    $('#sup-person').html(h).val(alt||'');
  });
  supListe();
}
function supListe(){
  var $l=$('#sup-liste'); if(!$l.length) return;
  skel($l,'rows',3);
  supAjax('lsv07i_support_meine',{},{still:true}).done(function(r){
    if(!r||!r.success){ $l.html('<span class="i-muted">'+esc((r&&r.data&&r.data.message)||'Fehler.')+'</span>'); return; }
    var liste=r.data.anfragen||[];
    if(!liste.length){ $l.html('<span class="i-muted">Noch keine Anfragen.</span>'); return; }
    var h='<div class="i-twrap"><table class="i-tbl sup-tbl"><thead><tr><th>Person</th><th>Grund</th><th>Status</th><th>Angefragt</th><th></th></tr></thead><tbody>';
    $.each(liste,function(i,a){
      var st=a.status, knoepfe='';
      if(st==='erlaubt') knoepfe+='<button type="button" class="i-btn i-btn-p i-btn-sm sup-oeffnen" data-id="'+a.id+'">Ansicht öffnen</button> ';
      if(st==='offen'||st==='erlaubt') knoepfe+='<button type="button" class="i-btn i-btn-g i-btn-sm sup-zurueck" data-id="'+a.id+'">Zurückziehen</button>';
      var zusatz=st==='laeuft'?' bis '+String(a.bis).slice(11,16):((st==='beendet'||st==='abgelaufen'||st==='widerrufen')&&a.beginn?' ('+String(a.beginn).slice(11,16)+'–'+String(a.ende||a.bis).slice(11,16)+')':'');
      h+='<tr data-id="'+a.id+'"><td data-label="Person"><strong>'+esc(a.person)+'</strong></td>'
        +'<td data-label="Grund">'+esc(a.grund)+'</td>'
        +'<td data-label="Status"><span class="i-bdg i-bdg-'+(SUP_MARKE[st]||'g')+'">'+esc(SUP_STATUS[st]||st)+esc(zusatz)+'</span></td>'
        +'<td data-label="Angefragt">'+esc(supZeit(a.angefragt_am))+'</td>'
        +'<td data-label="">'+knoepfe+'</td></tr>';
    });
    $l.html(h+'</tbody></table></div>');
  });
}
$(document).on('click','#sup-neu-laden',function(){ supListe(); });
$(document).on('click','#sup-anfragen',function(){
  var ziel=parseInt($('#sup-person').val(),10)||0, grund=$.trim($('#sup-grund').val()||'');
  if(!ziel){ feldFehler('Bitte eine Person wählen.','#sup-person'); return; }
  if(grund.length<5){ feldFehler('Bitte einen Grund angeben (mind. 5 Zeichen) – die Person sieht ihn.','#sup-grund'); return; }
  var $b=$(this).prop('disabled',true);
  supAjax('lsv07i_support_anfragen',{ziel_id:ziel,grund:grund}).done(function(r){
    if(r&&r.success){ toast(r.data.message||'Anfrage gestellt.'); $('#sup-grund').val(''); supListe(); }
  }).always(function(){ $b.prop('disabled',false); });
});
$(document).on('click','.sup-zurueck',function(){
  if(!confirm('Anfrage zurückziehen?')) return;
  supAjax('lsv07i_support_zurueckziehen',{id:$(this).data('id')}).done(function(r){ if(r&&r.success){ toast(r.data.message); supListe(); } });
});
$(document).on('click','.sup-oeffnen',function(){
  var $b=$(this).prop('disabled',true);
  supAjax('lsv07i_support_starten',{id:$(this).data('id')}).done(function(r){
    if(r&&r.success){ toast(r.data.message||'Wird geöffnet…'); setTimeout(function(){ location.reload(); },400); }
    else $b.prop('disabled',false);
  }).fail(function(){ $b.prop('disabled',false); });
});
$(function(){ supLeiste(); supAnMich(); });

/* ══ ADMIN ══════════════════════════════════════════════════════ */
function loadAdmin(){
  S.adminDone=true;
  ajax('lsv07i_admin_get_data').done(function(r){
    if(!r.success)return;
    S.trainer=r.data.trainer||[];S.mann=r.data.mannschaften||[];S.slots=r.data.slots||[];S.schwimmer=r.data.schwimmer||[];
    renderAdmTr();renderAdmMn();renderAdmSl();renderAdmSw();
    // Triathlon- und Fitness-Daten für Admin-Tabs laden
    if(!S_tri.done)loadTriathlon();
    if(!S_fit.done)loadFitness();
    fillSel($('#adm-sw-filt'),S.mann,'id','name','Alle Mannschaften');
  });
  ajax('lsv07i_admin_get_wp_users').done(function(r){
    if(!r.success)return;var $s=$('#mt-user');$s.find('option:not(:first-child)').remove();
    $.each(r.data,function(i,u){$s.append('<option value="'+u.id+'">'+esc(u.name+' ('+u.email+')')+'</option>');});
  });
  tresorLaden();
  ajax('lsv07i_admin_get_config').done(function(r){
    if(!r.success)return;var c=r.data;
    $('#cfg-km').val(c.km_satz||'');$('#cfg-km-min').val(c.km_min||'');$('#cfg-wk').val(c.wk_pauschale||'');$('#cfg-mail').val(c.mail_schwimmwart||'');$('#cfg-mahn').val(c.anwesenheit_mahnung_stunden||'');
    $('#cfg-attest-tage').val(c.attest_warnung_tage||'21');
    $('#cfg-mail_deaktiviert').prop('checked',c.mail_deaktiviert==='1');
    /* Der Abrechnungsweg kommt bereits geprüft vom Server; die
       Auswahl zeigt damit immer den Weg, der wirklich gilt. */
    if(c.abrechnung_modus){
      $('#cfg-abr-modus').val(c.abrechnung_modus);
      lsvAbrModusAnwenden(c.abrechnung_modus);
    }
    // Mail-Toggles setzen (default: aktiviert)
    $('.mail-toggle').each(function(){var key=$(this).data('key');$(this).prop('checked',(c[key]||'1')==='1');});
  });
  // Rechte-Verwaltung sofort vorladen, damit beim Tab-Wechsel keine Wartezeit ist
  if(typeof loadRechte==='function')loadRechte();
  loadWkMailEmpfaenger();
  loadMeldExportCfg();
}

/* ══ MELDUNGS-EXPORT: Vereinsdaten, Ansprechperson, „Mail an …“ (Admin) ══ */
var MEXP_FELDER=['verein','kennzahl','lsv','lsv_kennziffer','nation','ap_name','ap_email','ap_telefon','ap_mobil','ap_strasse','ap_plz','ap_ort','empfaenger_user'];
function loadMeldExportCfg(){
  if(!$('#mexp-karte').length) return;
  ajax('lsv07i_meld_export_cfg_get').done(function(r){
    if(!r||!r.success) return;
    var $s=$('#mexp-empfaenger_user').empty().append('<option value="0">— kein Empfänger —</option>');
    $.each(r.data.nutzer||[],function(i,u){ $s.append($('<option>').val(u.id).text(u.name+' ('+u.email+')')); });
    $.each(MEXP_FELDER,function(i,k){ $('#mexp-'+k).val((r.data.cfg||{})[k]||(k==='empfaenger_user'?'0':'')); });
    // 9.42.0: Knöpfe, die der Meldungs-Empfänger sieht
    var an=(r.data.cfg||{}).empf_formate||[], h='';
    $.each(r.data.formate||{},function(k,t){
      h+='<label class="mexp-knopf"><input type="checkbox" class="mexp-format" value="'+esc(k)+'"'+($.inArray(k,an)>=0?' checked':'')+'> '+esc(t)+'</label>';
    });
    $('#mexp-formate').html(h);
  });
}
$(document).on('click','#mexp-speichern',function(){
  var d={}, $b=$(this).beschaeftigt('Speichern…');
  $.each(MEXP_FELDER,function(i,k){ d[k]=$.trim($('#mexp-'+k).val()||''); });
  d.empf_formate=$('.mexp-format:checked').map(function(){ return this.value; }).get().join(',');
  ajax('lsv07i_meld_export_cfg_save',d).done(function(r){
    if(!r||!r.success){ var m=(r&&r.data&&r.data.message)||'Fehler.'; if(r&&r.data&&r.data.feld) feldFehler(m,'#mexp-'+r.data.feld); else toast(m,'err'); return; }
    toast(r.data.message||'Gespeichert.');
  }).fail(function(xhr){ toast(errMsg(xhr),'err'); }).always(function(){ $b.frei('Meldungs-Export speichern'); });
});

/* ══ WETTKÄMPFE: zusätzliche Mail-Empfänger (Admin) ══════════════ */
function loadWkMailEmpfaenger(){
  ajax('lsv07i_wk_mail_empf_liste').done(function(r){
    if(r.success)renderWkMailEmpfaenger(r.data.empfaenger||[]);
  });
}
function renderWkMailEmpfaenger(list){
  if(!list.length){$('#wk-mail-empf-liste').html('<span class="i-muted" style="font-size:12px">Noch keine zusätzlichen Empfänger hinterlegt.</span>');return;}
  var h='<div class="i-twrap"><table class="i-tbl"><thead><tr><th>E-Mail</th><th>Freigabe-Anfrage</th><th>Meldeergebnis</th><th>Protokoll</th><th></th></tr></thead><tbody>';
  $.each(list,function(i,e){
    h+='<tr data-id="'+e.id+'">'
      +'<td data-label="E-Mail">'+esc(e.email)+'</td>'
      +'<td data-label="Freigabe-Anfrage" style="text-align:center"><input type="checkbox" class="wk-mail-empf-toggle" data-id="'+e.id+'" data-feld="freigabe_anfrage"'+(parseInt(e.freigabe_anfrage,10)===1?' checked':'')+'></td>'
      +'<td data-label="Meldeergebnis" style="text-align:center"><input type="checkbox" class="wk-mail-empf-toggle" data-id="'+e.id+'" data-feld="erinnerung_meldeergebnis"'+(parseInt(e.erinnerung_meldeergebnis,10)===1?' checked':'')+'></td>'
      +'<td data-label="Protokoll" style="text-align:center"><input type="checkbox" class="wk-mail-empf-toggle" data-id="'+e.id+'" data-feld="erinnerung_protokoll"'+(parseInt(e.erinnerung_protokoll,10)===1?' checked':'')+'></td>'
      +'<td data-label=""><button type="button" class="i-btn i-btn-r i-btn-sm wk-mail-empf-del" data-id="'+e.id+'">Löschen</button></td>'
      +'</tr>';
  });
  h+='</tbody></table></div>';
  $('#wk-mail-empf-liste').html(h);
}
$(document).on('change','.wk-mail-empf-toggle',function(){
  var $row=$(this).closest('tr');
  var email=$row.find('td').first().text();
  ajax('lsv07i_wk_mail_empf_save',{
    email:email,
    freigabe_anfrage:$row.find('[data-feld="freigabe_anfrage"]').is(':checked')?1:0,
    erinnerung_meldeergebnis:$row.find('[data-feld="erinnerung_meldeergebnis"]').is(':checked')?1:0,
    erinnerung_protokoll:$row.find('[data-feld="erinnerung_protokoll"]').is(':checked')?1:0
  }).done(function(r){
    if(r.success)toast('Gespeichert.');else toast(r.data&&r.data.message||'Fehler.','err');
  }).fail(function(xhr){toast(errMsg(xhr),'err');});
});
$(document).on('click','.wk-mail-empf-del',function(){
  if(!confirm('Diesen Empfänger wirklich löschen?'))return;
  var id=$(this).data('id');
  ajax('lsv07i_wk_mail_empf_delete',{id:id}).done(function(r){
    if(r.success){toast('Gelöscht.');loadWkMailEmpfaenger();}
    else toast(r.data&&r.data.message||'Fehler.','err');
  }).fail(function(xhr){toast(errMsg(xhr),'err');});
});
$('#wk-mail-empf-add').on('click',function(){
  var email=$('#wk-mail-empf-email').val();
  if(!email||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){feldFehler('Bitte eine gültige E-Mail-Adresse angeben.','#wk-mail-empf-email');return;}
  var $b=$(this).prop('disabled',true);
  ajax('lsv07i_wk_mail_empf_save',{
    email:email,
    freigabe_anfrage:$('#wk-mail-empf-freigabe').is(':checked')?1:0,
    erinnerung_meldeergebnis:$('#wk-mail-empf-meld').is(':checked')?1:0,
    erinnerung_protokoll:$('#wk-mail-empf-prot').is(':checked')?1:0
  }).done(function(r){
    if(r.success){
      toast('Gespeichert.');
      $('#wk-mail-empf-email').val('');
      $('#wk-mail-empf-freigabe,#wk-mail-empf-meld,#wk-mail-empf-prot').prop('checked',false);
      loadWkMailEmpfaenger();
    }else toast(r.data&&r.data.message||'Fehler.','err');
  }).fail(function(xhr){toast(errMsg(xhr),'err');}).always(function(){$b.prop('disabled',false);});
});

// Admin Trainer
function renderAdmTr(){
  if(!S.trainer.length){$('#adm-tr-liste').html('<span class="i-muted">Keine Trainer.</span>');return;}
  var h='<div class="i-twrap"><table class="i-tbl"><thead><tr><th>Name</th><th>Telefon</th><th>E-Mail</th><th>Mannschaften</th><th></th></tr></thead><tbody>';
  $.each(S.trainer,function(i,t){
    var ids=t.mannschaft_ids ? String(t.mannschaft_ids).split(',').map(function(x){return x.trim();}) : [];
    var mn=ids.map(function(id){
      var m=null;$.each(S.mann,function(j,mm){if(String(mm.id)===id)m=mm;});
      return m?esc(m.name):'';
    }).filter(Boolean).join(', ')||'–';
    var dn=t.display_name||t.name;
    h+='<tr>'
      +'<td data-label="Name"><strong>'+esc(dn)+'</strong></td>'
      +'<td data-label="Telefon">'+esc(t.telefon||'–')+'</td>'
      +'<td data-label="E-Mail">'+(t.email_privat||t.email?'<a href="mailto:'+esc(t.email_privat||t.email)+'" style="color:#5b94ff">'+esc(t.email_privat||t.email)+'</a>':'–')+'</td>'
      +'<td data-label="Mannschaften">'+mn+'</td>'
      +'<td data-label=""><button class="i-btn i-btn-g i-btn-sm at-ed" data-id="'+t.id+'">Bearb.</button> <button class="i-btn i-btn-r i-btn-sm at-dl" data-id="'+t.id+'">Löschen</button></td>'
      +'</tr>';
  });
  h+='</tbody></table></div>';$('#adm-tr-liste').html(h);
}
function openTrainerModal(t){
  if(t){
    $('#mt-id').val(t.id);
    $('#mt-nachname').val(t.name?t.name.split(' ').slice(-1)[0]:''); // Fallback Altdaten
    // Wenn vorname vorhanden, nutze direkte Felder
    if(t.vorname!==undefined){
      // Neuformat: vorname ist eigenes Feld
      // name-Feld enthält "Vorname Nachname" (compat), aber wir müssen nachname aus display_name holen
      var dn=t.display_name||'';
      var match=dn.match(/^(.+?),\s*(.+?)\s*\(/);
      $('#mt-nachname').val(match?match[1]:t.name);
      $('#mt-vorname').val(t.vorname||'');
    }
    $('#mt-geburt').val(t.geburtsdatum&&t.geburtsdatum!=='0000-00-00'?t.geburtsdatum:'');
    $('#mt-telefon').val(t.telefon||'');
    $('#mt-email-privat').val(t.email_privat||t.email||'');
    $('#mt-email-geschaeft').val(t.email_geschaeft||'');
    $('#mt-fuehrungszeugnis').val(t.fuehrungszeugnis&&t.fuehrungszeugnis!=='0000-00-00'?t.fuehrungszeugnis:'');
    $('#mt-rettungsschwimmer').val(t.rettungsschwimmer&&t.rettungsschwimmer!=='0000-00-00'?t.rettungsschwimmer:'');
    $('#mt-lizenznummer').val(t.lizenznummer||'');
    $('#mt-lizenz-gueltig').val(t.lizenz_gueltig&&t.lizenz_gueltig!=='0000-00-00'?t.lizenz_gueltig:'');
    $('#mt-trainervertrag').prop('checked',!!parseInt(t.trainervertrag));
    $('#mt-trainerlizenz').prop('checked',!!parseInt(t.trainerlizenz));
    $('#mt-verhaltenskodex').prop('checked',!!parseInt(t.verhaltenskodex));
    $('#mt-datenschutz').prop('checked',!!parseInt(t.datenschutz));
    $('#mt-user').val(t.wp_user_id||'0');
    var sel=t.mannschaft_ids?String(t.mannschaft_ids).split(',').map(function(x){return x.trim();}):[];
    buildMannCbx(sel);
    $('#m-trainer-ttl').text('Trainer bearbeiten');
  } else {
    $('#mt-id').val('');
    $('#mt-nachname,#mt-vorname,#mt-geburt,#mt-telefon,#mt-email-privat,#mt-email-geschaeft').val('');
    $('#mt-fuehrungszeugnis,#mt-rettungsschwimmer,#mt-lizenznummer,#mt-lizenz-gueltig').val('');
    $('#mt-trainervertrag,#mt-trainerlizenz,#mt-verhaltenskodex,#mt-datenschutz').prop('checked',false);
    $('#mt-user').val('0');
    buildMannCbx([]);
    $('#m-trainer-ttl').text('Neuen Trainer anlegen');
  }
  openModal('m-trainer');
}

$('#adm-tr-neu').on('click',function(){openTrainerModal(null);});
$(document).on('click','.at-ed',function(){
  var tid=$(this).data('id'),t=null;
  $.each(S.trainer,function(i,tt){if(tt.id==tid)t=tt;});
  if(t)openTrainerModal(t);
});

function buildMannCbx(sel){
  if(!S.mann.length){$('#mt-mann').html('<span class="i-muted">Keine Mannschaften vorhanden.</span>');return;}
  var h='';
  $.each(S.mann,function(i,m){
    var checked=$.inArray(String(m.id),sel)>=0;
    h+='<label class="i-cbl" style="min-width:140px"><input type="checkbox" value="'+m.id+'"'+(checked?' checked':'')+'>'+esc(m.name)+'</label>';
  });
  $('#mt-mann').html(h);
}

/* Trainer speichern. uebernehmen=true beantwortet die Rückfrage des Servers,
   wenn das gewählte WordPress-Konto noch an einem anderen aktiven Profil
   hängt — dann wird es diesem entzogen. */
function trainerSpeichern(uebernehmen){
  var nachname=$('#mt-nachname').val().trim(),vorname=$('#mt-vorname').val().trim(),geburt=$('#mt-geburt').val();
  if(!nachname||!vorname||!geburt){feldFehler('Nachname, Vorname und Geburtsdatum sind Pflicht.','#mt-nachname','#mt-vorname','#mt-geburt');return;}
  var mn=[];
  $('#mt-mann input[type="checkbox"]:checked').each(function(){mn.push($(this).val());});
  var $b=$('#mt-save').beschaeftigt('Speichern…');
  var frei=function(){$b.frei('Speichern');};
  ajax('lsv07i_admin_save_trainer',{
    id:$('#mt-id').val(),
    nachname:nachname, vorname:vorname, geburtsdatum:geburt,
    telefon:$('#mt-telefon').val(),
    email_privat:$('#mt-email-privat').val(),
    email_geschaeft:$('#mt-email-geschaeft').val(),
    fuehrungszeugnis:$('#mt-fuehrungszeugnis').val(),
    rettungsschwimmer:$('#mt-rettungsschwimmer').val(),
    lizenznummer:$('#mt-lizenznummer').val(),
    lizenz_gueltig:$('#mt-lizenz-gueltig').val(),
    trainervertrag:$('#mt-trainervertrag').is(':checked')?1:0,
    trainerlizenz:$('#mt-trainerlizenz').is(':checked')?1:0,
    verhaltenskodex:$('#mt-verhaltenskodex').is(':checked')?1:0,
    datenschutz:$('#mt-datenschutz').is(':checked')?1:0,
    wp_user_id:$('#mt-user').val(),
    konto_uebernehmen:uebernehmen?1:0,
    'mannschaften[]':mn
  }).done(function(r){
    if(r&&r.success){
      S.trainer=r.data.trainer;
      renderAdmTr();
      closeModal('m-trainer');
      toast('Trainer gespeichert.');
      frei();
      return;
    }
    var d=(r&&r.data)||{};
    if(d.code==='konto_belegt'&&!uebernehmen){
      frei();
      if(confirm('Das gewählte WordPress-Konto ist derzeit „'+(d.inhaber||'einem anderen Trainer')
        +'" zugeordnet.\n\nSoll es diesem Trainer zugewiesen werden?\n„'
        +(d.inhaber||'Der andere Trainer')+'" verliert dadurch die Konto-Verknüpfung.')){
        trainerSpeichern(true);
      }
      return;
    }
    toast(d.message||'Speichern fehlgeschlagen.','err');
    frei();
  }).fail(function(xhr){toast(errMsg(xhr),'err');frei();});
}
$('#mt-save').on('click',function(){trainerSpeichern(false);});
$(document).on('click','.at-dl',function(){
  if(!confirm('Trainer deaktivieren?'))return;
  ajax('lsv07i_admin_delete_trainer',{id:$(this).data('id')}).done(function(r){if(r.success){S.trainer=r.data.trainer;renderAdmTr();toast('Deaktiviert.');}else toast(r.data.message,'err');});
});

// Admin Mannschaft
function renderAdmMn(){
  if(!S.mann.length){$('#adm-mn-liste').html('<span class="i-muted">Keine Mannschaften.</span>');return;}
  var h='<div class="i-twrap"><table class="i-tbl"><thead><tr><th>Name</th><th>Reihenfolge</th><th></th></tr></thead><tbody>';
  $.each(S.mann,function(i,m){h+='<tr><td data-label="Name">'+esc(m.name)+'</td><td data-label="Reihenfolge">'+m.sort_order+'</td><td data-label=""><button class="i-btn i-btn-g i-btn-sm am-ed" data-id="'+m.id+'">Bearb.</button> <button class="i-btn i-btn-r i-btn-sm am-dl" data-id="'+m.id+'">Löschen</button></td></tr>';});
  h+='</tbody></table></div>';$('#adm-mn-liste').html(h);
}
$('#adm-mn-neu').on('click',function(){$('#mm-id,#mm-name').val('');$('#mm-sort').val('0');$('#m-mann-ttl').text('Neue Mannschaft');openModal('m-mann');});
$(document).on('click','.am-ed',function(){var m=null;$.each(S.mann,function(i,mm){if(mm.id==$(this).data('id'))m=mm;}.bind(this));if(!m)return;$('#mm-id').val(m.id);$('#mm-name').val(m.name);$('#mm-sort').val(m.sort_order);$('#m-mann-ttl').text('Mannschaft bearbeiten');openModal('m-mann');});
$('#mm-save').on('click',function(){
  var name=$('#mm-name').val().trim();if(!name){feldFehler('Name eingeben.','#mm-name');return;}
  var $b=$(this).beschaeftigt('Speichern…');
  ajax('lsv07i_admin_save_mannschaft',{id:$('#mm-id').val(),name:name,sort_order:$('#mm-sort').val()}).done(function(r){if(r.success){S.mann=r.data.mannschaften;renderAdmMn();closeModal('m-mann');toast('Gespeichert.');}else toast(r.data.message,'err');}).always(function(){$b.frei('Speichern');});
});
$(document).on('click','.am-dl',function(){
  if(!confirm('Mannschaft löschen?'))return;
  ajax('lsv07i_admin_delete_mannschaft',{id:$(this).data('id')}).done(function(r){if(r.success){S.mann=r.data.mannschaften;renderAdmMn();toast('Gelöscht.');}else toast(r.data.message,'err');});
});

// Admin Schwimmer
// ── Attest-Badge ────────────────────────────────────────────────
function attestBdg(status){
  if(status==='abgelaufen') return bdg('r','Abgelaufen');
  if(status==='laeuft_ab')  return bdg('a','Läuft ab');
  if(status==='gueltig')    return bdg('g','Gültig');
  return '';
}

function renderAdmSw(filter){
  filter=filter||'';
  var suche=($('#adm-sw-suche').val()||'').trim().toLowerCase();
  var sw=filter?$.grep(S.schwimmer,function(s){
    // Filter berücksichtigt Mehrfach-Mannschaft
    if(String(s.team_id)===String(filter))return true;
    if(s.alle_gruppen_ids&&$.inArray(String(filter),s.alle_gruppen_ids.map(String))>=0)return true;
    return false;
  }):S.schwimmer;
  // Textsuche zusätzlich anwenden, falls Suchfeld gefüllt
  if(suche){
    sw=$.grep(sw,function(s){
      var fn=(s.first_name||'').toLowerCase();
      var ln=(s.last_name||'').toLowerCase();
      var em=(s.email||'').toLowerCase();
      var ds=(s.dsv_id||'').toLowerCase();
      // Voll-Name in beiden Reihenfolgen, damit "Anna Müller" und "Müller Anna" matcht
      var voll1=fn+' '+ln, voll2=ln+' '+fn, vollKomma=ln+', '+fn;
      return fn.indexOf(suche)>=0 || ln.indexOf(suche)>=0
          || em.indexOf(suche)>=0 || ds.indexOf(suche)>=0
          || voll1.indexOf(suche)>=0 || voll2.indexOf(suche)>=0
          || vollKomma.indexOf(suche)>=0;
    });
  }
  // Trefferzahl anzeigen
  var ges=S.schwimmer.length;
  if(suche||filter){
    $('#adm-sw-count').text(sw.length+' / '+ges);
  }else{
    $('#adm-sw-count').text(ges);
  }
  if(!sw.length){
    $('#adm-sw-liste').html('<span class="i-muted">'+(suche||filter?'Kein Treffer.':'Keine Schwimmer.')+'</span>');
    return;
  }
  var h='<div class="i-twrap"><table class="i-tbl"><thead><tr><th>Name</th><th>Geburt</th><th>Mannschaft(en)</th><th>Attest</th><th>DSV-ID</th><th></th></tr></thead><tbody>';
  $.each(sw,function(i,s){
    var dn=s.display_name||esc(s.last_name+', '+s.first_name);
    var attestInfo=s.attest_expires&&s.attest_expires!=='0000-00-00'?de(s.attest_expires)+' '+attestBdg(s.attest_status):'<span class="i-muted">–</span>';
    var gruppenAnz=s.alle_gruppen_namen&&s.alle_gruppen_namen.length?s.alle_gruppen_namen.map(esc).join('<br>'):esc(s.mannschaft_name||'');
    var ds=parseInt(s.datenschutz)?'<span style="color:#22c55e;font-size:11px">✓ DS</span>':'';
    h+='<tr>'
      +'<td data-label="Name"><strong>'+esc(dn)+'</strong> '+ds+'</td>'
      +'<td data-label="Geburt">'+de(s.birth_date)+'</td>'
      +'<td data-label="Mannschaft" style="font-size:12px">'+gruppenAnz+'</td>'
      +'<td data-label="Attest">'+attestInfo+'</td>'
      +'<td data-label="DSV-ID">'+esc(s.dsv_id||'–')+'</td>'
      +'<td data-label="">'
      +'<button class="i-btn i-btn-g i-btn-sm asw-ed" data-id="'+s.id+'">Bearb.</button> '
      +'<button class="i-btn i-btn-p i-btn-sm asw-mv" data-id="'+s.id+'">Verschieben</button> '
      +'<button class="i-btn i-btn-r i-btn-sm asw-dl" data-id="'+s.id+'">Löschen</button>'
      +'</td></tr>';
  });
  h+='</tbody></table></div>';$('#adm-sw-liste').html(h);
  // Lange Listen einklappen — über 15 Zeilen wird "Mehr anzeigen" angeboten
  tableCollapse($('#adm-sw-liste'),15);
}

$('#adm-sw-filt').on('change',function(){renderAdmSw($(this).val());});

// Live-Suche mit kleiner Verzögerung, damit nicht bei jedem Tastenanschlag
// die ganze Liste neu gerendert wird (smoother bei vielen Schwimmern)
var _admSwSucheT=null;
$('#adm-sw-suche').on('input',function(){
  clearTimeout(_admSwSucheT);
  _admSwSucheT=setTimeout(function(){renderAdmSw($('#adm-sw-filt').val());},150);
});
// Escape leert das Suchfeld
$('#adm-sw-suche').on('keyup',function(e){
  if(e.key==='Escape'){$(this).val('');renderAdmSw($('#adm-sw-filt').val());}
});

// ── Excel-Export: aktuell sichtbare Schwimmer als .xlsx herunterladen ──
$('#adm-sw-export').on('click',function(){
  // Gleiche Filter-/Such-Logik wie in renderAdmSw, damit nur die sichtbaren
  // Schwimmer exportiert werden.
  var filter=($('#adm-sw-filt').val()||'');
  var suche=($('#adm-sw-suche').val()||'').trim().toLowerCase();
  var sw=filter?$.grep(S.schwimmer,function(s){
    if(String(s.team_id)===String(filter))return true;
    if(s.alle_gruppen_ids&&$.inArray(String(filter),s.alle_gruppen_ids.map(String))>=0)return true;
    return false;
  }):S.schwimmer.slice();
  if(suche){
    sw=$.grep(sw,function(s){
      var fn=(s.first_name||'').toLowerCase();
      var ln=(s.last_name||'').toLowerCase();
      var em=(s.email||'').toLowerCase();
      var ds=(s.dsv_id||'').toLowerCase();
      var voll1=fn+' '+ln, voll2=ln+' '+fn, vollKomma=ln+', '+fn;
      return fn.indexOf(suche)>=0 || ln.indexOf(suche)>=0
          || em.indexOf(suche)>=0 || ds.indexOf(suche)>=0
          || voll1.indexOf(suche)>=0 || voll2.indexOf(suche)>=0
          || vollKomma.indexOf(suche)>=0;
    });
  }
  if(!sw.length){toast('Keine Schwimmer zum Exportieren.','err');return;}

  // Alphabetisch nach Nachname, Vorname sortieren
  sw.sort(function(a,b){
    var an=(a.last_name||'')+' '+(a.first_name||'');
    var bn=(b.last_name||'')+' '+(b.first_name||'');
    return an.localeCompare(bn,'de');
  });

  /* Vollständige Liste: Stammdaten, Kontaktdaten und die Kontaktpersonen.
     Alles steht bereits in S.schwimmer (kommt aus LSV07I_DB::get_schwimmer(),
     inklusive kontakte und alle_gruppen_namen) — es braucht dafür keine
     weitere Anfrage. Die Zahl der Kontaktspalten richtet sich danach, wie
     viele Kontaktpersonen tatsächlich vorkommen; mindestens eine. */
  var maxKontakte=1;
  $.each(sw,function(i,s){
    var k=(s.kontakte||[]).length;
    if(k>maxKontakte)maxKontakte=k;
  });
  if(maxKontakte>6)maxKontakte=6;   // darüber wird die Tabelle unlesbar

  var kopf=['Nachname','Vorname','Geburtsdatum','Mannschaft(en)','E-Mail',
            'DSV-ID','Attest bis','Notizen'];
  for(var k=1;k<=maxKontakte;k++){
    kopf.push('Kontakt '+k+' Name','Kontakt '+k+' Telefon','Kontakt '+k+' E-Mail');
  }
  var aoa=[kopf];

  $.each(sw,function(i,s){
    var mann=(s.alle_gruppen_namen&&s.alle_gruppen_namen.length)
      ? s.alle_gruppen_namen.join(', ')
      : (s.mannschaft_name||'');
    var zeile=[
      s.last_name||'', s.first_name||'',
      leerDatum(s.birth_date), mann, s.email||'',
      s.dsv_id||'', leerDatum(s.attest_expires),
      (s.notes||'').replace(/\r?\n/g,' ')
    ];
    var kont=s.kontakte||[];
    for(var j=0;j<maxKontakte;j++){
      var kp=kont[j]||{};
      zeile.push(kp.name||'',kp.telefon||'',kp.email||'');
    }
    aoa.push(zeile);
  });

  // SheetJS asynchron laden, falls noch nicht da
  function doExport(){
    if(typeof XLSX==='undefined'){
      toast('Excel-Bibliothek konnte nicht geladen werden.','err');
      return;
    }
    var ws=XLSX.utils.aoa_to_sheet(aoa);
    var breiten=[{wch:18},{wch:16},{wch:13},{wch:26},{wch:28},
                 {wch:12},{wch:12},{wch:34}];
    for(var b=0;b<maxKontakte;b++)breiten.push({wch:22},{wch:18},{wch:28});
    ws['!cols']=breiten;
    // Kopfzeile fixieren, damit sie beim Blättern stehen bleibt
    ws['!freeze']={xSplit:0,ySplit:1};
    var wb=XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb,ws,'Schwimmer');
    // Dateiname mit Datum
    var d=new Date();
    var datum=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
    var teil='alle';
    if(filter){
      // Mannschaftsname aus Dropdown ablesen
      teil=$('#adm-sw-filt option:selected').text().replace(/[^a-zA-Z0-9äöüÄÖÜß-]/g,'_').slice(0,30);
    }
    XLSX.writeFile(wb,'schwimmer_'+teil+'_'+datum+'.xlsx');
    toast(sw.length+' Schwimmer exportiert.');
  }

  var $b=$(this).beschaeftigt('…');
  ladeXLSX(function(ok){
    if(ok)doExport();
    else toast('Excel-Bibliothek konnte nicht geladen werden. Bitte Internet-Verbindung prüfen.','err');
    $b.frei('Excel-Export');
  });
});


// Mannschafts-Checkboxen für Schwimmer-Modal. mannschaftListe optional —
// Standard ist S.mann (Admin, alle Mannschaften); im Trainer-Kontext wird
// die eigene, bereits serverseitig eingeschränkte Liste übergeben.
function fillSwGruppenCbs(selectedIds,mannschaftListe){
  selectedIds=(selectedIds||[]).map(String);
  mannschaftListe=mannschaftListe||S.mann;
  var h='';
  if(!mannschaftListe||!mannschaftListe.length){h='<span class="i-muted" style="font-size:12px">Keine Mannschaften vorhanden.</span>';}
  else{$.each(mannschaftListe,function(i,m){
    var checked=selectedIds.indexOf(String(m.id))>=0;
    h+='<label style="display:flex;align-items:center;gap:8px;padding:4px 2px;cursor:pointer;font-size:13px">'
      +'<input type="checkbox" class="sw-gruppe-cb" value="'+m.id+'"'+(checked?' checked':'')
      +' style="width:14px;height:14px;accent-color:#5b94ff"> '+esc(m.name)+'</label>';
  });}
  $('#msw-gruppen-cb').html(h);
}

// Merkt sich, ob das Schwimmer-Modal gerade für den Admin-Bereich oder für
// den neuen Trainer-Bereich (eigene Sportler anlegen) geöffnet wurde — steuert
// beim Speichern, welcher Endpunkt aufgerufen wird und welche Mannschaften
// zur Auswahl stehen.
var SW_MODAL_KONTEXT='admin';

function openSwModal(s,kontext){
  SW_MODAL_KONTEXT=kontext||'admin';
  var istTrainer=SW_MODAL_KONTEXT==='trainer';
  if(s){
    $('#msw-id').val(s.id);
    $('#msw-last').val(s.last_name);
    $('#msw-first').val(s.first_name);
    $('#msw-birth').val(s.birth_date&&s.birth_date!=='0000-00-00'?s.birth_date:'');
    $('#msw-attest').val(s.attest_expires&&s.attest_expires!=='0000-00-00'?s.attest_expires:'');
    $('#msw-dsv').val(s.dsv_id||'');
    $('#msw-datenschutz').prop('checked',!!parseInt(s.datenschutz));
    $('#msw-notes').val(s.notes||'');
    var selIds=s.alle_gruppen_ids&&s.alle_gruppen_ids.length?s.alle_gruppen_ids:[s.team_id];
    // Im Trainer-Kontext zeigt die Checkbox-Liste nur die eigenen
    // Mannschaften — evtl. zusätzliche, fremde Zuordnungen des Sportlers
    // bleiben beim Speichern erhalten (siehe class-ajax-trainer-sportler.php),
    // werden hier aber nicht angezeigt (nicht die Sache dieses Trainers).
    fillSwGruppenCbs(selIds,istTrainer?(TR_SW.mannschaften||[]):null);
    $('#m-sw-ttl').text('Schwimmer bearbeiten');
    renderKontakteListe(s.kontakte||[]);
    if(istTrainer){
      // Dateien (Atteste) bleiben dem Admin-Bereich vorbehalten.
      $('#msw-dateien-block').hide();
    }else{
      $('#msw-dateien-block').show();
      $('#msw-datei-form').hide();
      $('#msw-datei-input').val('');
      $('#msw-datei-kommentar').val('');
      loadSwDateien(s.id);
    }
  } else {
    $('#msw-id,#msw-last,#msw-first,#msw-birth,#msw-attest,#msw-dsv,#msw-notes').val('');
    $('#msw-datenschutz').prop('checked',false);
    fillSwGruppenCbs([],SW_MODAL_KONTEXT==='trainer'?(TR_SW.mannschaften||[]):null);
    $('#m-sw-ttl').text('Neuer Schwimmer');
    renderKontakteListe([]);
    // Datei-Sektion verstecken (gibt's erst nach erstem Speichern)
    $('#msw-dateien-block').hide();
  }
  openModal('m-sw');
}

$('#adm-sw-neu').on('click',function(){openSwModal(null,'admin');});
$(document).on('click','.asw-ed',function(){
  var sid=$(this).data('id');var s=null;
  $.each(S.schwimmer,function(i,ss){if(ss.id==sid)s=ss;});
  if(s)openSwModal(s);
});

$(document).on('click','.asw-mv',function(){
  var sid=$(this).data('id');var s=null;
  $.each(S.schwimmer,function(i,ss){if(ss.id==sid)s=ss;});
  if(!s)return;
  // Mannschaftsliste in ein kleines Inline-Dropdown rendern
  var opts='';
  $.each(S.mann,function(i,m){
    opts+='<option value="'+m.id+'"'+(m.id==s.team_id?' selected':'')+'>'+esc(m.name)+'</option>';
  });
  var html='<div style="padding:16px">'
    +'<div style="font-weight:600;margin-bottom:10px">'+esc(s.last_name+', '+s.first_name)+' verschieben nach:</div>'
    +'<select id="mv-ziel" class="i-ctl" style="width:100%;margin-bottom:12px">'+opts+'</select>'
    +'<div style="display:flex;gap:8px;justify-content:flex-end">'
    +'<button class="i-btn i-btn-r" id="mv-abbruch">Abbrechen</button>'
    +'<button class="i-btn i-btn-p" id="mv-ok" data-id="'+s.id+'">Verschieben</button>'
    +'</div></div>';
  // Zeige als kleines Overlay direkt neben dem Schwimmer
  $('#mv-popup').remove();
  $('body').append('<div id="mv-popup" class="i-ov open" style="z-index:9999"><div class="i-modal" style="max-width:380px">'+html+'</div></div>');
});

$(document).on('click','#mv-abbruch',function(){$('#mv-popup').remove();});

$(document).on('click','#mv-ok',function(){
  var sid=$(this).data('id');
  var ziel=$('#mv-ziel').val();
  if(!ziel){feldFehler('Bitte Mannschaft wählen.','#mv-ziel');return;}
  // Schwimmer-Daten aus State holen
  var s=null;$.each(S.schwimmer,function(i,ss){if(ss.id==sid)s=ss;});
  if(!s)return;
  var $b=$(this).beschaeftigt('…');
  // Speichern mit neuer Mannschaft — alle anderen Daten bleiben gleich.
  // gruppe_ids[] (nicht team_id!) ist das Feld, das save_schwimmer()
  // tatsächlich auswertet — ersetzt alle bisherigen Mannschaften durch
  // die eine Zielmannschaft (= "verschieben", nicht "zusätzlich zuordnen").
  ajax('lsv07i_admin_save_schwimmer',{
    id:s.id,
    last_name:s.last_name,
    first_name:s.first_name,
    birth_date:s.birth_date,
    'gruppe_ids[]':[ziel],
    attest_expires:s.attest_expires||'',
    notes:s.notes||'',
    kontakte_json:JSON.stringify(s.kontakte||[])
  }).done(function(r){
    if(r.success){
      S.schwimmer=r.data.schwimmer;
      renderAdmSw($('#adm-sw-filt').val());
      $('#mv-popup').remove();
      var zielName='';
      $.each(S.mann,function(i,m){if(m.id==ziel)zielName=m.name;});
      toast(s.last_name+', '+s.first_name+' → '+zielName);
    }else{
      toast(r.data.message,'err');
    }
  }).always(function(){$b.frei('Verschieben');});
});

// Kontakte-Liste im Modal rendern
function renderKontakteListe(kontakte){
  var h='';
  $.each(kontakte,function(i,k){h+=kontaktZeile(i,k);});
  $('#msw-kontakte-liste').html(h);
  if(!h) $('#msw-kontakte-liste').html('<span class="i-muted">Noch keine Kontaktperson eingetragen.</span>');
}

function kontaktZeile(idx,k){
  k=k||{name:'',telefon:'',email:''};
  return '<div class="i-kontakt-row" style="display:flex;gap:6px;align-items:flex-end;margin-bottom:8px;flex-wrap:wrap">'
    +'<div style="flex:2;min-width:100px"><label class="i-lbl" style="margin-top:0">Name</label><input type="text" class="i-ctl kt-name" value="'+esc(k.name||'')+'" placeholder="Vor- und Nachname"></div>'
    +'<div style="flex:1;min-width:90px"><label class="i-lbl" style="margin-top:0">Telefon</label><input type="tel" class="i-ctl kt-tel" value="'+esc(k.telefon||'')+'" placeholder="0151 …"></div>'
    +'<div style="flex:2;min-width:120px"><label class="i-lbl" style="margin-top:0">E-Mail</label><input type="email" class="i-ctl kt-mail" value="'+esc(k.email||'')+'" placeholder="mail@beispiel.de"></div>'
    +'<button type="button" class="i-btn i-btn-r i-btn-sm kt-del" style="flex-shrink:0;margin-bottom:1px">&#10005;</button>'
    +'</div>';
}

$(document).on('click','#msw-add-kontakt',function(){
  var cur=$('#msw-kontakte-liste .i-kontakt-row').length;
  if(cur>=5){toast('Maximal 5 Kontaktpersonen möglich.','err');return;}
  // Leeren Hinweis entfernen
  $('#msw-kontakte-liste .i-muted').remove();
  $('#msw-kontakte-liste').append(kontaktZeile(cur));
});

$(document).on('click','.kt-del',function(){
  $(this).closest('.i-kontakt-row').remove();
  if(!$('#msw-kontakte-liste .i-kontakt-row').length){
    $('#msw-kontakte-liste').html('<span class="i-muted">Noch keine Kontaktperson eingetragen.</span>');
  }
});

$('#msw-save').on('click',function(){
  var last=$('#msw-last').val().trim(),first=$('#msw-first').val().trim();
  var birth=$('#msw-birth').val();
  var gids=[];$('.sw-gruppe-cb:checked').each(function(){gids.push($(this).val());});
  if(!last||!first||!birth){feldFehler('Nachname, Vorname und Geburtsdatum sind Pflicht.','#msw-last','#msw-first','#msw-birth');return;}
  if(!gids.length){toast('Bitte mindestens eine Mannschaft wählen.','err');return;}

  var kontakte=[];
  $('#msw-kontakte-liste .i-kontakt-row').each(function(){
    kontakte.push({
      name:$(this).find('.kt-name').val().trim(),
      telefon:$(this).find('.kt-tel').val().trim(),
      email:$(this).find('.kt-mail').val().trim(),
    });
  });

  var $b=$(this).beschaeftigt('Speichern\u2026');
  var daten={
    id:$('#msw-id').val(),
    last_name:last, first_name:first, birth_date:birth,
    'gruppe_ids[]':gids,
    attest_expires:$('#msw-attest').val(),
    dsv_id:$('#msw-dsv').val(),
    datenschutz:$('#msw-datenschutz').is(':checked')?1:0,
    notes:$('#msw-notes').val(),
    kontakte_json:JSON.stringify(kontakte),
  };
  if(SW_MODAL_KONTEXT==='trainer'){
    ajax('lsv07i_tr_sportler_save',daten).done(function(r){
      if(r.success){TR_SW.sportler=r.data.sportler;renderTrSportler();closeModal('m-sw');toast('Sportler angelegt.');}
      else toast(r.data.message,'err');
    }).always(function(){$b.frei('Speichern');});
    return;
  }
  ajax('lsv07i_admin_save_schwimmer',daten).done(function(r){
    if(r.success){S.schwimmer=r.data.schwimmer;renderAdmSw($('#adm-sw-filt').val());closeModal('m-sw');toast('Gespeichert.');}
    else toast(r.data.message,'err');
  }).always(function(){$b.frei('Speichern');});
});

$(document).on('click','.asw-dl',function(){
  if(!confirm('Schwimmer deaktivieren?'))return;
  ajax('lsv07i_admin_delete_schwimmer',{id:$(this).data('id')}).done(function(r){
    if(r.success){S.schwimmer=r.data.schwimmer;renderAdmSw($('#adm-sw-filt').val());toast('Deaktiviert.');}
  });
});

/* ══ TRAINER: eigene Sportler anlegen und verschieben ═══════════════
   Nutzt dasselbe Schwimmer-Formular (#m-sw) wie der Admin-Bereich (siehe
   openSwModal/SW_MODAL_KONTEXT oben), aber über eigene Endpunkte, die
   serverseitig auf die Mannschaften des Trainers beschränkt sind. Verschoben
   werden darf nur aus der eigenen Mannschaft heraus — das Ziel darf jede
   beliebige Mannschaft sein. */
var TR_SW={sportler:[],mannschaften:[],alle_mannschaften:[]};

function loadTrSportler(){
  skel($('#tr-sw-liste'),'block');
  ajax('lsv07i_tr_sportler_liste').done(function(r){
    if(!r.success){$('#tr-sw-liste').html('<span class="i-muted">'+esc(r.data&&r.data.message||'Fehler.')+'</span>');return;}
    TR_SW.sportler=r.data.sportler||[];
    TR_SW.mannschaften=r.data.mannschaften||[];
    TR_SW.alle_mannschaften=r.data.alle_mannschaften||[];
    renderTrSportler();
  }).fail(function(xhr){$('#tr-sw-liste').html('<span class="i-muted">'+esc(errMsg(xhr))+'</span>');});
}

function renderTrSportler(){
  if(!TR_SW.mannschaften.length){
    $('#tr-sw-liste').html('<div class="i-hint">Dir ist keine Mannschaft zugeordnet — bitte beim Verein melden.</div>');
    return;
  }
  if(!TR_SW.sportler.length){
    $('#tr-sw-liste').html('<div class="i-hint">Noch keine Sportler in deinen Mannschaften.</div>');
    return;
  }
  var h='<div class="i-twrap"><table class="i-tbl"><thead><tr><th>Name</th><th>Mannschaft</th><th></th></tr></thead><tbody>';
  $.each(TR_SW.sportler,function(i,s){
    h+='<tr><td data-label="Name">'+esc(s.last_name+', '+s.first_name)+'</td>'
      +'<td data-label="Mannschaft">'+esc(s.mannschaft_name||'–')+'</td>'
      +'<td data-label="" style="display:flex;gap:6px;flex-wrap:wrap">'
      +'<button type="button" class="i-btn i-btn-g i-btn-sm trsw-ed" data-id="'+s.id+'">Bearbeiten</button>'
      +'<button type="button" class="i-btn i-btn-g i-btn-sm trsw-mv" data-id="'+s.id+'">Verschieben</button></td></tr>';
  });
  h+='</tbody></table></div>';
  $('#tr-sw-liste').html(h);
}

$('#tr-sw-neu').on('click',function(){
  if(!TR_SW.mannschaften.length){toast('Dir ist keine Mannschaft zugeordnet.','err');return;}
  openSwModal(null,'trainer');
});

$(document).on('click','.trsw-ed',function(){
  var sid=$(this).data('id');var s=null;
  $.each(TR_SW.sportler,function(i,ss){if(ss.id==sid)s=ss;});
  if(s)openSwModal(s,'trainer');
});

$(document).on('click','.trsw-mv',function(){
  var sid=$(this).data('id');var s=null;
  $.each(TR_SW.sportler,function(i,ss){if(ss.id==sid)s=ss;});
  if(!s)return;
  var opts='';
  $.each(TR_SW.alle_mannschaften,function(i,m){
    opts+='<option value="'+m.id+'"'+(m.id==s.team_id?' selected':'')+'>'+esc(m.name)+'</option>';
  });
  var html='<div style="padding:16px">'
    +'<div style="font-weight:600;margin-bottom:10px">'+esc(s.last_name+', '+s.first_name)+' verschieben nach:</div>'
    +'<select id="trmv-ziel" class="i-ctl" style="width:100%;margin-bottom:12px">'+opts+'</select>'
    +'<div style="display:flex;gap:8px;justify-content:flex-end">'
    +'<button class="i-btn i-btn-r" id="trmv-abbruch">Abbrechen</button>'
    +'<button class="i-btn i-btn-p" id="trmv-ok" data-id="'+s.id+'">Verschieben</button>'
    +'</div></div>';
  $('#trmv-popup').remove();
  $('body').append('<div id="trmv-popup" class="i-ov open" style="z-index:9999"><div class="i-modal" style="max-width:380px">'+html+'</div></div>');
});
$(document).on('click','#trmv-abbruch',function(){$('#trmv-popup').remove();});
$(document).on('click','#trmv-ok',function(){
  var sid=$(this).data('id');
  var ziel=$('#trmv-ziel').val();
  if(!ziel){feldFehler('Bitte Mannschaft wählen.','#trmv-ziel');return;}
  // Name vor dem Request merken — nach erfolgreichem Verschieben ist der
  // Sportler ggf. nicht mehr in TR_SW.sportler (fremde Zielmannschaft).
  var s=null;$.each(TR_SW.sportler,function(i,ss){if(ss.id==sid)s=ss;});
  var $b=$(this).beschaeftigt('…');
  ajax('lsv07i_tr_sportler_verschieben',{id:sid,ziel_mannschaft_id:ziel}).done(function(r){
    if(r.success){
      TR_SW.sportler=r.data.sportler;
      renderTrSportler();
      $('#trmv-popup').remove();
      var zielName='';$.each(TR_SW.alle_mannschaften,function(i,m){if(m.id==ziel)zielName=m.name;});
      var name=s?(s.last_name+', '+s.first_name):'Sportler';
      toast(name+' → '+zielName);
    }else{
      toast(r.data.message,'err');
    }
  }).always(function(){$b.frei('Verschieben');});
});

// Admin Slots
function renderAdmSl(){
  if(!S.slots||!S.slots.length){$('#adm-sl-liste').html('<span class="i-muted">Keine Trainingszeiten in der gewählten Saison.</span>');return;}
  // Wenn Filter "alle" gewählt → Saison-Spalte mit anzeigen
  var showSaisonCol=$('#adm-sl-saison-filter').val()==='alle';
  var head='<th>Mannschaft</th><th>Tag</th><th>Von</th><th>Bis</th>'
         +(showSaisonCol?'<th>Saison</th>':'')+'<th></th>';
  var h='<div class="i-twrap"><table class="i-tbl"><thead><tr>'+head+'</tr></thead><tbody>';
  $.each(S.slots,function(i,s){
    var saisonCell='';
    if(showSaisonCol){
      var nm=s.saison_name?esc(s.saison_name):'<em style="color:#8b8ea0">–</em>';
      var ak=parseInt(s.saison_aktiv,10)===1?' <span class="i-bdg i-bdg-g" style="font-size:10px">aktiv</span>':'';
      saisonCell='<td data-label="Saison">'+nm+ak+'</td>';
    }
    h+='<tr><td data-label="Mannschaft">'+esc(s.mannschaft_name)+'</td>'
      +'<td data-label="Tag">'+WD[s.wochentag]
      +(parseInt(s.ohne_anwesenheit,10)===1?' <span class="i-bdg i-bdg-a asl-ohne" style="font-size:10px" title="Fließt nie in die Anwesenheit ein">ohne Anwesenheit</span>':'')+'</td>'
      +'<td data-label="Von">'+String(s.zeit_von||'').slice(0,5)+'</td>'
      +'<td data-label="Bis">'+String(s.zeit_bis||'').slice(0,5)+'</td>'
      +saisonCell
      +'<td data-label=""><button class="i-btn i-btn-g i-btn-sm asl-ed" data-id="'+s.id+'">Bearb.</button> <button class="i-btn i-btn-r i-btn-sm asl-dl" data-id="'+s.id+'">Löschen</button></td>'
      +'</tr>';
  });
  h+='</tbody></table></div>';$('#adm-sl-liste').html(h);
}

// Slots mit aktuellem Filter neu laden
function loadAdmSl(){
  var filter=$('#adm-sl-saison-filter').val()||'aktiv';
  skel($('#adm-sl-liste'),'rows',3);
  ajax('lsv07i_admin_get_slots',{saison:filter}).done(function(r){
    if(r.success){S.slots=r.data.slots||[];renderAdmSl();}
  });
}

// Filter-Wechsel triggert Neu-Laden
$(document).on('change','#adm-sl-saison-filter',loadAdmSl);

$('#adm-sl-neu').on('click',function(){$('#msl-id,#msl-von,#msl-bis').val('');fillSel($('#msl-mann'),S.mann,'id','name','Wählen…');$('#msl-wt').val('1');$('#msl-ohne').prop('checked',false);$('#m-slot-ttl').text('Neue Trainingszeit');openModal('m-slot');});
$(document).on('click','.asl-ed',function(){var s=null;$.each(S.slots,function(i,ss){if(ss.id==$(this).data('id'))s=ss;}.bind(this));if(!s)return;fillSel($('#msl-mann'),S.mann,'id','name','Wählen…');$('#msl-id').val(s.id);$('#msl-mann').val(s.mannschaft_id);$('#msl-wt').val(s.wochentag);$('#msl-von').val(String(s.zeit_von||'').slice(0,5));$('#msl-bis').val(String(s.zeit_bis||'').slice(0,5));$('#msl-ohne').prop('checked',parseInt(s.ohne_anwesenheit,10)===1);$('#m-slot-ttl').text('Trainingszeit bearbeiten');openModal('m-slot');});
$('#msl-save').on('click',function(){
  var mn=$('#msl-mann').val(),von=$('#msl-von').val(),bis=$('#msl-bis').val();
  if(!mn||!von||!bis){feldFehler('Alle Felder ausfüllen.','#msl-mann','#msl-von','#msl-bis');return;}
  var $b=$(this).beschaeftigt('Speichern…');
  ajax('lsv07i_admin_save_slot',{id:$('#msl-id').val(),mannschaft_id:mn,wochentag:$('#msl-wt').val(),zeit_von:von,zeit_bis:bis,ohne_anwesenheit:$('#msl-ohne').is(':checked')?1:0}).done(function(r){if(r.success){closeModal('m-slot');toast('Gespeichert.');loadAdmSl();}else toast(r.data.message,'err');}).always(function(){$b.frei('Speichern');});
});
$(document).on('click','.asl-dl',function(){
  if(!confirm('Trainingszeit löschen?'))return;
  ajax('lsv07i_admin_delete_slot',{id:$(this).data('id')}).done(function(r){if(r.success){toast('Gelöscht.');loadAdmSl();}});
});

/* ══ DATENSICHERHEIT ═══════════════════════════════════════════════
   Abgelegte Dateien (Atteste, Anhänge, Dokumente, Profilbilder) liegen
   verschlüsselt; der Schlüssel liegt in einer Datei über dem Webordner.
   Die Karte zeigt, wo er liegt, wie weit das Verschlüsseln der alten
   Dateien ist, und bietet die Notfallkopie an. */
var TRESOR_UHR=null;
function tresorLaden(){
  ajax('lsv07i_admin_tresor',{},{still:true}).done(function(r){
    if(r&&r.success)tresorZeigen(r.data.tresor);
  });
}
function tresorZeigen(t){
  var $k=$('#tresor-karte');if(!$k.length||!t)return;
  var wo={
    datei:'In einer Datei <strong>über dem Webordner</strong> — nicht in der Datenbank und in keinem WordPress-Backup.',
    konstante:'In der <strong>wp-config.php</strong> (LSV07I_SCHLUESSEL).',
    datei_fehlt:'<strong style="color:#b91c1c">Die Schlüsseldatei fehlt!</strong>',
    datenbank:'In der <strong>Datenbank</strong> (dieser Server lässt keine Datei über dem Webordner zu).'
  }[t.quelle]||esc(t.schluessel_aus||'');
  var h='<div style="font-size:13px;line-height:1.5">'
    +'<div><strong>Verschlüsselung:</strong> '+esc(t.name||'')+(t.aktiv?'':' — <strong style="color:#b91c1c">nicht aktiv</strong>')+'</div>'
    +'<div style="margin-top:6px"><strong>Schlüssel:</strong> '+wo
    +(t.datei?'<div class="i-lbl-hint">'+esc(t.datei)+'</div>':'')+'</div>';
  var u=t.umschluesseln;
  if(u&&u.noetig){
    var kl=u.fehler?'i-notice-r':(u.fertig?'i-notice-g':'i-notice-a');
    h+='<div class="i-notice '+kl+'" style="margin-top:10px"><strong>Alte Dateien:</strong> '+esc(u.text)
      +(u.neu?' ('+u.neu+' verschlüsselt)':'')
      +(u.meldung?'<div>'+esc(u.meldung)+'</div>':'')+'</div>';
    if(u.fehler)h+='<button class="i-btn i-btn-g i-btn-sm" id="tresor-neu" style="margin-top:6px">Erneut versuchen</button>';
    else if(!u.fertig)h+='<button class="i-btn i-btn-g i-btn-sm" id="tresor-weiter" style="margin-top:6px">Jetzt weitermachen</button>';
  }
  if(t.hinweis)h+='<div class="i-notice i-notice-a" style="margin-top:10px">'+esc(t.hinweis)+'</div>';
  // Notfallkopie nur für die WordPress-Administration (Server prüft es ebenso).
  if(t.quelle==='datei'&&t.notfall){
    h+='<div style="margin-top:14px;font-weight:600">Notfallkopie</div>'
      +'<div class="i-lbl-hint">Die Schlüsseldatei ist in keinem WordPress-Backup. Geht sie bei einem Serverumzug verloren, '
      +'öffnen sich die Dateien nur noch mit dieser Kopie. Einmal ausdrucken und verschlossen beim Vorstand hinterlegen.</div>'
      +'<div id="tresor-notfall-form" style="display:none;margin-top:8px">'
      +'<label class="i-lbl" for="tresor-pw">Zur Sicherheit: dein WordPress-Passwort</label>'
      +'<input type="password" id="tresor-pw" class="i-ctl" autocomplete="current-password" data-no-save>'
      +'<button class="i-btn i-btn-p i-btn-sm" id="tresor-notfall-los" style="margin-top:6px">Anzeigen</button></div>'
      +'<div id="tresor-notfall-aus"></div>'
      +'<button class="i-btn i-btn-g i-btn-sm" id="tresor-notfall" style="margin-top:6px">Notfallkopie anzeigen</button>';
  }
  $k.html(h+'</div>');
  clearTimeout(TRESOR_UHR);
  if(u&&u.noetig&&!u.fertig&&!u.fehler)TRESOR_UHR=setTimeout(function(){tresorSchritt(false);},3000);
}
function tresorSchritt(neu){
  if(!$('#tresor-karte').is(':visible'))return;
  ajax('lsv07i_admin_tresor_schritt',neu?{neu:1}:{},{still:true}).done(function(r){
    if(r&&r.success)tresorZeigen(r.data.tresor);
  });
}
$(document).on('click','#tresor-weiter',function(){tresorSchritt(false);});
$(document).on('click','#tresor-neu',function(){tresorSchritt(true);});
$(document).on('click','#tresor-notfall',function(){$(this).hide();$('#tresor-notfall-form').show();$('#tresor-pw').trigger('focus');});
$(document).on('click','#tresor-notfall-los',function(){
  var pw=$('#tresor-pw').val()||'';$('#tresor-pw').val('');
  ajax('lsv07i_admin_tresor_notfall',{passwort:pw}).done(function(r){
    if(!r||!r.success){toast((r&&r.data&&r.data.message)||'Fehler.','err');return;}
    var z="define( 'LSV07I_SCHLUESSEL', '"+r.data.haupt+"' );"
      +(r.data.alt&&r.data.alt.length?"\ndefine( 'LSV07I_SCHLUESSEL_ALT', '"+r.data.alt.join(' ')+"' );":'');
    $('#tresor-notfall-form').hide();
    $('#tresor-notfall-aus').html('<div class="i-lbl-hint" style="margin-top:8px">Ausdrucken oder abschreiben und verschlossen aufbewahren — '
      +'nicht per Mail verschicken, nicht auf dem Rechner speichern. Zum Wiederherstellen diese Zeilen in die wp-config.php eintragen.</div>'
      +'<textarea class="i-ctl" rows="3" readonly data-no-save style="font-family:monospace;font-size:12px">'+esc(z)+'</textarea>'
      +'<button class="i-btn i-btn-g i-btn-sm" id="tresor-notfall-zu" style="margin-top:6px">Ausblenden</button>');
  });
});
$(document).on('click','#tresor-notfall-zu',function(){$('#tresor-notfall-aus').empty();$('#tresor-notfall').show();});

// Admin Config
$('#mail-toggle-save').on('click',function(){
  var $b=$(this).beschaeftigt('Speichern…');
  var data={};
  $('.mail-toggle').each(function(){data[$(this).data('key')]=$(this).is(':checked')?'1':'0';});
  ajax('lsv07i_admin_save_config',data).done(function(r){
    if(r.success)toast('Benachrichtigungen gespeichert.');
    else toast(r.data&&r.data.message?r.data.message:'Fehler.','err');
  }).always(function(){$b.frei('Benachrichtigungen speichern');});
});

$('#cfg-save').on('click',function(){
  var $b=$(this).beschaeftigt('Speichern…');
  var cfgData={km_satz:$('#cfg-km').val(),km_min:$('#cfg-km-min').val(),wk_pauschale:$('#cfg-wk').val(),mail_schwimmwart:$('#cfg-mail').val(),anwesenheit_mahnung_stunden:$('#cfg-mahn').val(),attest_warnung_tage:$('#cfg-attest-tage').val()};
  cfgData.mail_deaktiviert=$('#cfg-mail_deaktiviert').is(':checked')?'1':'0';
  cfgData.abrechnung_modus=$('#cfg-abr-modus').val()||'intern';
  ajax('lsv07i_admin_save_config',cfgData).done(function(r){
    if(!r.success){toast(r.data&&r.data.message?r.data.message:'Fehler.','err');return;}
    toast('Einstellungen gespeichert.');
    /* Sofort umschalten — mit dem Weg, den der SERVER nennt. Hätte die
       Oberfläche ihren eigenen Wert genommen, zeigte sie nach einem
       abgelehnten Wert etwas anderes als die Seite nach dem nächsten
       Laden. */
    if(r.data&&r.data.abrechnung_modus){
      var alt=lsvAbrModus();
      lsvAbrModusAnwenden(r.data.abrechnung_modus);
      $('#cfg-abr-modus').val(lsvAbrModus());
      if(alt!==lsvAbrModus()){
        toast(lsvAbrModus()==='intern'
          ? 'Abgerechnet wird jetzt im internen Bereich — die Bereiche Trainer und Verwaltung stehen wieder in der Navigation.'
          : 'Die Abrechnung läuft jetzt über den Link; die Schaltfläche Abrechnung steht in der Navigation.');
      }
    }
  }).always(function(){$b.frei('Einstellungen speichern');});
});

/* ══ TESTMAIL je Benachrichtigung ═══════════════════════════════
   Verschickt die tatsächliche Mail-Vorlage mit Beispieldaten an eine
   frei eingegebene Adresse — unabhängig vom Haken, damit man auch eine
   gerade deaktivierte Benachrichtigung vorab ansehen kann. */
$(document).on('click','.mailtg-test',function(){
  var email=$('#mailtg-test-email').val();
  if(!email||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){feldFehler('Bitte oben eine gültige Test-E-Mail-Adresse eingeben.','#mailtg-test-email');return;}
  var $b=$(this).beschaeftigt('Sende…');
  var key=$b.data('key');
  ajax('lsv07i_admin_mail_test',{to:email,toggle_key:key}).done(function(r){
    if(r.success)toast('Testmail an '+email+' gesendet.');
    else toast(r.data&&r.data.message||'Versand fehlgeschlagen.','err');
  }).fail(function(xhr){toast(errMsg(xhr),'err');}).always(function(){$b.frei('Testmail');});
});


/* ══ MOBILE NAVIGATION ══════════════════════════════════════════ */
/* Auf Mobile (<900px) wird die Topbar-Nav (#lsv07i-nav-btns) als
   Drawer von links eingeblendet. Der Hamburger-Button öffnet/schließt.
   Klick auf einen Nav-Button schließt den Drawer wieder.            */
(function(){
  var $root=$('#lsv07i-root');
  var $overlay=$('#lsv07i-drawer-overlay');

  function openDrawer(){$root.addClass('drawer-open');}
  function closeDrawer(){$root.removeClass('drawer-open');}

  // Hamburger-Button toggelt
  $('#lsv07i-hamburger').on('click',function(e){
    e.preventDefault();e.stopPropagation();
    $root.hasClass('drawer-open')?closeDrawer():openDrawer();
  });

  // Overlay-Klick schließt
  $overlay.on('click',closeDrawer);

  // Klick auf Sidebar-Button schließt den Drawer (auf Mobile)
  $(document).on('click','.i-nb',function(){
    if($(window).width()<900)closeDrawer();
  });

  // Bei Resize auf Desktop schließen
  $(window).on('resize',function(){
    if($(window).width()>=900)closeDrawer();
  });
})();

/* ══ SKELETON-LOADING ═══════════════════════════════════════════
   Verwendung: skel($('#irgendwas'),'rows',5)  → 5 Zeilen-Skeletons
                skel($('#card-bd'),'block')     → blockiges Skeleton
                skel($('#x'),'lines',3)         → 3 Text-Zeilen-Skeletons
   Ersatz für die klassische "Wird geladen…"-Meldung.                          */
function skel(target,kind,count){
  var $t=$(target);if(!$t.length)return;
  count=count||3;
  var html='';
  if(kind==='rows'){
    for(var i=0;i<count;i++){
      html+='<div class="i-skel-row">'
          +'<span class="i-skel i-skel-circle"></span>'
          +'<div style="flex:1">'
          +'<span class="i-skel i-skel-line" style="width:'+(50+Math.random()*30)+'%"></span>'
          +'<span class="i-skel i-skel-line-sm" style="width:'+(30+Math.random()*30)+'%;margin-bottom:0"></span>'
          +'</div></div>';
    }
  }else if(kind==='block'){
    html='<div class="i-skel i-skel-block"></div>';
  }else{
    // 'lines' (default)
    for(var j=0;j<count;j++){
      var w=j===count-1?(40+Math.random()*30):(70+Math.random()*25);
      html+='<span class="i-skel i-skel-line" style="width:'+w+'%"></span>';
    }
  }
  $t.html(html);
}

/* ══ READ-MORE-TOGGLE ════════════════════════════════════════════
   Erkennt automatisch alle Elemente mit Klasse .i-readmore-auto und
   blendet einen "Mehr lesen / Weniger anzeigen"-Button ein, falls der
   Inhalt länger als ~5 Zeilen ist. Verwendung im Markup:
   <div class="i-readmore-auto">…langer Text…</div>                              */
$(function(){
  $('.i-readmore-auto').each(function(){
    var $el=$(this);
    // Nur auf Inhalte anwenden, die wirklich überlang sind
    if($el[0].scrollHeight<=$el[0].clientHeight+10)return;
    $el.addClass('i-readmore');
    var $btn=$('<button class="i-readmore-toggle" type="button">Mehr lesen</button>');
    $btn.on('click',function(){
      var open=$el.hasClass('expanded');
      $el.toggleClass('expanded');
      $(this).text(open?'Mehr lesen':'Weniger anzeigen');
    });
    $el.after($btn);
  });
});

/* ══ ACCORDION ═══════════════════════════════════════════════════
   Generischer Click-Handler für alle .i-acc-hd-Buttons.
   Standard: zugeklappt. Klick öffnet/schließt nur diesen Eintrag.   */
$(document).on('click','.i-acc-hd',function(){
  $(this).closest('.i-acc').toggleClass('open');
});

/* ══ TABELLEN-COLLAPSE ═══════════════════════════════════════════
   Versteckt Tabellenzeilen über einer bestimmten Anzahl und fügt
   einen "Mehr anzeigen"-Button ein.

   Verwendung im JS nach dem Render einer Tabelle:
     tableCollapse($('#meine-liste'),10);   // ab Zeile 11 versteckt

   Wird nichts gemacht, wenn weniger Zeilen als das Limit da sind.        */
function tableCollapse(target,limit){
  var $t=$(target);
  if(!$t.length)return;
  var $table=$t.find('table.i-tbl').first();
  if(!$table.length){$table=$t.is('table.i-tbl')?$t:null;}
  if(!$table||!$table.length)return;
  limit=limit||10;
  var $rows=$table.find('tbody tr').not('.i-tbl-more-row');
  var total=$rows.length;
  if(total<=limit)return;
  // Bisherige Mehr-Buttons in dieser Tabelle entfernen
  $table.find('tr.i-tbl-more-row').remove();
  $rows.removeClass('i-tbl-hidden');
  // Spaltenanzahl bestimmen
  var cols=$table.find('thead th').length;
  if(!cols)cols=$rows.first().find('td').length||1;
  // Zeilen ab Index limit verstecken
  $rows.slice(limit).addClass('i-tbl-hidden');
  // Mehr-Button-Zeile einfügen
  var hidden=total-limit;
  var $more=$('<tr class="i-tbl-more-row"><td colspan="'+cols+'">'
    +'<button class="i-tbl-more-btn" type="button">'
    +'Mehr anzeigen ('+hidden+' weitere)</button></td></tr>');
  $more.insertAfter($rows.eq(limit-1));
  $more.find('.i-tbl-more-btn').on('click',function(){
    var hide=!$rows.eq(limit).hasClass('i-tbl-hidden');
    if(hide){
      $rows.slice(limit).addClass('i-tbl-hidden');
      $(this).text('Mehr anzeigen ('+hidden+' weitere)');
    }else{
      $rows.slice(limit).removeClass('i-tbl-hidden');
      $(this).text('Weniger anzeigen');
    }
  });
}

/* ══ INIT ═══════════════════════════════════════════════════════ */

/* ══ BESTZEITEN ═════════════════════════════════════════════════ */
function loadBzMannschaften(){
  // Der Import läuft mannschaftsübergreifend — nur noch der Filter-Selector
  // in der Anzeige wird befüllt.
  fillSel($('#bz-mann-filter'),S.mann,'id','name','Alle Mannschaften');
  fillSel($('#bz-exp-mann'),S.mann,'id','name','– wählen –');
}

// ─── Bestzeiten-Export ─────────────────────────────────────────────────
// Scope-Umschaltung: passende Auswahlfelder ein-/ausblenden
$('#bz-exp-scope').on('change',function(){
  var scope=$(this).val();
  $('#bz-exp-mann-wrap').toggle(scope==='mannschaft');
  $('#bz-exp-sw-wrap').toggle(scope==='schwimmer');
  // Schwimmerliste erst bei Bedarf laden
  if(scope==='schwimmer' && $('#bz-exp-sw option').length<=1){
    $('#bz-exp-sw').html('<option value="">Lädt…</option>');
    ajax('lsv07i_bz_swimmers').done(function(r){
      if(r.success && r.data.length){
        fillSel($('#bz-exp-sw'),r.data,'id','name','– wählen –');
      } else {
        $('#bz-exp-sw').html('<option value="">Keine Schwimmer mit Bestzeiten</option>');
      }
    }).fail(function(){$('#bz-exp-sw').html('<option value="">Fehler beim Laden</option>');});
  }
});

$('#bz-exp-start').on('click',function(){
  var scope=$('#bz-exp-scope').val();
  var format=$('#bz-exp-format').val();
  var params={format:format,scope:scope};
  if(scope==='mannschaft'){
    var mid=$('#bz-exp-mann').val();
    if(!mid){feldFehler('Bitte eine Mannschaft wählen.','#bz-exp-mann');return;}
    params.mannschaft_id=mid;
  } else if(scope==='schwimmer'){
    var sid=$('#bz-exp-sw').val();
    if(!sid){feldFehler('Bitte einen Schwimmer wählen.','#bz-exp-sw');return;}
    params.swimmer_id=sid;
  }
  // Fenster SYNCHRON im Klick-Kontext öffnen, damit der Browser es nicht als
  // Popup blockiert. Inhalt wird nach dem AJAX-Callback hineingeschrieben.
  var pdfWin=null;
  if(format==='pdf'){
    pdfWin=window.open('','_blank');
    if(pdfWin){pdfWin.document.write('<!DOCTYPE html><html><head><meta charset="utf-8"><title>Bestzeiten werden geladen…</title></head><body style="font-family:Arial;padding:40px;color:#444">Bestzeiten werden geladen…</body></html>');}
  }
  var $b=$(this).beschaeftigt('Exportiert…');
  $('#bz-exp-status').html('');
  ajax('lsv07i_bz_export',params).done(function(r){
    if(!r.success){
      if(pdfWin)pdfWin.close();
      $('#bz-exp-status').html('<div class="i-notice i-notice-r">'+esc((r.data&&r.data.message)||'Export fehlgeschlagen.')+'</div>');
      return;
    }
    if(format==='csv'){
      // CSV als Datei-Download
      var blob=new Blob([r.data.csv],{type:'text/csv;charset=utf-8;'});
      var url=URL.createObjectURL(blob);
      var a=document.createElement('a');
      a.href=url;a.download=r.data.dateiname||'bestzeiten.csv';
      document.body.appendChild(a);a.click();document.body.removeChild(a);URL.revokeObjectURL(url);
      $('#bz-exp-status').html('<div class="i-notice i-notice-g">'+r.data.anzahl+' Schwimmer als CSV exportiert.</div>');
    } else {
      // PDF: HTML ins bereits geöffnete Fenster schreiben
      if(pdfWin){
        pdfWin.document.open();pdfWin.document.write(r.data.html);pdfWin.document.close();
        $('#bz-exp-status').html('<div class="i-notice i-notice-g">PDF-Ansicht geöffnet. Im Druckdialog "Als PDF speichern" wählen.</div>');
      } else {
        // Fallback: Popup war blockiert → HTML als Datei herunterladen
        var hblob=new Blob([r.data.html],{type:'text/html;charset=utf-8;'});
        var hurl=URL.createObjectURL(hblob);
        var ha=document.createElement('a');
        ha.href=hurl;ha.download=(r.data.titel?r.data.titel.replace(/[^a-zA-Z0-9]+/g,'_'):'bestzeiten')+'.html';
        document.body.appendChild(ha);ha.click();document.body.removeChild(ha);URL.revokeObjectURL(hurl);
        $('#bz-exp-status').html('<div class="i-notice i-notice-b">Die Bestzeiten wurden als HTML-Datei heruntergeladen. Datei öffnen und über den Browser drucken / als PDF speichern.</div>');
      }
    }
  }).fail(function(xhr){
    if(pdfWin)pdfWin.close();
    $('#bz-exp-status').html('<div class="i-notice i-notice-r">'+esc(errMsg(xhr))+'</div>');
  }).always(function(){$b.frei('Exportieren');});
});

// ─── Bestzeiten Copy/Paste-Import ──────────────────────────────────────
$('#bz-paste-clear').on('click',function(){
  $('#bz-paste').val('');
  $('#bz-paste-vorschau-box').hide();
  $('#bz-paste-vorschau-content').empty();
  _bzPasteRows=null;
});

var _bzPasteRows=null;

$('#bz-paste-vorschau').on('click',function(){
  var text=$('#bz-paste').val();
  if(!text||!text.trim()){feldFehler('Bitte Tabelle aus Excel einfügen.','#bz-paste');return;}
  var $b=$(this).beschaeftigt('…');
  ajax('lsv07i_bz_paste_preview',{text:text}).done(function(r){
    if(!r.success){toast(r.data&&r.data.message||'Fehler.','err');return;}
    _bzPasteRows=r.data.rows;
    renderBzPasteVorschau(r.data);
  }).fail(function(xhr){toast(errMsg(xhr),'err');}).always(function(){
    $b.frei('Vorschau prüfen');
  });
});

// Speichert die Schwimmerliste der aktuellen Mannschaft (für manuelle Zuordnung)
var _bzMannSchwimmer = [];


/* ── Zuordnungsstand der Vorschau ───────────────────────────────────
   Zählt, wie viele Zeilen einem Schwimmer zugeordnet sind, und schaltet
   den Import erst frei, wenn mindestens eine Zeile mit Zeiten bereit ist.
   Läuft nach jeder Änderung an einem Suchfeld. */
function bzStandAktualisieren(){
  var $stand=$('#bz-stand');
  if(!$stand.length||!_bzPasteRows)return;

  var zugeordnet=0, offen=0, zeitenBereit=0, ohneZeiten=0;
  var gesehen={};
  var doppelt=0;
  $.each(_bzPasteRows,function(i,r){
    var gueltige=0;
    $.each(r.zeiten||[],function(j,z){ if(z.gueltig)gueltige++; });
    if(r.matched&&r.matched.id){
      zugeordnet++;
      if(gueltige>0)zeitenBereit+=gueltige; else ohneZeiten++;
      // Derselbe Schwimmer zweimal zugeordnet → die zweite Zeile würde die
      // erste überschreiben. Das muss auffallen, bevor importiert wird.
      var k=String(r.matched.id);
      if(gesehen[k])doppelt++; else gesehen[k]=1;
    } else {
      offen++;
    }
  });

  var teile=[];
  teile.push('<span class="bz-stand-ok">'+zugeordnet+' von '+_bzPasteRows.length+' zugeordnet</span>');
  if(offen>0)      teile.push('<span class="bz-stand-offen">'+offen+' offen</span>');
  if(ohneZeiten>0) teile.push('<span class="bz-stand-warn">'+ohneZeiten+' ohne gültige Zeit</span>');
  if(doppelt>0)    teile.push('<span class="bz-stand-warn">'+doppelt+' doppelt zugeordnet</span>');
  teile.push('<span class="i-muted">'+zeitenBereit+' Zeiten bereit</span>');

  var hinweis='';
  if(offen>0){
    hinweis='<div class="bz-stand-hinweis">Nicht zugeordnete Zeilen werden übersprungen. '
           +'Tippe im Feld „Im System“ den Namen, um sie zuzuordnen.</div>';
  }
  if(doppelt>0){
    hinweis+='<div class="bz-stand-hinweis bz-stand-hinweis-warn">'
           +'Achtung: Ein Schwimmer ist mehrfach zugeordnet — es zählt nur die letzte Zeile.</div>';
  }
  $stand.html('<div class="bz-stand-zeile">'+teile.join('')+'</div>'+hinweis);

  var $btn=$('#bz-paste-uebernehmen');
  $btn.prop('disabled', zeitenBereit===0)
      .text(zeitenBereit===0
        ? 'Keine Zeiten zum Importieren'
        : ('Zeiten für '+(zugeordnet-ohneZeiten)+' Schwimmer importieren'));
}

function renderBzPasteVorschau(d){
  var rows=d.rows||[];
  _bzMannSchwimmer = d.schwimmer || [];
  var ok=0,fuzzy=0,ambig=0,unbekannt=0,zeitenGes=0;
  $.each(rows,function(i,r){
    if(r.status==='ok')ok++;
    else if(r.status==='fuzzy')fuzzy++;
    else if(r.status==='ambiguous')ambig++;
    else unbekannt++;
    $.each(r.zeiten||[],function(){zeitenGes++;});
  });
  if(!rows.length){
    $('#bz-paste-vorschau-content').html('<div class="i-notice i-notice-a">Keine Datenzeilen erkannt. Header-Zeile mit "Name" und Strecken (50F, 100F, …) prüfen.</div>');
    $('#bz-paste-vorschau-box').show();
    return;
  }
  // Zusammenfassung
  var summary=[];
  summary.push('<strong>'+rows.length+' Schwimmer erkannt</strong>');
  summary.push('<span style="color:#22c55e">'+ok+' eindeutig</span>');
  if(fuzzy>0)  summary.push('<span style="color:#b45309">'+fuzzy+' bitte prüfen</span>');
  if(ambig>0)  summary.push('<span style="color:#9333ea">'+ambig+' bitte zuordnen</span>');
  if(unbekannt>0)summary.push('<span style="color:#b91c1c">'+unbekannt+' nicht gefunden</span>');
  summary.push(zeitenGes+' Zeiten');
  summary.push((d.mit_datum||0)===zeitenGes?'alle mit Datum':(d.mit_datum||0)+' mit Datum');
  if(d.aufbau)summary.push(d.aufbau==='liste'?'erkannt: Liste je Zeit':'erkannt: Tabelle je Schwimmer');
  var h='<div style="margin-bottom:8px">'+summary.join(' · ')+'</div>';

  // Bei fuzzy/ambiguous: Hinweis-Banner
  if(fuzzy>0||ambig>0){
    h+='<div class="i-notice i-notice-a" style="margin-bottom:10px">'
      +'<strong>Bitte prüfe die markierten Zeilen</strong> — gelb = Doppelname-Übereinstimmung (z.B. Name kürzer als in den Stammdaten), violett = mehrere passende Schwimmer. '
      +'Tippe im Feld „Im System\u201c den Namen, um den richtigen Schwimmer zu suchen.'
      +'</div>';
  }

  /* Name zuerst, Status danach: Auf dem Handy zeigt die eingeklappte Zeile
     nur ihre erste Zelle. Stand dort das Status-Schildchen, las man bloss
     "OK" oder "prüfen" und wusste nicht, um wen es geht. */
  h+='<div class="i-twrap" style="max-height:460px;overflow:auto"><table class="i-tbl" style="font-size:12px"><thead><tr>'
    +'<th>Name (Eingabe)</th><th>Status</th><th>Jhg.</th><th>Im System</th><th>Zeiten</th>'
    +'</tr></thead><tbody>';
  $.each(rows,function(i,r){
    var bgColor='';
    var statusBdg, matchedCell;
    // Jede Zeile bekommt ein Suchfeld — auch die automatisch erkannten,
    // damit eine falsche Zuordnung direkt korrigiert werden kann.
    var vorbelegt = r.matched && r.matched.id ? r.matched : null;
    if(r.status==='ok'){
      statusBdg=bdg('g','OK');
    } else if(r.status==='fuzzy'){
      bgColor='background:rgba(217,119,6,0.15)';
      statusBdg='<span class="i-bdg" style="background:rgba(217,119,6,0.20);color:#b45309">⚠ prüfen</span>';
    } else if(r.status==='ambiguous'){
      bgColor='background:rgba(165,90,255,0.08)';
      statusBdg='<span class="i-bdg" style="background:rgba(165,90,255,0.22);color:#7c3aed">zuordnen</span>';
      vorbelegt=null;
    } else {
      bgColor='background:rgba(220,38,38,0.15)';
      statusBdg='<span class="i-bdg" style="background:rgba(220,38,38,0.18);color:#b91c1c">nicht gefunden</span>';
      vorbelegt=null;
    }
    matchedCell=bzSuchFeld(i, vorbelegt);
    if(r.hinweis) matchedCell+='<div class="i-muted" style="font-size:10px;margin-top:2px">'+esc(r.hinweis)+'</div>';
    var zlist=$.map(r.zeiten||[],function(z){
      var col=z.gueltig?'#16a34a':'#b91c1c';
      return '<span style="color:'+col+';margin-right:8px;white-space:nowrap">'+esc(z.strecke)+': '+esc(z.raw)
        +(z.datum?' <span class="i-muted">'+esc(de(z.datum))+'</span>':'')
        +(z.bahn?' <span class="i-muted">'+z.bahn+'&nbsp;m</span>':'')+'</span>';
    }).join('');
    h+='<tr style="'+bgColor+'">'
      +'<td data-label="Name (Eingabe)">'+esc(r.name_raw)+'</td>'
      +'<td data-label="Status">'+statusBdg+'</td>'
      +'<td data-label="Jhg.">'+(r.jahrgang||'<span class="i-muted">–</span>')+'</td>'
      +'<td data-label="Im System">'+matchedCell+'</td>'
      +'<td data-label="Zeiten" style="font-family:ui-monospace,monospace">'+zlist+'</td>'
      +'</tr>';
  });
  h+='</tbody></table></div>';
  // Fußleiste: zeigt den Zuordnungsstand und schaltet den Import frei
  h+='<div class="bz-fuss">'
    +'<div id="bz-stand" class="bz-stand"></div>'
    +'<div class="bz-fuss-aktion">'
    +'<button id="bz-paste-uebernehmen" class="i-btn i-btn-p">Zeiten importieren</button>'
    +'<span class="i-muted" style="font-size:11px">Nichts wird überschrieben: neue Zeiten kommen in den Verlauf, schon vorhandene werden übersprungen.</span>'
    +'</div>'
    +'</div>';
  $('#bz-paste-vorschau-content').html(h);
  $('#bz-paste-vorschau-box').show();
  bzStandAktualisieren();
}

/* ── Schwimmer-Suchfeld für die Bestzeiten-Zuordnung ────────────────
   Statt einer langen Auswahlliste tippt man den Namen und bekommt die
   passenden Schwimmer aus dem System vorgeschlagen. Die Liste wird
   fixiert positioniert, damit sie nicht vom scrollenden Tabellen-
   container abgeschnitten wird. */

function bzSuchFeld(idx, sw){
  var wert = sw ? bzSchwimmerLabel(sw) : '';
  return '<div class="bz-such" data-row="'+idx+'" data-sw-id="'+(sw?sw.id:'')+'">'
    +'<input type="text" class="i-ctl bz-such-feld" autocomplete="off" data-no-save'
    +' placeholder="Schwimmer suchen…" value="'+esc(wert)+'">'
    +'<button type="button" class="bz-such-x" title="Zuordnung entfernen" aria-label="Zuordnung entfernen"'
    + (sw?'':' style="display:none"')+'>&#10005;</button>'
    +'<div class="bz-such-liste" role="listbox"></div>'
    +'</div>';
}

function bzSchwimmerLabel(sw){
  var l = sw.last_name+', '+sw.first_name;
  if(sw.jahrgang) l += ' ('+sw.jahrgang+')';
  return l;
}

// Treffer suchen: alle Wortteile müssen irgendwo vorkommen
function bzSuchen(text){
  var q = (text||'').toLowerCase().trim();
  var teile = q ? q.split(/\s+/) : [];
  var out = [];
  $.each(_bzMannSchwimmer, function(i, sw){
    var heu = (sw.last_name+' '+sw.first_name+' '+(sw.jahrgang||'')+' '+(sw.mannschaft_name||'')).toLowerCase();
    var passt = true;
    for(var k=0;k<teile.length;k++){ if(heu.indexOf(teile[k])<0){passt=false;break;} }
    if(passt) out.push(sw);
    return out.length < 60;   // lange Listen abschneiden
  });
  return out;
}

function bzListeZeigen($wrap){
  var $feld = $wrap.find('.bz-such-feld');
  var $liste = $wrap.find('.bz-such-liste');
  var treffer = bzSuchen($feld.data('tippt') ? $feld.val() : '');
  if(!treffer.length){
    $liste.html('<div class="bz-such-leer">Kein Schwimmer gefunden</div>');
  } else {
    var h='';
    $.each(treffer, function(i, sw){
      h += '<div class="bz-such-eintrag" role="option" data-id="'+sw.id+'">'
        +'<span class="bz-such-name">'+esc(bzSchwimmerLabel(sw))+'</span>'
        +(sw.mannschaft_name?'<span class="bz-such-mann">'+esc(sw.mannschaft_name)+'</span>':'')
        +'</div>';
    });
    $liste.html(h);
  }
  // Fixiert positionieren, damit der Tabellen-Container nicht abschneidet
  var r = $feld[0].getBoundingClientRect();
  var maxH = 240;
  var platzUnten = window.innerHeight - r.bottom;
  var nachOben = platzUnten < 140 && r.top > platzUnten;
  $liste.css({
    left: r.left+'px',
    width: Math.max(r.width, 220)+'px',
    maxHeight: Math.min(maxH, nachOben ? r.top-8 : platzUnten-8)+'px',
    top: nachOben ? '' : (r.bottom+2)+'px',
    bottom: nachOben ? (window.innerHeight-r.top+2)+'px' : ''
  }).addClass('offen');
}

function bzListeSchliessen(){
  $('.bz-such-liste.offen').removeClass('offen');
  $('.bz-such-eintrag.aktiv').removeClass('aktiv');
}

// Zuordnung setzen bzw. entfernen
function bzZuordnen($wrap, sw){
  var idx = parseInt($wrap.data('row'), 10);
  $wrap.attr('data-sw-id', sw ? sw.id : '');
  $wrap.find('.bz-such-feld').val(sw ? bzSchwimmerLabel(sw) : '').data('tippt', false);
  $wrap.find('.bz-such-x').toggle(!!sw);
  if(!_bzPasteRows || !_bzPasteRows[idx]) return;
  if(sw){
    _bzPasteRows[idx].matched = {
      id: sw.id, first_name: sw.first_name, last_name: sw.last_name, jahrgang: sw.jahrgang
    };
    if(_bzPasteRows[idx].status !== 'ok') _bzPasteRows[idx].status = 'manual';
  } else {
    _bzPasteRows[idx].matched = null;
    _bzPasteRows[idx].status = 'skip';
  }
  bzStandAktualisieren();
}

$(document).on('focus', '.bz-such-feld', function(){
  var $f = $(this);
  $f.data('tippt', false);
  $f.select();
  bzListeZeigen($f.closest('.bz-such'));
});

$(document).on('input', '.bz-such-feld', function(){
  var $f = $(this);
  $f.data('tippt', true);
  // Beim Tippen gilt die alte Zuordnung als aufgehoben, bis neu gewählt wird
  bzListeZeigen($f.closest('.bz-such'));
});

$(document).on('keydown', '.bz-such-feld', function(e){
  var $wrap = $(this).closest('.bz-such');
  var $liste = $wrap.find('.bz-such-liste');
  if(e.which === 27){ bzListeSchliessen(); $(this).blur(); return; }
  if(!$liste.hasClass('offen') && (e.which === 38 || e.which === 40)){
    bzListeZeigen($wrap); return;
  }
  var $eintraege = $liste.find('.bz-such-eintrag');
  if(!$eintraege.length) return;
  var i = $eintraege.index($eintraege.filter('.aktiv'));
  if(e.which === 40){                       // Pfeil runter
    e.preventDefault();
    i = (i + 1) % $eintraege.length;
  } else if(e.which === 38){                // Pfeil hoch
    e.preventDefault();
    i = (i <= 0 ? $eintraege.length : i) - 1;
  } else if(e.which === 13){                // Enter
    e.preventDefault();
    var $ziel = i >= 0 ? $eintraege.eq(i) : $eintraege.eq(0);
    $ziel.trigger('mousedown');
    return;
  } else return;
  $eintraege.removeClass('aktiv').eq(i).addClass('aktiv');
  var el = $eintraege.get(i);
  if(el && el.scrollIntoView) el.scrollIntoView({block:'nearest'});
});

// mousedown statt click: feuert vor blur, sonst schließt die Liste zu früh
$(document).on('mousedown', '.bz-such-eintrag', function(e){
  e.preventDefault();
  var id = parseInt($(this).data('id'), 10);
  var $wrap = $(this).closest('.bz-such');
  var sw = null;
  $.each(_bzMannSchwimmer, function(i, s){ if(parseInt(s.id,10) === id){ sw = s; return false; } });
  if(sw) bzZuordnen($wrap, sw);
  bzListeSchliessen();
  $wrap.find('.bz-such-feld').blur();
});

$(document).on('click', '.bz-such-x', function(){
  bzZuordnen($(this).closest('.bz-such'), null);
  bzListeSchliessen();
});

$(document).on('blur', '.bz-such-feld', function(){
  var $wrap = $(this).closest('.bz-such');
  // Kurz warten, damit ein Klick auf einen Eintrag noch ankommt
  setTimeout(function(){
    bzListeSchliessen();
    // Freitext ohne Auswahl verwerfen und den zugeordneten Namen wiederherstellen
    var $f = $wrap.find('.bz-such-feld');
    if(!$f.data('tippt')) return;
    var id = parseInt($wrap.attr('data-sw-id'), 10) || 0;
    var sw = null;
    if(id) $.each(_bzMannSchwimmer, function(i, s){ if(parseInt(s.id,10) === id){ sw = s; return false; } });
    $f.val(sw ? bzSchwimmerLabel(sw) : '').data('tippt', false);
  }, 120);
});

// Beim Scrollen die Liste schließen — sie ist fixiert positioniert und
// würde sonst an ihrer alten Stelle stehen bleiben. Scroll-Ereignisse
// steigen nicht auf, deshalb in der Capture-Phase am Dokument lauschen
// (jQuery .on() kann das nicht, daher addEventListener).
document.addEventListener('scroll', function(){
  if(document.querySelector('.bz-such-liste.offen')) bzListeSchliessen();
}, true);

$(document).on('click','#bz-paste-uebernehmen',function(){
  if(!_bzPasteRows||!_bzPasteRows.length){toast('Keine Vorschau-Daten.','err');return;}
  var commitRows=[];
  $.each(_bzPasteRows,function(i,r){
    if(!r.matched||!r.matched.id)return;
    var zeiten=[];
    $.each(r.zeiten||[],function(j,z){
      if(z.gueltig)zeiten.push({strecke:z.strecke,raw:z.raw,datum:z.datum||'',bahn:z.bahn||'',wettkampf:z.wettkampf||''});
    });
    commitRows.push({
      schwimmer_id:r.matched.id,
      name:r.matched.last_name+', '+r.matched.first_name,
      zeiten:zeiten
    });
  });
  if(!commitRows.length){toast('Keine zu speichernden Zeilen — bitte mindestens einem Schwimmer einen Eintrag zuweisen.','err');return;}
  var $b=$(this).beschaeftigt('Wird gespeichert…');
  ajax('lsv07i_bz_paste_commit',{
    rows_json:JSON.stringify(commitRows)
  }).done(function(r){
    if(!r||!r.success){
      toast((r&&r.data&&r.data.message)||'Import fehlgeschlagen.','err');
      $b.prop('disabled',false);
      bzStandAktualisieren();
      return;
    }
    var d=r.data||{};
    toast(d.message||'Zeiten gespeichert.');
    // Deutlich sichtbare Bestätigung anstelle der Vorschau — ein Toast
    // verschwindet, die Bestätigung bleibt stehen.
    $('#bz-paste-vorschau-content').html(
      '<div class="bz-erfolg">'
      +'<div class="bz-erfolg-ico">✓</div>'
      +'<div class="bz-erfolg-txt">'
      +'<div class="bz-erfolg-ttl">Import abgeschlossen</div>'
      +'<div class="bz-erfolg-sub">'+esc(d.message||'')+'</div>'
      +'</div>'
      +'<button id="bz-erfolg-weiter" class="i-btn i-btn-g">Weitere Zeiten importieren</button>'
      +'</div>');
    $('#bz-paste').val('');
    _bzPasteRows=null;
    // Rangliste neu laden, damit die neuen Zeiten sofort dort stehen
    $('#bz-laden').trigger('click');
  }).fail(function(xhr){
    toast(errMsg(xhr),'err');
    $b.prop('disabled',false);
    bzStandAktualisieren();
  });
});

// „Weitere Zeiten importieren" — Vorschau schließen, Eingabefeld fokussieren
$(document).on('click','#bz-erfolg-weiter',function(){
  $('#bz-paste-vorschau-box').hide();
  $('#bz-paste-vorschau-content').empty();
  $('#bz-paste').val('').focus();
});

$('#bz-laden').on('click',function(){
  var mann=$('#bz-mann-filter').val();
  var strecke=$('#bz-strecke-filter').val();
  skel($('#bz-content'),'block');
  // Lösch-Button immer sichtbar — Beschriftung passt sich an
  if(mann){
    var name=$('#bz-mann-filter option:selected').text();
    $('#bz-loeschen').show().text('Alle löschen ('+name+')').data('mann',mann);
  }else{
    $('#bz-loeschen').show().text('Alle Bestzeiten löschen').data('mann','');
  }
  ajax('lsv07i_bz_get',{mannschaft_id:mann,strecke:strecke}).done(function(r){
    if(!r.success)return;
    renderBestzeiten(r.data.eintraege,r.data.strecken,strecke);
  }).fail(function(xhr){toast(errMsg(xhr),'err');});
});

$('#bz-loeschen').on('click',function(){
  var mann=$(this).data('mann');
  var bestaetigung;
  if(mann){
    var name=$('#bz-mann-filter option:selected').text();
    bestaetigung='ALLE Bestzeiten für "'+name+'" wirklich löschen?\n\nDieser Vorgang kann nicht rückgängig gemacht werden.';
  }else{
    bestaetigung='ALLE Bestzeiten ALLER Mannschaften wirklich löschen?\n\nDieser Vorgang kann nicht rückgängig gemacht werden!';
  }
  if(!confirm(bestaetigung))return;
  ajax('lsv07i_bz_loeschen',{mannschaft_id:mann||0,alle:mann?0:1}).done(function(r){
    if(r.success){
      toast('Bestzeiten gelöscht'+(r.data.deleted?' ('+r.data.deleted+' Einträge)':'')+'.');
      $('#bz-laden').trigger('click');
    }else toast(r.data.message,'err');
  }).fail(function(xhr){toast(errMsg(xhr),'err');});
});

// Einzelne Bestzeit löschen via X-Button in der Liste
$(document).on('click','.bz-row-del',function(e){
  e.preventDefault();
  var $btn=$(this);
  var mann=$btn.data('mann'), name=$btn.data('name'), strecke=$btn.data('strecke'), bzid=parseInt($btn.data('id'),10)||0;
  if(!confirm(bzid?'Diese Zeit von '+name+' ('+strecke+') löschen? Ältere Zeiten bleiben im Verlauf.':'Bestzeit von '+name+' ('+strecke+') löschen?'))return;
  $btn.prop('disabled',true).html('…');
  ajax('lsv07i_bz_loeschen_einzeln',bzid?{id:bzid}:{mannschaft_id:mann,swimmer_name:name,strecke:strecke}).done(function(r){
    if(r.success){
      toast('Eintrag gelöscht.');
      $('#bz-laden').trigger('click');
    }else{
      toast(r.data&&r.data.message||'Fehler.','err');
      $btn.prop('disabled',false).html('×');
    }
  }).fail(function(xhr){
    toast(errMsg(xhr),'err');
    $btn.prop('disabled',false).html('×');
  });
});

// ─── Datei statt Einfügen (CSV oder Excel) ─────────────────────────────
$(document).on('change','#bz-datei',function(){
  var datei=this.files&&this.files[0]; this.value='';
  if(!datei)return;
  if(datei.size>5*1024*1024){toast('Die Datei ist größer als 5 MB.','err');return;}
  if(!/\.(csv|txt|tsv|xlsx)$/i.test(datei.name)){toast('Bitte eine CSV- oder Excel-Datei (.xlsx) wählen.','err');return;}
  var fd=new FormData();
  fd.append('action','lsv07i_bz_datei_text'); fd.append('nonce',LSV07I.nonce); fd.append('datei',datei);
  $.ajax({url:LSV07I.ajax_url,type:'POST',data:fd,processData:false,contentType:false,dataType:'json',timeout:30000})
    .done(function(r){
      if(!r||!r.success){toast((r&&r.data&&r.data.message)||'Datei konnte nicht gelesen werden.','err');return;}
      $('#bz-paste').val(r.data.text||'');
      $('#bz-paste-vorschau').trigger('click');
    }).fail(function(xhr){toast(errMsg(xhr),'err');});
});

/* ─── Bestzeiten-Verlauf als Grafik ───────────────────────────────────
   Je Strecke eine Linie über die Zeit; schneller steht oben. Kurz- und
   Langbahn sind getrennte Linien (Zeiten sind nicht vergleichbar), Zeiten
   ohne Bahnangabe eine dritte. Zeiten ohne Datum stehen hohl am Tag des
   Einlesens. Darunter alle Zeiten als Tabelle. */
var BZV={daten:null,strecke:''};
var BZV_SERIEN=[{bahn:25,name:'Kurzbahn (25 m)',farbe:'#257de0'},{bahn:50,name:'Langbahn (50 m)',farbe:'#f47230'},{bahn:null,name:'Bahn unbekannt',farbe:'#00b894'}];
function bzSekText(sek){
  sek=Math.round(sek*100)/100;
  var m=Math.floor(sek/60), r=sek-m*60, t=r.toFixed(2).replace('.',',');
  if(r<10&&m>0)t='0'+t;
  return m>0?m+':'+t:t;
}
$(document).on('click','.bz-verlauf-btn',function(){
  var sid=parseInt($(this).data('sw'),10)||0; if(!sid)return;
  BZV.strecke=String($(this).data('strecke')||'');
  $('#m-bz-verlauf-ttl').text('Bestzeiten-Verlauf');
  skel($('#m-bz-verlauf-bd'),'block');
  openModal('m-bz-verlauf');
  ajax('lsv07i_bz_verlauf',{swimmer_id:sid}).done(function(r){
    if(!r||!r.success){$('#m-bz-verlauf-bd').html('<div class="i-notice i-notice-r">'+esc((r&&r.data&&r.data.message)||'Fehler.')+'</div>');return;}
    BZV.daten=r.data; BZV.daten.swimmer_id=sid;
    $('#m-bz-verlauf-ttl').text('Bestzeiten-Verlauf – '+r.data.name+(r.data.jahrgang?' ('+r.data.jahrgang+')':'')+((r.data.mannschaften||[]).length?' · '+r.data.mannschaften.join(', '):''));
    var keys=Object.keys(r.data.verlauf||{});
    if(!BZV.strecke||!r.data.verlauf[BZV.strecke]){
      BZV.strecke=''; var max=0;
      $.each(keys,function(_,k){ if(r.data.verlauf[k].length>max){max=r.data.verlauf[k].length;BZV.strecke=k;} });
    }
    bzvRendern();
  }).fail(function(xhr){$('#m-bz-verlauf-bd').html('<div class="i-notice i-notice-r">'+esc(errMsg(xhr))+'</div>');});
});
$(document).on('click','.bzv-strecke',function(){ BZV.strecke=String($(this).data('k')); bzvRendern(); });
$(document).on('click','.bzv-del',function(){
  var id=parseInt($(this).data('id'),10)||0; if(!id)return;
  if(!confirm('Diese Zeit aus dem Verlauf löschen?'))return;
  ajax('lsv07i_bz_loeschen_einzeln',{id:id}).done(function(r){
    if(!r||!r.success){toast((r&&r.data&&r.data.message)||'Fehler.','err');return;}
    toast('Zeit gelöscht.');
    var v=BZV.daten.verlauf[BZV.strecke]||[];
    BZV.daten.verlauf[BZV.strecke]=$.grep(v,function(e){return e.id!==id;});
    if(!BZV.daten.verlauf[BZV.strecke].length)delete BZV.daten.verlauf[BZV.strecke];
    if(!BZV.daten.verlauf[BZV.strecke])BZV.strecke=Object.keys(BZV.daten.verlauf)[0]||'';
    bzvRendern();
    if($('#bz-content').children().length)$('#bz-laden').trigger('click');
  }).fail(function(xhr){toast(errMsg(xhr),'err');});
});
function bzvRendern(){
  var d=BZV.daten||{}, v=d.verlauf||{}, keys=Object.keys(v);
  if(!keys.length){$('#m-bz-verlauf-bd').html('<span class="i-muted">Noch keine Zeiten erfasst.</span>');return;}
  var h='<div class="bzv-strecken" role="tablist">';
  $.each(keys,function(_,k){
    h+='<button type="button" role="tab" aria-selected="'+(k===BZV.strecke)+'" class="bzv-strecke'+(k===BZV.strecke?' an':'')+'" data-k="'+esc(k)+'">'
      +esc((d.strecken&&d.strecken[k])||k)+' <span>'+v[k].length+'</span></button>';
  });
  h+='</div>';
  var e=v[BZV.strecke]||[];
  h+=bzvGrafik(e,(d.strecken&&d.strecken[BZV.strecke])||BZV.strecke);
  // Tabelle: neueste zuerst
  var best=null; $.each(e,function(_,x){ if(!best||x.sek<best.sek)best=x; });
  var t=e.slice().sort(function(a,b){ return a.tag<b.tag?1:a.tag>b.tag?-1:a.sek-b.sek; });
  h+='<div class="i-twrap" style="margin-top:10px"><table class="i-tbl"><thead><tr><th>Datum</th><th>Zeit</th><th>Bahn</th><th>Wettkampf</th>'+(d.darf_loeschen?'<th style="width:36px"></th>':'')+'</tr></thead><tbody>';
  $.each(t,function(_,x){
    h+='<tr'+(x===best?' class="bzv-best"':'')+'><td data-label="Datum">'+(x.ohne_datum?'<span class="i-muted">ohne Datum (eingel. '+esc(de(x.tag))+')</span>':esc(de(x.datum)))+'</td>'
      +'<td data-label="Zeit" style="font-family:monospace;font-weight:700">'+esc(x.zeit)+(x===best?' <span class="i-bdg" style="background:rgba(37,125,224,.14);color:#1b64be">Bestzeit</span>':'')+'</td>'
      +'<td data-label="Bahn">'+(x.bahn?x.bahn+' m':'<span class="i-muted">–</span>')+'</td>'
      +'<td data-label="Wettkampf">'+(x.wettkampf?esc(x.wettkampf):'<span class="i-muted">–</span>')+'</td>'
      +(d.darf_loeschen?'<td><button type="button" class="bz-row-del bzv-del" data-id="'+x.id+'" title="Diese Zeit löschen" style="background:transparent;border:1px solid #b91c1c;color:#b91c1c;width:24px;height:24px;border-radius:4px;cursor:pointer;font-size:14px;line-height:1;padding:0">×</button></td>':'')
      +'</tr>';
  });
  h+='</tbody></table></div>';
  $('#m-bz-verlauf-bd').html(h);
}
function bzvTag(t){ var p=String(t).split('-'); return Date.UTC(+p[0],+p[1]-1,+p[2]); }
/** Linien-Grafik als SVG. Eine Achse: Zeit in Sekunden, schneller oben. */
function bzvGrafik(e,titel){
  if(!e.length)return '';
  var W=680,H=290,L=62,R=18,T=26,B=38, w=W-L-R, hh=H-T-B;
  var xs=$.map(e,function(x){return bzvTag(x.tag);}), ys=$.map(e,function(x){return x.sek;});
  var x0=Math.min.apply(null,xs), x1=Math.max.apply(null,xs);
  if(x1-x0<30*864e5){ x0-=15*864e5; x1+=15*864e5; }
  var y0=Math.min.apply(null,ys), y1=Math.max.apply(null,ys), pad=Math.max((y1-y0)*0.12,0.5);
  y0=Math.max(0,y0-pad); y1+=pad;
  var X=function(t){return L+(t-x0)/(x1-x0)*w;}, Y=function(s){return T+(s-y0)/(y1-y0)*hh;};
  var svg='<svg class="bzv-svg" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+esc('Verlauf '+titel+': '+e.length+' Zeiten')+'">';
  // Raster und Achsen (zurückhaltend)
  /* Runde Schritte auf der Zeitachse (0,5 s, 1 s, 2 s …), höchstens 6 Linien. */
  var schritte=[0.1,0.2,0.5,1,2,5,10,15,30,60,120], st=schritte[schritte.length-1];
  for(var si=0;si<schritte.length;si++){ if((y1-y0)/schritte[si]<=5){ st=schritte[si]; break; } }
  for(var s=Math.ceil(y0/st-1e-9)*st; s<=y1+1e-9; s+=st){
    var yy=Y(s);
    svg+='<line x1="'+L+'" x2="'+(W-R)+'" y1="'+yy+'" y2="'+yy+'" class="bzv-raster"/>'
      +'<text x="'+(L-8)+'" y="'+(yy+4)+'" class="bzv-achse" text-anchor="end">'+esc(bzSekText(s))+'</text>';
  }
  var monate=['Jan','Feb','Mär','Apr','Mai','Jun','Jul','Aug','Sep','Okt','Nov','Dez'];
  for(var j=0;j<=4;j++){
    var tt=x0+(x1-x0)*j/4, dd=new Date(tt), xx=X(tt);
    svg+='<text x="'+xx+'" y="'+(H-B+20)+'" class="bzv-achse" text-anchor="'+(j===0?'start':j===4?'end':'middle')+'">'+monate[dd.getUTCMonth()]+' '+dd.getUTCFullYear()+'</text>';
  }
  svg+='<text x="'+L+'" y="'+(T-10)+'" class="bzv-achse">schneller ↑</text>';
  // Serien
  var serien=[], best=null;
  $.each(e,function(_,x){ if(!best||x.sek<best.sek)best=x; });
  $.each(BZV_SERIEN,function(_,sr){
    var pkt=$.grep(e,function(x){ return (x.bahn||null)===sr.bahn; }).sort(function(a,b){return bzvTag(a.tag)-bzvTag(b.tag);});
    if(pkt.length)serien.push({sr:sr,pkt:pkt});
  });
  $.each(serien,function(_,se){
    if(se.pkt.length>1){
      svg+='<polyline fill="none" stroke="'+se.sr.farbe+'" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="'
        +$.map(se.pkt,function(x){return X(bzvTag(x.tag)).toFixed(1)+','+Y(x.sek).toFixed(1);}).join(' ')+'"/>';
    }
  });
  $.each(serien,function(_,se){
    $.each(se.pkt,function(_,x){
      var cx=X(bzvTag(x.tag)).toFixed(1), cy=Y(x.sek).toFixed(1);
      var tip=(x.ohne_datum?'ohne Datum (eingelesen '+de(x.tag)+')':de(x.datum))+' · '+x.zeit+(x.bahn?' · '+x.bahn+' m':'')+(x.wettkampf?' · '+x.wettkampf:'');
      svg+='<g class="bzv-pkt"><title>'+esc(tip)+'</title>'
        +'<circle cx="'+cx+'" cy="'+cy+'" r="12" fill="transparent"/>'
        +'<circle cx="'+cx+'" cy="'+cy+'" r="5" fill="'+(x.ohne_datum?'#fff':se.sr.farbe)+'" stroke="'+(x.ohne_datum?se.sr.farbe:'#fff')+'" stroke-width="2"/></g>';
    });
  });
  if(best){
    var bx=X(bzvTag(best.tag)), by=Y(best.sek), rechts=bx<L+w*0.7;
    svg+='<circle cx="'+bx.toFixed(1)+'" cy="'+by.toFixed(1)+'" r="9" fill="none" class="bzv-best-ring"/>'
      +'<text x="'+(bx+(rechts?14:-14)).toFixed(1)+'" y="'+(by+4).toFixed(1)+'" class="bzv-best-text" text-anchor="'+(rechts?'start':'end')+'">Bestzeit '+esc(best.zeit)+'</text>';
  }
  svg+='</svg>';
  var leg='';
  if(serien.length>1){
    leg='<div class="bzv-legende">'+$.map(serien,function(se){ return '<span><i style="background:'+se.sr.farbe+'"></i>'+esc(se.sr.name)+'</span>'; }).join('')+'</div>';
  }
  var hinweis=e.length<2?'<div class="i-muted" style="font-size:12px">Bisher eine Zeit auf dieser Strecke – mit der nächsten entsteht eine Linie.</div>':'';
  if($.grep(e,function(x){return x.ohne_datum;}).length)hinweis+='<div class="i-muted" style="font-size:12px">Hohle Punkte: Zeit ohne Datum, eingetragen am Tag des Einlesens.</div>';
  return '<div class="bzv-grafik"><div class="bzv-titel">'+esc(titel)+'</div>'+leg+svg+hinweis+'</div>';
}

function renderBestzeiten(eintraege,strecken,filterStrecke){
  // Eine Antwort ohne Einträge oder Streckennamen darf die Seite nicht abstürzen lassen
  eintraege=eintraege||[];strecken=strecken||{};
  if(!eintraege.length){$('#bz-content').html('<span class="i-muted">Keine Bestzeiten vorhanden. Noch keine Bestzeiten vorhanden. Importiere oben Zeiten aus Excel per Copy \u0026 Paste.</span>');return;}
  // Berechtigung zum Einzel-Löschen prüfen
  var canDel=LSV07I.access&&(LSV07I.access.is_admin_raw||LSV07I.access.is_schwimmwart);
  var grouped={};
  $.each(eintraege,function(i,e){if(!grouped[e.strecke])grouped[e.strecke]=[];grouped[e.strecke].push(e);});
  var ord=['50F','100F','200F','400F','800F','1500F','50B','100B','200B','50R','100R','200R','50S','100S','200S','100L','200L','400L'];
  var h='';
  $.each(ord,function(i,sk){
    if(!grouped[sk])return;
    if(filterStrecke&&filterStrecke!==sk)return;
    var label=strecken[sk]||sk;
    var rows=grouped[sk];
    /* Mannschaften live (9.30.0): Überschrift = gewählte Mannschaft, je Zeile alle Mannschaften des Schwimmers. */
    var mannName=$('#bz-mann-filter').val()?$('#bz-mann-filter option:selected').text():'Alle Mannschaften';
    h+='<div style="margin-bottom:22px">';
    h+='<div style="font-size:12px;font-weight:700;color:#6b6e85;text-transform:uppercase;letter-spacing:.4px;margin-bottom:6px">'+esc(label)+' &mdash; '+esc(mannName)+'</div>';
    h+='<div class="i-twrap"><table class="i-tbl"><thead><tr><th style="width:44px">Platz</th><th>Name</th><th>Mannschaft</th><th>Bestzeit</th><th>Datum</th><th>Verlauf</th>'+(canDel?'<th style="width:36px"></th>':'')+'</tr></thead><tbody>';
    $.each(rows,function(j,r){
      var bg=r.platz===1?'background:rgba(217,119,6,0.20)':r.platz===2?'background:rgba(255,255,255,0.06)':r.platz===3?'background:rgba(217,119,6,0.15)':'';
      var medal=r.platz===1?'🥇 ':r.platz===2?'🥈 ':r.platz===3?'🥉 ':'';
      var delBtn=canDel?'<td style="text-align:center"><button class="bz-row-del" title="Diese Zeit löschen (ältere bleiben im Verlauf)" data-id="'+(parseInt(r.id,10)||0)+'" data-mann="'+r.mannschaft_id+'" data-name="'+esc(r.swimmer_name).replace(/"/g,'&quot;')+'" data-strecke="'+esc(r.strecke)+'" style="background:transparent;border:1px solid #b91c1c;color:#b91c1c;width:24px;height:24px;border-radius:4px;cursor:pointer;font-size:14px;line-height:1;padding:0">×</button></td>':'';
      h+='<tr style="'+bg+'"><td data-label="Platz" style="font-weight:700">'+r.platz+'.</td><td data-label="Name">'+medal+esc(r.swimmer_name)+'</td>'
        +'<td data-label="Mannschaft" style="font-size:12px;color:#6b6e85">'+(r.mannschaft_name?esc(r.mannschaft_name):'–')+'</td>'
        +'<td data-label="Bestzeit" style="font-weight:700;font-family:monospace;color:#5b94ff;letter-spacing:.5px">'+esc(r.zeit_raw)+'</td>'
        +'<td data-label="Datum" style="font-size:12px;color:#6b6e85">'+(r.datum?esc(de(r.datum)):'<span title="Ohne Datum eingelesen">eingel. '+esc(r.importiert_am?de(r.importiert_am.slice(0,10)):'')+'</span>')+'</td>'
        +'<td data-label="Verlauf">'+((parseInt(r.swimmer_id,10)||0)>0?'<button type="button" class="i-btn i-btn-g i-btn-sm bz-verlauf-btn" data-sw="'+parseInt(r.swimmer_id,10)+'" data-strecke="'+esc(r.strecke)+'">'+((parseInt(r.anzahl,10)||1)>1?r.anzahl+' Zeiten':'Grafik')+'</button>':'<span class="i-muted">–</span>')+'</td>'
        +delBtn+'</tr>';
    });
    h+='</tbody></table></div></div>';
  });
  $('#bz-content').html(h);
}

$(document).ready(function(){
  initQ();
  var a=LSV07I.access||{};
  if(a.schwimmen)loadSchwimmen();
  if(a.admin)loadAdmin();
  if(a.trainer)loadStammdaten();
  if(a.triathlon&&!a.schwimmen&&!a.admin&&!a.trainer)loadTriathlon();
});

/* ══ WETTKAMPFMELDUNGEN ═════════════════════════════════════════════
   Drei Schritte: Kopf (Wettkampf, Mannschaft, Umfang) → Schwimmer mit
   Anzahl Starts → Meldetabelle. Es ist immer nur ein Schritt sichtbar,
   damit die Seite auf dem Handy schmal und übersichtlich bleibt.       */

var Meld = {
  basis:   null,   // Wettkämpfe, Mannschaften, Strecken, Rechte
  kopf:    null,   // aktuell bearbeitete Meldung
  schwimmer: [],   // Schwimmer der gewählten Mannschaft
  liste:   [],     // Wettkampfliste des Wettkampfs (Nr., Abschnitt, Strecke …)
  spalten: [],     // Spalten des Rasters: die Liste, dazu Starts ausserhalb
  attest:  {},     // schwimmer_id → Attest bis (für diese Meldung)
  zeilen:  []      // Startzeilen — so werden sie gespeichert und exportiert
};

function meldSchritt(welcher){
  $('#meld-karte-liste,#meld-karte-kopf,#meld-karte-tab').hide();
  if(welcher==='liste') $('#meld-karte-liste').show();
  if(welcher==='kopf')  $('#meld-karte-kopf').show();
  if(welcher==='tab')   $('#meld-karte-tab').show();
}

// Beim Öffnen des Tabs: erst die Auswahllisten samt Rechten holen, dann
// die Meldungen. Andersherum wüsste die Liste noch nicht, ob der Nutzer
// löschen darf, und der Knopf dazu fehlte.
function meldOeffnen(){
  meldSchritt('liste');
  if(Meld.basis){ meldListeLaden(); return; }
  skel($('#meld-liste'),'rows',3);
  ajax('lsv07i_meld_basis').done(function(r){
    if(!r||!r.success) return;
    Meld.basis=r.data||{};
    meldWettkaempfeFuellen('#meld-wk');
    meldMannschaftenFuellen(0);
    if(!Meld.basis.darf_edit) $('#meld-neu,#meld-import').hide();
  }).fail(function(xhr){ toast(errMsg(xhr),'err'); })
    .always(function(){ meldListeLaden(); });
}

// Mannschaftsauswahl: sind dem Wettkampf Mannschaften zugeordnet, werden
// nur diese gezeigt — sonst alle, die der Nutzer melden darf.
function meldMannschaftenFuellen(wettkampfId,ziel){
  ziel=ziel||'#meld-mann';
  var alle=(Meld.basis&&Meld.basis.mannschaften)||[];
  var erlaubt=null;
  if(wettkampfId){
    var wk=$.grep((Meld.basis&&Meld.basis.wettkaempfe)||[],function(w){
      return parseInt(w.id,10)===parseInt(wettkampfId,10);
    })[0];
    if(wk&&wk.mannschaften&&wk.mannschaften.length) erlaubt=wk.mannschaften.map(Number);
  }
  var vorher=$(ziel).val();
  var h='<option value="">Mannschaft wählen…</option>';
  $.each(alle,function(i,m){
    if(erlaubt&&$.inArray(Number(m.id),erlaubt)<0) return;
    h+='<option value="'+m.id+'">'+esc(m.name)+'</option>';
  });
  $(ziel).html(h);
  if(vorher) $(ziel).val(vorher);
}

// Wettkampfliste für ein <select> — dieselbe Liste wie in Schritt 1.
function meldWettkaempfeFuellen(ziel){
  var h='<option value="">Wettkampf wählen…</option>';
  $.each((Meld.basis&&Meld.basis.wettkaempfe)||[],function(i,w){
    var zeit=w.datum_von?' ('+de(w.datum_von)+')':'';
    h+='<option value="'+w.id+'">'+esc(w.name)+esc(zeit)+'</option>';
  });
  $(ziel).html(h);
}

function meldListeLaden(){
  skel($('#meld-liste'),'rows',3);
  ajax('lsv07i_meld_list').done(function(r){
    if(!r||!r.success){
      $('#meld-liste').html('<div class="i-notice i-notice-r">'+esc((r&&r.data&&r.data.message)||'Fehler.')+'</div>');
      return;
    }
    meldListeRendern(r.data||[]);
    // Link aus „Mail an …“ (#meldung-ID): diese Meldung gleich öffnen
    if(Meld.sprung){
      var ziel=$.grep(r.data||[],function(m){ return parseInt(m.id,10)===Meld.sprung; })[0];
      Meld.sprung=0;
      if(ziel){ Meld.kopf=ziel; meldLaden(); } else toast('Die verlinkte Meldung gibt es nicht (mehr) oder sie ist für dich nicht sichtbar.','err');
    }
  }).fail(function(xhr){
    $('#meld-liste').html('<div class="i-notice i-notice-r">'+esc(errMsg(xhr))+'</div>');
  });
}

function meldListeRendern(rows){
  rows=rows||[];
  if(!rows.length){
    $('#meld-liste').html('<span class="i-muted">Noch keine Meldung angelegt. '
      +'Oben auf „+ Neue Meldung" tippen.</span>');
    return;
  }
  var darfLoeschen=!!(Meld.basis&&Meld.basis.darf_delete);
  var h='<div class="meld-liste">';
  $.each(rows,function(i,m){
    h+='<div class="meld-eintrag" data-id="'+m.id+'">'
      +'<div class="meld-eintrag-txt">'
      +'<div class="meld-eintrag-name">'+esc(m.wettkampf_name||'Wettkampf')+'</div>'
      +'<div class="meld-eintrag-sub">'+esc(m.mannschaft_name||'')
      +(m.datum_von?' · '+de(m.datum_von):'')
      +' · '+(parseInt(m.starts,10)||0)+' Starts</div>'
      +'</div>'
      +'<div class="meld-eintrag-akt">'
      +'<button type="button" class="i-btn i-btn-g i-btn-sm meld-oeffnen" data-id="'+m.id+'">Öffnen</button>'
      +(darfLoeschen?'<button type="button" class="i-btn i-btn-r i-btn-sm meld-del" data-id="'+m.id+'"'
        +' data-name="'+esc((m.wettkampf_name||'')+' — '+(m.mannschaft_name||''))+'">Löschen</button>':'')
      +'</div></div>';
  });
  $('#meld-liste').html(h+'</div>');
}

/* ── Schritt 1: Wettkampf und Mannschaft ────────────────────────── */

$('#meld-neu').on('click',function(){
  Meld.kopf=null; Meld.zeilen=[]; Meld.liste=[];
  $('#meld-wk').val(''); $('#meld-mann').val('');
  meldMannschaftenFuellen(0);
  meldSchritt('kopf');
});

$('#meld-kopf-zurueck').on('click',function(){ meldSchritt('liste'); });

$('#meld-wk').on('change',function(){ meldMannschaftenFuellen($(this).val()); });

$('#meld-kopf-weiter').on('click',function(){
  var wk=parseInt($('#meld-wk').val(),10)||0;
  var mann=parseInt($('#meld-mann').val(),10)||0;
  if(!wk){ feldFehler('Bitte einen Wettkampf wählen.','#meld-wk'); return; }
  if(!mann){ feldFehler('Bitte eine Mannschaft wählen.','#meld-mann'); return; }
  var $b=$(this).beschaeftigt('…');
  ajax('lsv07i_meld_save_kopf',{ wettkampf_id:wk, mannschaft_id:mann }).done(function(r){
    if(!r||!r.success){ toast((r&&r.data&&r.data.message)||'Fehler.','err'); return; }
    Meld.kopf=(r.data&&r.data.kopf)||null;
    if(!Meld.kopf){ toast('Die Meldung wurde gespeichert, kam aber unvollständig zurück. Bitte neu laden.','err'); return; }
    meldLaden();
  }).fail(function(xhr){ toast(errMsg(xhr),'err'); })
    .always(function(){ $b.frei('Weiter zur Meldung'); });
});

/* ── Schritt 2: Raster Schwimmer × Wettkampf ─────────────────────────
   Zeilen sind die Schwimmer der Mannschaft, Spalten die Wettkämpfe der
   Wettkampfliste. Ein Häkchen ist ein Start; Abschnitt und Strecke kommen
   aus der Liste. Die Startzeilen (Meld.zeilen) bleiben dieselben wie
   bisher — Speichern, Excel, PDF und der Import arbeiten unverändert
   darauf. Was in keine Spalte der Liste passt (ältere Meldungen, Import),
   bekommt eine eigene Spalte und geht nicht verloren.                  */

// Laden: Kader, gespeicherte Starts und Wettkampfliste. Mit vorgabe (Import)
// werden statt der gespeicherten Starts diese Zeilen genommen.
/* 9.39.0: Freigegebene Meldungen sind gesperrt, bis die Freigabe zurückgezogen ist */
function meldDarfEdit(){ return !!(Meld.basis&&Meld.basis.darf_edit)&&!(Meld.kopf&&Meld.kopf.freigegeben_am); }
function meldFreigabeHinweis(){
  var k=Meld.kopf; if(!k||!k.freigegeben_am) return '';
  return '<div class="i-notice i-notice-g meld-freigabe-hinweis" role="status"><strong>Freigegeben</strong> am '+esc(pdfDe(String(k.freigegeben_am).slice(0,10)))+' '+esc(String(k.freigegeben_am).slice(11,16))
    +(k.freigegeben_von_name?' von '+esc(k.freigegeben_von_name):'')+' — die Meldung ist gesperrt. '
    +'<button type="button" class="i-btn i-btn-g i-btn-sm" id="meld-freigabe-zurueck">Freigabe zurückziehen</button></div>';
}
$(document).on('click','#meld-freigabe-zurueck',function(){
  if(!Meld.kopf) return;
  if(!confirm('Freigabe zurückziehen?\n\nDie Meldung lässt sich dann wieder ändern. Der Empfänger bekommt eine Benachrichtigung. Danach erneut freigeben.')) return;
  var $b=$(this).beschaeftigt('…');
  ajax('lsv07i_meld_freigabe_zurueck',{id:Meld.kopf.id}).done(function(r){
    if(!r||!r.success){ toast((r&&r.data&&r.data.message)||'Fehler.','err'); $b.frei('Freigabe zurückziehen'); return; }
    toast(r.data.message); meldExportZu(); Meld.kopf.freigegeben_am=null; meldLaden();
  }).fail(function(xhr){ toast(errMsg(xhr),'err'); $b.frei('Freigabe zurückziehen'); });
});

function meldLaden(vorgabe){
  if(!Meld.kopf) return;
  meldSchritt('tab');
  $('#meld-tab-titel').text(meldTitel());
  $('#meld-tab-speichern').toggle(meldDarfEdit());
  $('#meld-tab-export').toggle(!!(Meld.basis&&Meld.basis.darf_export));
  skel($('#meld-tab-inhalt'),'rows',6);
  var mann=parseInt(Meld.kopf.mannschaft_id,10)||0;
  var fehler=function(text){ $('#meld-tab-inhalt').html('<div class="i-notice i-notice-r">'+esc(text)+'</div>'); };
  $.when(ajax('lsv07i_meld_schwimmer',{mannschaft_id:mann}),ajax('lsv07i_meld_get',{id:Meld.kopf.id}))
   .done(function(a,b){
    var rk=a[0], rg=b[0];
    if(!rk||!rk.success){ fehler((rk&&rk.data&&rk.data.message)||'Fehler.'); return; }
    if(!rg||!rg.success){ fehler((rg&&rg.data&&rg.data.message)||'Fehler.'); return; }
    Meld.schwimmer=rk.data||[];
    Meld.liste=(rg.data&&rg.data.wettkampfliste)||[];
    Meld.darfListe=!!(rg.data&&rg.data.darf_liste);
    Meld.bahn=(rg.data&&rg.data.bahn)||'';
    Meld.stBelegt=(rg.data&&rg.data.staffel_belegt)||{};   // 9.46.0: Staffel-Nummern anderer Mannschaften
    // 9.39.0: Freigabe-Stand immer frisch vom Server
    if(rg.data&&rg.data.kopf){ Meld.kopf.freigegeben_am=rg.data.kopf.freigegeben_am||null; Meld.kopf.freigegeben_von_name=rg.data.kopf.freigegeben_von_name||''; }
    $('#meld-tab-speichern').toggle(meldDarfEdit());
    Meld.ohne=$.isArray(rg.data&&rg.data.kopf&&rg.data.kopf.ohne_wk)?rg.data.kopf.ohne_wk:[];
    Meld.aus={};
    $.each((rg.data&&rg.data.kopf&&rg.data.kopf.abschnitte_aus)||{},function(sid,l){ if($.isArray(l)&&l.length) Meld.aus[String(sid)]=$.map(l,String); });
    Meld.wklOffen=false;
    if(vorgabe){ Meld.zeilen=vorgabe; }
    else{
      Meld.zeilen=[];
      $.each((rg.data&&rg.data.starts)||[],function(i,s){
        var st=parseInt(s.ist_staffel,10)===1;
        Meld.zeilen.push({
          ist_staffel:st, schwimmer_id:st?0:(parseInt(s.schwimmer_id,10)||0),
          name:st?'':s.schwimmer_name, jahrgang:st?'':s.jahrgang,
          abschnitt:s.abschnitt, wettkampf_nr:s.wettkampf_nr, strecke:s.strecke,
          meldezeit:meldZeitAnz(s.meldezeit), attest_bis:st?'':(s.attest_bis||''),
          aufstellung:st?meldAufLesen(s.aufstellung):undefined,
          staffel_nr:st?(parseInt(s.staffel_nr,10)||0):undefined
        });
      });
    }
    meldVorbereiten();
    // Gespeicherter Stand (für „erst speichern“ vor dem Export); ein Import ist noch nicht gespeichert
    Meld.stand=vorgabe?'':meldStandKey();
    // Noch keine Liste und nichts gemeldet: gleich den Editor öffnen
    if(!Meld.liste.length&&!Meld.zeilen.length&&Meld.darfListe){ Meld.wklOffen=true; Meld.wklEntwurf=[meldWklLeer('1','1')]; }
    meldTabelle();
  }).fail(function(xhr){ fehler(errMsg(xhr)); });
}

function meldNrNorm(n){ return String(n==null?'':n).replace(/\s+/g,'').toLowerCase(); }

// In welche Spalte gehört eine Startzeile?
function meldSpalteVon(z,map){
  var n=meldNrNorm(z.wettkampf_nr), e=n?map[n]:null;
  if(e&&(!!+e.ist_staffel)===(!!z.ist_staffel)) return 'l:'+n;
  return 'x:'+(z.ist_staffel?1:0)+'|'+meldNrNorm(z.abschnitt)+'|'+n+'|'+String(z.strecke||'').toLowerCase();
}

/* Spalten bilden und die Zeilen zuordnen. Dabei fällt auf, was nicht
   stimmt — es wird angezeigt, nicht still verändert:
   - abweichend: Nummer steht in der Liste, Abschnitt/Strecke weichen ab
     → beim Speichern gelten die Angaben der Liste,
   - doppelt: derselbe Schwimmer zweimal im selben Wettkampf → einmal,
   - art: Nummer ist laut Liste eine Staffel (oder umgekehrt),
   - weg: Schwimmer nicht mehr in der Mannschaft.                       */
function meldVorbereiten(){
  var map={}, spalten=[], idx={};
  $.each(Meld.liste||[],function(i,e){
    var n=meldNrNorm(e.nr); map[n]=e;
    idx['l:'+n]=spalten.length;
    spalten.push({key:'l:'+n, liste:true, nr:e.nr, abschnitt:e.abschnitt||'', strecke:e.strecke||'',
      ist_staffel:!!+e.ist_staffel, geschlecht:e.geschlecht||'', jg_von:+e.jg_von||0, jg_bis:+e.jg_bis||0,
      wertungen:$.isArray(e.wertungen)&&e.wertungen.length?e.wertungen:null, pflicht:$.isArray(e.pflicht)?e.pflicht:[], dsv7:e.quelle==='dsv7'});
  });
  var kader={}; $.each(Meld.schwimmer||[],function(i,s){ kader[s.id]=s; });
  var h={abweichend:[],doppelt:[],art:[],weg:{}}, gesehen={}, behalten=[];
  $.each(Meld.zeilen||[],function(i,z){
    var k=meldSpalteVon(z,map);
    if(!(k in idx)){
      idx[k]=spalten.length;
      spalten.push({key:k, liste:false, nr:$.trim(z.wettkampf_nr||''), abschnitt:$.trim(z.abschnitt||''), strecke:z.strecke||'',
        ist_staffel:!!z.ist_staffel, geschlecht:'', jg_von:0, jg_bis:0});
      var n=meldNrNorm(z.wettkampf_nr);
      if(n&&map[n]) h.art.push('Nr. '+map[n].nr+(map[n].ist_staffel?' ist laut Liste eine Staffel':' ist laut Liste keine Staffel'));
    }
    var sp=spalten[idx[k]];
    z.c=idx[k];
    if(!z.ist_staffel){
      var dk=z.schwimmer_id+'#'+k;
      if(gesehen[dk]){ h.doppelt.push((z.name||'?')+' · '+meldSpalteKurz(sp)); return; }
      gesehen[dk]=true;
      if(!kader[z.schwimmer_id]) h.weg[z.schwimmer_id]=z.name||'?';
    }
    if(sp.liste&&(meldNrNorm(z.abschnitt)!==meldNrNorm(sp.abschnitt)||String(z.strecke||'')!==String(sp.strecke||''))){
      h.abweichend.push((z.ist_staffel?'Staffel':(z.name||'?'))+' · Nr. '+sp.nr);
    }
    if(sp.liste){ z.wettkampf_nr=sp.nr; z.abschnitt=sp.abschnitt; z.strecke=sp.strecke; }
    behalten.push(z);
  });
  Meld.zeilen=behalten; Meld.spalten=spalten; Meld.hinweise=h;
  // Attest je Schwimmer: frisch aus den Stammdaten (wie bisher beim Öffnen),
  // für Schwimmer ausserhalb des Kaders die gespeicherte Angabe.
  Meld.attest={};
  $.each(Meld.schwimmer||[],function(i,s){ Meld.attest[s.id]=s.attest_bis||''; });
  $.each(Meld.zeilen,function(i,z){
    if(z.ist_staffel) return;
    if(!(z.schwimmer_id in Meld.attest)) Meld.attest[z.schwimmer_id]=z.attest_bis||'';
    z.attest_bis=Meld.attest[z.schwimmer_id];
  });
}

function meldSpalteKurz(sp){
  var strecken=(Meld.basis&&Meld.basis.strecken)||{};
  return (sp.nr?'Nr. '+sp.nr:'ohne Nr.')+' '+meldStreckeAnzeige(sp.strecke,strecken);
}
function meldJgText(sp){
  if(sp.jg_von&&sp.jg_bis) return sp.jg_von===sp.jg_bis?String(sp.jg_von):sp.jg_von+'–'+sp.jg_bis;
  if(sp.jg_von) return sp.jg_von+' und jünger';
  if(sp.jg_bis) return sp.jg_bis+' und älter';
  return '';
}

// Startet der Schwimmer in diesem Abschnitt? (nur mit DSV7 auswählbar)
function meldStartetIn(sid,abschnitt){ return $.inArray(String(abschnitt),Meld.aus&&Meld.aus[String(sid)]||[])<0; }
// Abschnitte, die sich je Schwimmer wählen lassen: die der DSV7-Wettkämpfe
function meldDsv7Abschnitte(){
  var a=[];
  $.each(Meld.spalten||[],function(i,sp){ if(sp.liste&&sp.dsv7&&sp.abschnitt&&$.inArray(sp.abschnitt,a)<0) a.push(sp.abschnitt); });
  return a.sort(function(x,y){ return (parseInt(x,10)||0)-(parseInt(y,10)||0)||String(x).localeCompare(String(y)); });
}

// Darf dieser Schwimmer in diesem Wettkampf starten? Geprüft wird nur,
// was aus einer DSV7-Ausschreibung stammt — eine Hand-Liste ist Information.
function meldDarf(s,sp){
  // 9.38.0: ohne Geschlecht keine Meldung (DSV-Dateien und Formulare verlangen es)
  if(s&&!s.extern&&!s.geschlecht) return {ok:false,grund:'Geschlecht fehlt — bitte links beim Namen eintragen'};
  if(!sp.dsv7) return {ok:true,warn:''};
  if(sp.abschnitt&&!meldStartetIn(s.id,sp.abschnitt)) return {ok:false,grund:'Startet nicht in Abschnitt '+sp.abschnitt};
  var w=[];
  if(sp.geschlecht==='M'||sp.geschlecht==='W'){
    var g=s.geschlecht||'', soll=sp.geschlecht==='M'?'männlich':'weiblich';
    if(g==='M'||g==='W'){ if(g!==sp.geschlecht) return {ok:false,grund:'Nur '+soll}; }
    else if(g==='D') w.push('Divers — der Wettkampf ist nur '+soll);
    else w.push('Geschlecht nicht hinterlegt — der Wettkampf ist nur '+soll);
  }
  var jg=parseInt(s.jahrgang,10)||0;
  if(sp.wertungen){
    // Aus der DSV7: Der Jahrgang muss in eine der Wertungen passen.
    var g2=s.geschlecht||'';
    var passt=$.grep(sp.wertungen,function(x){
      if(jg&&((x[0]&&jg<x[0])||(x[1]&&jg>x[1]))) return false;
      // Nur männlich/weiblich schliessen sich aus; divers passt überall.
      if((x[2]==='M'||x[2]==='W')&&(g2==='M'||g2==='W')&&x[2]!==g2) return false;
      return true;
    }).length>0;
    if(!passt) return {ok:false,grund:'Keine passende Wertung ('+wkDsv7Jg(sp)+')'};
    if(!jg) w.push('Jahrgang unbekannt — Wertungen: '+wkDsv7Jg(sp));
  } else if(sp.jg_von||sp.jg_bis){
    if(!jg) w.push('Jahrgang unbekannt — erlaubt sind '+meldJgText(sp));
    else if((sp.jg_von&&jg<sp.jg_von)||(sp.jg_bis&&jg>sp.jg_bis)) return {ok:false,grund:'Nur Jahrgänge '+meldJgText(sp)};
  }
  return {ok:true,warn:w.join(' · ')};
}

// Meldezeit in Hundertstel (0 = keine/unlesbar)
function meldZeitHs(t){
  t=String(t||'').replace(/\s+/g,'').replace('.',',');
  // 9.38.2: auch das DSV-Zeitformat HH:MM:SS,hh
  var d=t.match(/^(\d{1,2}):(\d{2}):(\d{2}),(\d{2})$/);
  if(d) return ((+d[1])*3600+(+d[2])*60+(+d[3]))*100+(+d[4]);
  var m=t.match(/^(?:(\d{1,2}):)?(\d{1,2}),(\d{1,2})$/);
  if(!m) return 0;
  var h=m[3].length===1?(+m[3])*10:(+m[3]);
  return ((+(m[1]||0))*60+(+m[2]))*100+h;
}
// Pflichtzeit (Hundertstel) für diesen Schwimmer in diesem Wettkampf, sonst 0
function meldPflicht(s,sp){
  var jg=parseInt(s.jahrgang,10)||0, g=s.geschlecht||'', pz=0;
  if(!jg) return 0;
  $.each(sp.pflicht||[],function(i,p){
    if((p[0]&&jg<p[0])||(p[1]&&jg>p[1])) return;
    if(p[3]&&(g==='M'||g==='W'||g==='D')&&p[3]!==g) return;
    pz=p[2]; return false;
  });
  return pz;
}
function meldPflichtHinweis(s,sp,zeit){
  var pz=meldPflicht(s,sp); if(!pz) return '';
  var hs=meldZeitHs(zeit);
  if(!zeit) return 'Pflichtzeit '+wkDsv7Hs(pz)+' — Meldezeit fehlt';
  if(hs&&hs>pz) return 'Pflichtzeit '+wkDsv7Hs(pz)+' nicht erreicht';
  return '';
}
function meldZeitOk(t){
  t=String(t||'').replace(/\s+/g,'').replace('.',',');
  return t===''||/^\d{0,2}:?\d{1,2},\d{1,2}$/.test(t)||/^\d{1,2}:\d{2}:\d{2},\d{2}$/.test(t);
}
/* 9.40.1: Anzeige/Speicher im DSV-Format; leer bleibt leer, ungültig bleibt wie getippt */
function meldZeitAnz(t){ t=$.trim(String(t||'')); if(!t) return ''; var hs=meldZeitHs(t); return hs?meldZeitDsv(t):(meldZeitOk(t)?'':t); }
/* 9.38.2: Zeit für Dateien immer im DSV-Format HH:MM:SS,hh (ohne Zeit: 00:00:00,00) */
function meldZeitDsv(t){
  var hs=meldZeitHs(t), z=function(n){ return (n<10?'0':'')+n; };
  return z(Math.floor(hs/360000))+':'+z(Math.floor(hs/6000)%60)+':'+z(Math.floor(hs/100)%60)+','+z(hs%100);
}

function meldStart(sid,c){
  return $.grep(Meld.zeilen,function(z){ return !z.ist_staffel&&z.schwimmer_id===sid&&z.c===c; })[0]||null;
}
function meldStaffelAnzahl(c){
  return $.grep(Meld.zeilen,function(z){ return z.ist_staffel&&z.c===c; }).length;
}

function meldTitel(){
  if(!Meld.kopf) return 'Meldeliste';
  return (Meld.kopf.wettkampf_name||'Wettkampf')+' – '+(Meld.kopf.mannschaft_name||'Mannschaft');
}

function meldSumme(){
  var starts=0, staffeln=0, koepfe={};
  $.each(Meld.zeilen||[],function(i,z){ if(z.ist_staffel) staffeln++; else { starts++; koepfe[z.schwimmer_id]=1; } });
  var n=Object.keys(koepfe).length;
  $('#meld-summe').text(starts+(starts===1?' Start':' Starts')
    +(n?' · '+n+' Schwimmer':'')+(staffeln?' · '+staffeln+(staffeln===1?' Staffel':' Staffeln'):''));
}

function meldZelleHtml(s,sp,c,darfEdit){
  var z=meldStart(s.id,c), d=meldDarf(s,sp), extern=!!s.extern;
  var label=esc((s.name||'')+' – '+meldSpalteKurz(sp));
  if(!d.ok&&!z) return '<td class="meld-zelle meld-gesperrt" data-c="'+c+'" title="'+esc(d.grund)+'"><span aria-label="'+label+': '+esc(d.grund)+'">–</span></td>';
  var pzh=z?meldPflichtHinweis(s,sp,z.meldezeit):'';
  var kl='meld-zelle'+(z?' an':'')+(!d.ok?' meld-falsch':((d.warn||pzh)?' meld-warn':''));
  var titel=!d.ok?d.grund+' — bitte Häkchen entfernen':$.grep([d.warn,pzh],Boolean).join(' · ');
  var sperr=!darfEdit||extern||(!d.ok&&!z);
  var h='<td class="'+kl+'" data-c="'+c+'"'+(titel?' title="'+esc(titel)+'"':'')+'>'
    +'<input type="checkbox" class="meld-hk" data-sid="'+s.id+'" data-c="'+c+'"'+(z?' checked':'')
    +((sperr&&!(z&&darfEdit))?' disabled':'')+' aria-label="'+label+'">';
  if(z){
    var fehlt=z.meldezeit&&!meldZeitOk(z.meldezeit);
    h+='<input type="text" class="i-ctl meld-zeit'+(fehlt?' i-feld-fehler':'')+'" data-sid="'+s.id+'" data-c="'+c+'"'
      +' value="'+esc(z.meldezeit||'')+'" placeholder="Zeit" inputmode="decimal" maxlength="12"'
      +(darfEdit&&!extern?'':' disabled')+' aria-label="Meldezeit '+label+'" data-no-save>';
  }
  return h+'</td>';
}

function meldWklHtml(){
  var strecken=(Meld.basis&&Meld.basis.strecken)||{};
  var n=(Meld.liste||[]).length, h='<div class="meld-wkl">';
  h+='<div class="meld-wkl-kopf"><strong>Wettkampfliste</strong> <span class="i-muted">'
    +(n?n+(n===1?' Wettkampf':' Wettkämpfe'):'noch leer')+' · gilt für alle Mannschaften dieses Wettkampfs</span>';
  var darfEdit=meldDarfEdit();
  if((Meld.darfListe||(darfEdit&&n))&&!Meld.wklOffen) h+=' <button type="button" class="i-btn i-btn-g i-btn-sm" id="meld-wkl-bearbeiten">'+(!n?'Anlegen':Meld.darfListe?'Bearbeiten':'Wettkämpfe wählen')+'</button>';
  var aus=meldOhneSet(), nAus=$.grep(Meld.liste||[],function(e){ return aus[meldNrNorm(e.nr)]; }).length;
  if(n&&!Meld.wklOffen) h+='<div class="i-lbl-hint">'+(nAus?'Diese Mannschaft startet in '+(n-nAus)+' von '+n+' Wettkämpfen.':'Diese Mannschaft startet in allen Wettkämpfen der Liste.')+'</div>';
  h+='</div>';
  if(!Meld.wklOffen){
    if(!n) h+='<div class="i-lbl-hint">Ohne Wettkampfliste gibt es keine Spalten zum Ankreuzen. '
      +(Meld.darfListe?'Lege die Wettkämpfe der Ausschreibung an (Nummer, Abschnitt, Strecke).':'Bitte jemanden mit Melderecht für diesen Wettkampf bitten, sie anzulegen.')+'</div>';
    return h+'</div>';
  }
  var zeilen=Meld.wklEntwurf||[];
  h+='<datalist id="meld-dl-strecke">';
  $.each(strecken,function(k,name){ h+='<option value="'+esc(name)+'"></option>'; });
  var nurWahl=!Meld.darfListe, mann=(Meld.kopf&&Meld.kopf.mannschaft_name)||'diese Mannschaft';
  h+='</datalist><div class="meld-wkl-wrap"><table class="meld-wkl-tab'+(nurWahl?' meld-wkl-nurwahl':'')+'"><thead><tr><th class="meld-wkl-wir" title="'+esc(mann)+' startet in diesem Wettkampf">Wir starten</th><th>Nr.</th><th>Abschnitt</th><th>Strecke</th>'
    +'<th>Staffel</th><th>Geschlecht</th><th>Jahrgänge</th><th></th></tr></thead><tbody>';
  $.each(zeilen,function(i,e){
    h+='<tr data-i="'+i+'">'
      +'<td class="meld-wkl-wir"><input type="checkbox" class="meld-wkl-f meld-wkl-wir-cb" data-f="wir"'+(e.wir===false?'':' checked')+' aria-label="'+esc(mann)+' startet in Wettkampf '+esc(e.nr||'')+'"></td>'
      +'<td><input type="text" class="i-ctl meld-wkl-f" data-f="nr" value="'+esc(e.nr||'')+'" maxlength="20" aria-label="Wettkampfnummer" data-no-save></td>'
      +'<td><input type="text" class="i-ctl meld-wkl-f" data-f="abschnitt" value="'+esc(e.abschnitt||'')+'" maxlength="20" aria-label="Abschnitt" data-no-save></td>'
      +'<td><input type="text" class="i-ctl meld-wkl-f" data-f="strecke" list="meld-dl-strecke" value="'+esc(meldStreckeAnzeige(e.strecke,strecken))+'" maxlength="60" placeholder="z. B. 50m Freistil" aria-label="Strecke" data-no-save></td>'
      +'<td><input type="checkbox" class="meld-wkl-f" data-f="ist_staffel"'+(+e.ist_staffel?' checked':'')+' aria-label="Staffel"></td>'
      +'<td><select class="i-ctl meld-wkl-f" data-f="geschlecht" aria-label="Geschlecht">'
      +$.map([['','alle'],['W','weiblich'],['M','männlich'],['D','divers'],['X','mixed']],function(o){ return '<option value="'+o[0]+'"'+((e.geschlecht||'')===o[0]?' selected':'')+'>'+o[1]+'</option>'; }).join('')
      +'</select></td>'
      +'<td class="meld-wkl-jg"><input type="text" class="i-ctl meld-wkl-f" data-f="jg_von" value="'+(+e.jg_von||'')+'" maxlength="4" inputmode="numeric" placeholder="von" aria-label="Jahrgang von (älterer)" data-no-save>'
      +'<input type="text" class="i-ctl meld-wkl-f" data-f="jg_bis" value="'+(+e.jg_bis||'')+'" maxlength="4" inputmode="numeric" placeholder="bis" aria-label="Jahrgang bis (jüngerer)" data-no-save></td>'
      +'<td>'+(nurWahl?'':'<button type="button" class="i-btn i-btn-r i-btn-sm meld-wkl-weg" aria-label="Zeile entfernen">×</button>')+'</td>'
      +'</tr>';
  });
  h+='</tbody></table></div><div class="meld-wkl-knoepfe">'
    +'<button type="button" class="i-btn i-btn-g i-btn-sm" id="meld-wkl-alle">Alle anhaken</button>'
    +'<button type="button" class="i-btn i-btn-g i-btn-sm" id="meld-wkl-keine">Keinen</button>';
  if(!nurWahl){
    h+='<button type="button" class="i-btn i-btn-g i-btn-sm" id="meld-wkl-plus">+ Wettkampf</button>';
    var ausMeldung=$.grep(Meld.spalten||[],function(sp){ return !sp.liste&&sp.nr; }).length;
    if(ausMeldung) h+='<button type="button" class="i-btn i-btn-g i-btn-sm" id="meld-wkl-uebernehmen">Aus dieser Meldung übernehmen ('+ausMeldung+')</button>';
  }
  h+='<span style="flex:1"></span><button type="button" class="i-btn i-btn-g i-btn-sm" id="meld-wkl-abbrechen">Abbrechen</button>'
    +'<button type="button" class="i-btn i-btn-p i-btn-sm" id="meld-wkl-speichern">'+(nurWahl?'Auswahl speichern':'Liste speichern')+'</button></div>'
    +'<div class="i-lbl-hint">„Wir starten" gilt nur für '+esc(mann)+': Nicht angehakte Wettkämpfe verschwinden aus dem Raster, schon gemeldete Starts bleiben sichtbar.'
    +(nurWahl?' Die Liste selbst darf hier nur ändern, wer für eine der Mannschaften dieses Wettkampfs melden darf.':' Jahrgänge: der ältere zuerst, z. B. 2010 bis 2014. Leer heisst: alle. Geschlecht und Jahrgänge einer von Hand angelegten Liste sind nur Information — geprüft wird nur mit einer DSV7-Ausschreibung.')+'</div>';
  return h+'</div>';
}

function meldMeldeschlussHtml(){
  var ms=Meld.kopf&&Meld.kopf.meldeschluss;
  if(!ms||!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(ms)) return '';
  var jetzt=new Date(), t=new Date(ms.replace(' ','T'));
  if(jetzt>t) return '<div class="i-notice i-notice-a">Meldeschluss war am '+esc(wkDsv7ZeitText(ms))+' Uhr. Eine Meldung danach nimmt der Ausrichter höchstens nach Absprache an.</div>';
  return '<div class="i-lbl-hint" style="margin-bottom:8px">Meldeschluss: '+esc(wkDsv7ZeitText(ms))+' Uhr</div>';
}

function meldHinweiseHtml(){
  var h=Meld.hinweise||{}, out='';
  var liste=function(a){ return esc(a.slice(0,6).join('; '))+(a.length>6?' … (+'+(a.length-6)+')':''); };
  if(h.abweichend&&h.abweichend.length) out+='<div class="i-notice i-notice-a">'+h.abweichend.length+(h.abweichend.length===1?' Start weicht':' Starts weichen')
    +' von der Wettkampfliste ab (Abschnitt oder Strecke). Beim Speichern gelten die Angaben der Liste: '+liste(h.abweichend)+'</div>';
  if(h.doppelt&&h.doppelt.length) out+='<div class="i-notice i-notice-a">Doppelt gemeldet und zusammengeführt (wird beim Speichern übernommen): '+liste(h.doppelt)+'</div>';
  if(h.art&&h.art.length) out+='<div class="i-notice i-notice-r">Passt nicht zur Wettkampfliste — so lässt sich die Meldung nicht speichern, bitte die Häkchen in der markierten Spalte entfernen: '+liste(h.art)+'</div>';
  var weg=$.map(h.weg||{},function(n){ return n; });
  if(weg.length) out+='<div class="i-notice i-notice-a">Nicht mehr in der Mannschaft — ihre Starts werden beim Speichern entfernt: '+liste(weg)+'</div>';
  return out;
}

function meldTabelle(schonGelesen){
  if(Meld.wklOffen&&Meld.wklEntwurf&&!schonGelesen) meldWklEntwurfLesen();
  meldSchritt('tab');
  $('#meld-tab-titel').text(meldTitel());
  var darfEdit=meldDarfEdit();
  var strecken=(Meld.basis&&Meld.basis.strecken)||{};
  var stichtag=meldStichtag();
  var f=Meld.filter=Meld.filter||{abschnitt:'',suche:''};
  var spalten=Meld.spalten||[];

  var abschnitte=[];
  $.each(spalten,function(i,sp){ if(sp.abschnitt&&$.inArray(sp.abschnitt,abschnitte)<0) abschnitte.push(sp.abschnitt); });
  if(f.abschnitt&&$.inArray(f.abschnitt,abschnitte)<0) f.abschnitt='';
  var aus=meldOhneSet(), ausgeblendet=0;
  var sichtbar=$.map(spalten,function(sp,i){
    if(sp.liste&&aus[meldNrNorm(sp.nr)]&&!f.alle&&!$.grep(Meld.zeilen,function(z){ return z.c===i; }).length){ ausgeblendet++; return null; }
    return (!f.abschnitt||sp.abschnitt===f.abschnitt||!sp.abschnitt)?i:null;
  });
  var einzel=$.grep(sichtbar,function(i){ return !spalten[i].ist_staffel; });
  var staffel=$.grep(sichtbar,function(i){ return spalten[i].ist_staffel; });

  var h=meldFreigabeHinweis()+meldMeldeschlussHtml()+meldWklHtml()+meldHinweiseHtml()+meldGeschlechtHinweis(darfEdit);
  if(!spalten.length){ $('#meld-tab-inhalt').html(h); $('#meld-tab-inhalt .meld-wkl-nurwahl .meld-wkl-f').not('.meld-wkl-wir-cb').prop('disabled',true); meldSumme(); return; }

  h+='<div class="meld-filter">';
  if(abschnitte.length>1){
    h+='<select class="i-ctl" id="meld-f-abschnitt" aria-label="Abschnitt"><option value="">Alle Abschnitte</option>';
    $.each(abschnitte,function(i,a){ h+='<option value="'+esc(a)+'"'+(f.abschnitt===a?' selected':'')+'>Abschnitt '+esc(a)+'</option>'; });
    h+='</select>';
  }
  h+='<input type="search" class="i-ctl" id="meld-f-suche" placeholder="Schwimmer suchen…" value="'+esc(f.suche)+'" aria-label="Schwimmer suchen" data-no-save>';
  if(ausgeblendet||f.alle) h+='<label class="meld-f-alle"><input type="checkbox" id="meld-f-alle"'+(f.alle?' checked':'')+'> Alle Wettkämpfe zeigen'
    +(ausgeblendet?' <span class="i-muted">('+ausgeblendet+' nicht angehakt)</span>':'')+'</label>';
  h+='</div>';

  var kopfSp=function(i){
    var sp=spalten[i], unter=[];
    if(sp.abschnitt) unter.push('Abschn. '+sp.abschnitt);
    if(sp.geschlecht==='W') unter.push('w'); else if(sp.geschlecht==='M') unter.push('m'); else if(sp.geschlecht==='D') unter.push('divers'); else if(sp.geschlecht==='X') unter.push('mixed');
    if(sp.jg_von||sp.jg_bis) unter.push(meldJgText(sp));
    return '<th class="meld-sp'+(sp.liste?'':' meld-sp-x')+'" data-c="'+i+'" scope="col">'
      +'<div class="meld-sp-nr">'+(sp.nr?'Nr. '+esc(sp.nr):'ohne Nr.')+'</div>'
      +'<div class="meld-sp-str">'+esc(meldStreckeAnzeige(sp.strecke,strecken)||'–')+'</div>'
      +(unter.length?'<div class="meld-sp-ab">'+esc(unter.join(' · '))+'</div>':'')
      +(sp.liste?'':'<div class="meld-sp-hinweis">nicht in der Liste</div>')
      +(sp.liste&&aus[meldNrNorm(sp.nr)]?'<div class="meld-sp-hinweis">nicht angehakt</div>':'')+'</th>';
  };

  var such=(f.suche||'').toLowerCase().trim();
  var absListe=meldDsv7Abschnitte();
  var leute=$.map(Meld.schwimmer||[],function(s){ return s; });
  $.each(Meld.hinweise&&Meld.hinweise.weg||{},function(sid,name){
    var z0=$.grep(Meld.zeilen,function(z){ return !z.ist_staffel&&String(z.schwimmer_id)===String(sid); })[0]||{};
    leute.push({id:parseInt(sid,10), name:name, jahrgang:z0.jahrgang||'', geschlecht:'', extern:true});
  });

  h+='<div class="meld-raster-wrap"><table class="meld-raster"><thead><tr>'
    +'<th class="meld-r-name" scope="col">Schwimmer/in</th><th class="meld-r-attest" scope="col">Attest bis</th>';
  $.each(einzel.concat(staffel),function(_,i){ h+=kopfSp(i); });
  h+='</tr></thead><tbody>';
  var gezeigt=0;
  $.each(leute,function(_,s){
    if(such&&String(s.name||'').toLowerCase().indexOf(such)<0) return;
    gezeigt++;
    var att=s.extern?'':(Meld.attest[s.id]||'');
    h+='<tr data-sid="'+s.id+'"'+(s.extern?' class="meld-r-extern"':'')+'>'
      +'<th class="meld-r-name" scope="row"><div class="meld-r-n">'+esc(s.name||'')+'</div><div class="meld-r-jg">'
      +(s.jahrgang?'Jg. '+esc(String(s.jahrgang)):'Jg. unbekannt')
      +(s.geschlecht==='W'?' · w':s.geschlecht==='M'?' · m':s.geschlecht==='D'?' · d':'')
      +(s.extern?' · nicht mehr in der Mannschaft':'')
      +(s.dsv_id_fehlt?' · <span class="meld-r-warn" title="Ohne DSV-ID nimmt der Ausrichter die Meldung meist nicht an.">ohne DSV-ID</span>':'')+'</div>'
      +(s.dsv_id_fehlt&&!s.extern&&darfEdit?'<div class="meld-r-dsv"><input type="text" class="i-ctl meld-dsv" data-sid="'+s.id+'" inputmode="numeric" maxlength="6" placeholder="DSV-ID" aria-label="DSV-ID von '+esc(s.name||'')+' eintragen" data-no-save>'
        +'<button type="button" class="i-btn i-btn-g i-btn-sm meld-dsv-ok" data-sid="'+s.id+'">OK</button></div>':'')
      +(absListe.length&&!s.extern?'<div class="meld-r-abs" role="group" aria-label="Abschnitte, in denen '+esc(s.name||'')+' startet">'+$.map(absListe,function(a){
          var an=meldStartetIn(s.id,a);
          return '<button type="button" class="meld-abs'+(an?' an':'')+'" data-sid="'+s.id+'" data-a="'+esc(a)+'" aria-pressed="'+(an?'true':'false')+'"'
            +' title="Abschnitt '+esc(a)+': '+(an?'startet':'startet nicht')+'"'+(darfEdit?'':' disabled')+'>'+esc(a)+'</button>';
        }).join('')+'</div>':'')
      +(!s.extern&&!s.geschlecht?'<div class="meld-r-g"><select class="i-ctl meld-g" data-sid="'+s.id+'" aria-label="Geschlecht von '+esc(s.name||'')+' eintragen"'+(darfEdit?'':' disabled')+' data-no-save>'
        +'<option value="">Geschlecht fehlt …</option><option value="W">weiblich</option><option value="M">männlich</option><option value="D">divers</option></select></div>':'')+'</th>'
      +'<td class="meld-r-attest">'+(s.extern?'<span class="i-muted">–</span>'
        :'<input type="date" class="i-ctl meld-attest meld-r-att'+meldAttestKlasse(att,stichtag)+'" data-sid="'+s.id+'" value="'+esc(att)+'" title="'+esc(meldAttestHinweis(att,stichtag))+'" aria-label="Attest gültig bis, '+esc(s.name||'')+'"'+(darfEdit?'':' disabled')+' data-no-save>')+'</td>';
    $.each(einzel,function(_,i){ h+=meldZelleHtml(s,spalten[i],i,darfEdit); });
    $.each(staffel,function(){ h+='<td class="meld-zelle meld-leer"></td>'; });
    h+='</tr>';
  });
  if(!gezeigt) h+='<tr><td colspan="'+(2+einzel.length+staffel.length)+'" class="i-muted">'+(such?'Kein Schwimmer gefunden.':'Diese Mannschaft hat keine Schwimmer.')+'</td></tr>';
  if(staffel.length){
    h+='<tr class="meld-r-staffel"><th class="meld-r-name" scope="row"><div class="meld-r-n">Staffeln</div><div class="meld-r-jg">Anzahl je Wettkampf</div></th><td class="meld-r-attest"></td>';
    $.each(einzel,function(){ h+='<td class="meld-zelle meld-leer"></td>'; });
    $.each(staffel,function(_,i){
      h+='<td class="meld-zelle"><input type="number" class="i-ctl meld-st-anz" data-c="'+i+'" min="0" max="20" value="'+meldStaffelAnzahl(i)+'"'
        +(darfEdit?'':' disabled')+' aria-label="Anzahl Staffeln, '+esc(meldSpalteKurz(spalten[i]))+'" data-no-save>'+meldStaffelHtml(i,darfEdit)+'</td>';
    });
    h+='</tr>';
  }
  h+='</tbody></table></div>'
    +'<div class="i-lbl-hint" style="margin-top:10px">Häkchen setzen = Start melden. Meldezeit freiwillig, '
    +'Meldezeit im DSV-Format Stunden:Minuten:Sekunden,Hundertstel — z. B. 00:01:02,45 (tippen geht auch kurz: 1:02,45 oder 32,1 — wird umgestellt). „–" heisst: passt nicht (Geschlecht oder Jahrgang). '
    +'„Attest bis" kommt aus den Stammdaten und gilt geändert nur für diese Meldung.'
    +(absListe.length?' Die Knöpfe beim Namen sind die Abschnitte: blau = startet. Wer einen Abschnitt nicht schwimmt, lässt sich dort nicht melden.':'')
    +($.grep(spalten,function(sp){ return sp.liste&&!sp.dsv7; }).length?' Wettkämpfe aus einer von Hand angelegten Liste werden nicht geprüft (Geschlecht, Jahrgang) — das geht nur mit einer DSV-Ausschreibung (DSV7 oder DSV8).':'')+'</div>';
  var $box=$('#meld-tab-inhalt'), $alt=$box.find('.meld-raster-wrap'), links=$alt.scrollLeft()||0, oben=$alt.scrollTop()||0;
  $box.html(h);
  $box.find('.meld-raster-wrap').scrollTop(oben);
  $box.find('.meld-wkl-nurwahl .meld-wkl-f').not('.meld-wkl-wir-cb').prop('disabled',true);
  $box.find('.meld-raster-wrap').scrollLeft(links);
  meldSumme();
  if(Meld.fokus) meldFokusPassen();
}

/* ── 9.44.0: Fokus — die Tabelle bildschirmfüllend und so verkleinert, dass
   alles ohne Scrollen sichtbar ist. Knopf „Fokus“, Esc oder erneuter Klick
   beendet. Darunter liegt nichts Neues: dieselbe Tabelle, dieselben Häkchen.
   Ist die Tabelle so groß, dass sie unter 40 % schrumpfen müsste, bleibt sie
   lesbar bei 40 % und lässt sich dann im Fokus scrollen. */
var MELD_FOKUS_MIN=0.4;
function meldFokus(an){
  Meld.fokus=!!an;
  $('#meld-karte-tab').toggleClass('meld-fokus',Meld.fokus);
  $('html').toggleClass('meld-fokus-an',Meld.fokus);
  $('#meld-tab-fokus').text(Meld.fokus?'Fokus beenden':'Fokus').attr('aria-pressed',Meld.fokus?'true':'false')
    .toggleClass('i-btn-p',Meld.fokus).toggleClass('i-btn-g',!Meld.fokus);
  Meld.fokusZoom=null;   // beim Öffnen: alles zeigen
  if(Meld.fokus) meldFokusPassen();
  else { $('#meld-tab-inhalt .meld-raster').css('zoom',''); $('#meld-tab-inhalt .meld-raster-wrap').css('max-height',''); }
}
function meldFokusPassen(){
  var $w=$('#meld-tab-inhalt .meld-raster-wrap'), $t=$w.find('.meld-raster');
  if(!$w.length||!$t.length) return;
  $t.css('zoom',1); $w.css('max-height','');
  var platzB=$w[0].clientWidth, platzH=Math.max(120,window.innerHeight-$w[0].getBoundingClientRect().top-12);
  $w.css('max-height',platzH+'px');   // nie über den Bildschirm hinaus — sonst scrollt man doch wieder
  var b=$t[0].scrollWidth, h=$t[0].scrollHeight;
  var s=Math.min(1,platzB/Math.max(1,b),platzH/Math.max(1,h));
  s=Math.max(MELD_FOKUS_MIN,Math.floor(s*100)/100);
  Meld.fokusGanz=s;
  // Von Hand gezoomt (falls es zu klein wird): dieser Wert gilt, gescrollt wird dann im Fokus
  if(Meld.fokusZoom) s=Meld.fokusZoom;
  $t.css('zoom',s);
  $w.toggleClass('meld-fokus-voll',!Meld.fokusZoom&&(b*s<=platzB+1&&h*s<=platzH+1));
  $('#meld-zoom-wert').text(Math.round(s*100)+' %');
  $('#meld-zoom-ganz').prop('disabled',!Meld.fokusZoom);
  $('#meld-zoom-aus').prop('disabled',s<=MELD_FOKUS_ZOOM[0]+0.001);
  $('#meld-zoom-ein').prop('disabled',s>=MELD_FOKUS_ZOOM[MELD_FOKUS_ZOOM.length-1]-0.001);
}
var MELD_FOKUS_ZOOM=[0.3,0.4,0.5,0.6,0.7,0.8,0.9,1,1.15,1.3,1.5,1.75,2];
function meldFokusZoom(richtung){
  if(!Meld.fokus) return;
  var akt=Meld.fokusZoom||Meld.fokusGanz||1, neu=akt;
  if(richtung>0){ neu=MELD_FOKUS_ZOOM[MELD_FOKUS_ZOOM.length-1]; $.each(MELD_FOKUS_ZOOM,function(i,z){ if(z>akt+0.001){ neu=z; return false; } }); }
  else { neu=MELD_FOKUS_ZOOM[0]; $.each(MELD_FOKUS_ZOOM.slice().reverse(),function(i,z){ if(z<akt-0.001){ neu=z; return false; } }); }
  Meld.fokusZoom=neu;
  meldFokusPassen();
}
$(document).on('click','#meld-zoom-ein',function(){ meldFokusZoom(1); });
$(document).on('click','#meld-zoom-aus',function(){ meldFokusZoom(-1); });
$(document).on('click','#meld-zoom-ganz',function(){ Meld.fokusZoom=null; meldFokusPassen(); });
$(document).on('click','#meld-tab-fokus',function(){ meldFokus(!Meld.fokus); });
$(window).on('resize',function(){ if(Meld.fokus) meldFokusPassen(); });
$(document).on('keydown',function(e){
  if(!Meld.fokus) return;
  if($('#meld-export-popup,#meld-auf-popup,.i-ov.open').length) return;   // erst das offene Fenster
  if(e.key==='Escape'){ meldFokus(false); return; }
  // + / − / 0 zoomen, aber nicht beim Tippen in ein Feld
  if($(e.target).is('input,textarea,select')||e.ctrlKey||e.metaKey||e.altKey) return;
  if(e.key==='+'){ e.preventDefault(); meldFokusZoom(1); }
  else if(e.key==='-'){ e.preventDefault(); meldFokusZoom(-1); }
  else if(e.key==='0'){ e.preventDefault(); Meld.fokusZoom=null; meldFokusPassen(); }
});

/* ── Raster bedienen ── */
$(document).on('change','#meld-f-abschnitt',function(){ Meld.filter.abschnitt=$(this).val(); meldTabelle(); });
$(document).on('change','#meld-f-alle',function(){ Meld.filter.alle=this.checked; meldTabelle(); });
$(document).on('click','.meld-abs',function(){
  var sid=String($(this).data('sid')), a=String($(this).data('a'));
  Meld.aus=Meld.aus||{};
  var l=Meld.aus[sid]||[];
  if($.inArray(a,l)<0) l.push(a); else l=$.grep(l,function(x){ return x!==a; });
  if(l.length) Meld.aus[sid]=l; else delete Meld.aus[sid];
  meldTabelle();
  $('#meld-tab-inhalt .meld-abs[data-sid="'+sid+'"][data-a="'+a.replace(/"/g,'\\"')+'"]').trigger('focus');
});
function meldOhneSet(){ var m={}; $.each(Meld.ohne||[],function(i,n){ m[meldNrNorm(n)]=1; }); return m; }
$(document).on('input','#meld-f-suche',function(){
  Meld.filter.suche=$(this).val();
  var such=Meld.filter.suche.toLowerCase().trim();
  $('#meld-tab-inhalt .meld-raster tbody tr[data-sid]').each(function(){
    var n=$(this).find('.meld-r-n').text().toLowerCase();
    $(this).toggle(!such||n.indexOf(such)>=0);
  });
});

/* 9.38.0: Geschlecht fehlt → Hinweis, Eintragen direkt in der Tabelle,
   Trainer der Mannschaft per Benachrichtigung auffordern. */
function meldGeschlechtHinweis(darfEdit){
  var ohne=$.grep(Meld.schwimmer||[],function(s){ return !s.geschlecht; });
  if(!ohne.length) return '';
  return '<div class="i-notice i-notice-a meld-g-hinweis" role="status"><strong>'+ohne.length+' Schwimmer/in'+(ohne.length===1?'':'nen')+' ohne Geschlecht</strong> — '
    +'diese lassen sich erst melden, wenn es eingetragen ist (links beim Namen auswählen)'
    +(darfEdit?' <button type="button" class="i-btn i-btn-g i-btn-sm" id="meld-g-auffordern">Trainer auffordern</button>':'')+'</div>';
}
$(document).on('change','.meld-g',function(){
  var $s=$(this), sid=parseInt($s.data('sid'),10)||0, g=$s.val();
  if(!g) return;
  var s=meldSchwimmer(sid), name=s?s.name:'';
  if(!window.confirm('Geschlecht für '+name+' auf „'+$s.find('option:selected').text()+'“ setzen? Ändern geht danach nur in der Personenverwaltung.')){ $s.val(''); return; }
  $s.prop('disabled',true);
  ajax('lsv07i_meld_geschlecht',{mannschaft_id:parseInt(Meld.kopf.mannschaft_id,10)||0, schwimmer_id:sid, geschlecht:g}).done(function(r){
    if(r&&r.success){ if(s) s.geschlecht=r.data.geschlecht; toast('Geschlecht gespeichert.'); meldTabelle(); }
    else { $s.prop('disabled',false).val(''); toast((r&&r.data&&r.data.message)||'Fehler.','err'); }
  }).fail(function(){ $s.prop('disabled',false).val(''); toast('Verbindung fehlgeschlagen.','err'); });
});
$(document).on('click','.meld-dsv-ok',function(){
  var sid=parseInt($(this).data('sid'),10)||0, $i=$('.meld-dsv[data-sid="'+sid+'"]'), v=$.trim($i.val()||'').replace(/\s+/g,'');
  if(!/^[1-9]\d{5}$/.test(v)){ feldFehler('Die DSV-ID hat sechs Ziffern (z. B. 123456).',$i); return; }
  var s=meldSchwimmer(sid), $b=$(this).beschaeftigt('…');
  ajax('lsv07i_meld_dsv_id',{mannschaft_id:parseInt(Meld.kopf.mannschaft_id,10)||0, schwimmer_id:sid, dsv_id:v}).done(function(r){
    if(r&&r.success){ if(s){ s.dsv_id_fehlt=false; s.dsv_id=r.data.dsv_id; } toast('DSV-ID gespeichert.'); meldTabelle(); }
    else { $b.frei('OK'); toast((r&&r.data&&r.data.message)||'Fehler.','err'); }
  }).fail(function(xhr){ $b.frei('OK'); toast(errMsg(xhr),'err'); });
});
$(document).on('keydown','.meld-dsv',function(e){ if(e.key==='Enter'){ e.preventDefault(); $('.meld-dsv-ok[data-sid="'+$(this).data('sid')+'"]').trigger('click'); } });
$(document).on('click','#meld-g-auffordern',function(){
  var $b=$(this);
  if(!window.confirm('Die Trainer dieser Mannschaft bekommen eine Benachrichtigung mit den Namen der Schwimmer ohne Geschlecht. Senden?')) return;
  $b.prop('disabled',true);
  ajax('lsv07i_meld_geschlecht_aufforderung',{mannschaft_id:parseInt(Meld.kopf.mannschaft_id,10)||0}).done(function(r){
    $b.prop('disabled',false);
    toast((r&&r.data&&r.data.message)||(r&&r.success?'Gesendet.':'Fehler.'),r&&r.success?'':'err');
  }).fail(function(){ $b.prop('disabled',false); toast('Verbindung fehlgeschlagen.','err'); });
});
/* Meldezeit vorschlagen: Bestzeit aus dem internen Bereich (gleiche
   Bahnlänge wie die Ausschreibung, sonst die schnellste). */
function meldBestzeit(s,strecke){
  var b=s&&s.bestzeiten&&s.bestzeiten[strecke];
  if(!b) return '';
  if(Meld.bahn&&b[Meld.bahn]) return b[Meld.bahn];
  var best='', hs=0;
  $.each(b,function(k,t){ var x=meldZeitHs(t); if(x&&(!hs||x<hs)){ hs=x; best=t; } });
  return best;
}

function meldSchwimmer(sid){
  return $.grep(Meld.schwimmer||[],function(s){ return s.id===sid; })[0]||null;
}

$(document).on('change','.meld-hk',function(){
  var sid=parseInt($(this).data('sid'),10)||0, c=parseInt($(this).data('c'),10), sp=(Meld.spalten||[])[c];
  if(!sp) return;
  var s=meldSchwimmer(sid);
  if(this.checked){
    if(!s||!meldDarf(s,sp).ok){ this.checked=false; return; }
    if(!meldStart(sid,c)) Meld.zeilen.push({schwimmer_id:sid, name:s.name, jahrgang:s.jahrgang,
      abschnitt:sp.abschnitt, wettkampf_nr:sp.nr, strecke:sp.strecke, meldezeit:meldZeitAnz(meldBestzeit(s,sp.strecke)), attest_bis:Meld.attest[sid]||'', c:c});
  } else {
    Meld.zeilen=$.grep(Meld.zeilen,function(z){ return !(!z.ist_staffel&&z.schwimmer_id===sid&&z.c===c); });
  }
  var $td=$(this).closest('td');
  var person=s||{id:sid,name:'',jahrgang:'',extern:true};
  $td.replaceWith(meldZelleHtml(person,sp,c,meldDarfEdit()));
  if(this.checked) $('#meld-tab-inhalt .meld-zeit[data-sid="'+sid+'"][data-c="'+c+'"]').trigger('focus');
  else $('#meld-tab-inhalt .meld-hk[data-sid="'+sid+'"][data-c="'+c+'"]').trigger('focus');
  meldSumme();
});

$(document).on('input change','.meld-zeit',function(e){
  var z=meldStart(parseInt($(this).data('sid'),10)||0,parseInt($(this).data('c'),10));
  if(!z) return;
  z.meldezeit=$.trim($(this).val());
  if(e&&e.type==='change'&&meldZeitOk(z.meldezeit)&&z.meldezeit){ z.meldezeit=meldZeitAnz(z.meldezeit); $(this).val(z.meldezeit); }
  $(this).toggleClass('i-feld-fehler',!!z.meldezeit&&!meldZeitOk(z.meldezeit));
  // Pflichtzeit gleich mitprüfen — ohne das Feld neu zu zeichnen
  var sp=(Meld.spalten||[])[z.c], s=meldSchwimmer(z.schwimmer_id);
  if(sp&&s){
    var d=meldDarf(s,sp), pzh=meldPflichtHinweis(s,sp,z.meldezeit), $td=$(this).closest('td');
    $td.toggleClass('meld-warn',d.ok&&!!(d.warn||pzh)).attr('title',d.ok?$.grep([d.warn,pzh],Boolean).join(' · '):$td.attr('title'));
  }
});

$(document).on('change','.meld-r-att',function(){
  var sid=parseInt($(this).data('sid'),10)||0, wert=$(this).val()||'', st=meldStichtag();
  Meld.attest[sid]=wert;
  $.each(Meld.zeilen,function(i,z){ if(!z.ist_staffel&&z.schwimmer_id===sid) z.attest_bis=wert; });
  $(this).removeClass('fehlt abgelaufen').addClass(meldAttestKlasse(wert,st).trim()).attr('title',meldAttestHinweis(wert,st));
});

$(document).on('input change','.meld-st-anz',function(e){
  var c=parseInt($(this).data('c'),10), sp=(Meld.spalten||[])[c];
  if(!sp) return;
  var soll=Math.max(0,Math.min(20,parseInt($(this).val(),10)||0)), ist=meldStaffelAnzahl(c);
  for(;ist<soll;ist++) Meld.zeilen.push({ist_staffel:true, schwimmer_id:0, name:'', jahrgang:'',
    abschnitt:sp.abschnitt, wettkampf_nr:sp.nr, strecke:sp.strecke, meldezeit:'', attest_bis:'', aufstellung:[], c:c});
  if(ist>soll){
    var weg=ist-soll;
    for(var i=Meld.zeilen.length-1;i>=0&&weg>0;i--){ if(Meld.zeilen[i].ist_staffel&&Meld.zeilen[i].c===c){ Meld.zeilen.splice(i,1); weg--; } }
  }
  meldSumme();
  if(e&&e.type==='change'){ var cc=c; meldTabelle(); $('#meld-tab-inhalt .meld-st-anz[data-c="'+cc+'"]').trigger('focus'); }
});

/* ── 9.40.3: Staffeln — Meldezeit und (freiwillig) Aufstellung je Mannschaft ── */
function meldAufLesen(v){
  if($.isArray(v)) return $.map(v,function(x){ return parseInt(x,10)||0; });
  try{ var a=JSON.parse(v||'[]'); return $.isArray(a)?$.map(a,function(x){ return parseInt(x,10)||0; }):[]; }catch(e){ return []; }
}
function meldStaffelAnz(sp){ var m=/^\s*(\d+)\s*[x×]/i.exec(String(sp&&sp.strecke||'')); return m?Math.max(2,Math.min(10,parseInt(m[1],10))):4; }
/* 9.43.0: Staffel-Nummer über alle Mannschaften des Wettkampfs — nur eine
   „1. Mannschaft“; Staffeln anderer Mannschaften, die in der Liste davor
   stehen, zählen mit. */
/* 9.46.0: feste Nummern — gespeicherte Staffeln zeigen ihre Nummer, neue die
   nächste freie (Nummern anderer Mannschaften im selben Wettkampf zählen
   als belegt). Vergeben wird beim Speichern auf dem Server, genauso. */
function meldStaffelNummern(nr){
  var k=String(nr||'').replace(/\s+/g,'').toLowerCase(), belegt={}, out=[];
  $.each((Meld.stBelegt||{})[k]||[],function(_,n){ belegt[parseInt(n,10)]=true; });
  var teams=$.grep(Meld.zeilen||[],function(z){ return z.ist_staffel&&String(z.wettkampf_nr||'').replace(/\s+/g,'').toLowerCase()===k; });
  $.each(teams,function(_,z){ var n=parseInt(z.staffel_nr,10)||0; if(n&&!belegt[n]){ belegt[n]=true; out.push(n); } else out.push(0); });
  $.each(out,function(i,n){ if(n) return; var f=1; while(belegt[f]) f++; belegt[f]=true; out[i]=f; });
  return out;
}
function meldStaffelTeams(c){ return $.grep(Meld.zeilen,function(z){ return z.ist_staffel&&z.c===c; }); }
function meldStaffelHtml(c,darfEdit){
  var sp=(Meld.spalten||[])[c], n=meldStaffelAnz(sp), h='';
  $.each(meldStaffelTeams(c),function(k,z){
    var a=z.aufstellung||[], voll=$.grep(a,function(x){ return x>0; }).length;
    var namen=$.map(a,function(sid){ var s=sid?meldSchwimmer(sid):null; return s?esc(s.nachname||s.name):null; }).join(', ');
    var nrM=meldStaffelNummern(sp&&sp.nr)[k]||k+1;
    h+='<div class="meld-st-team"><span class="meld-st-nr">'+nrM+'.</span>'
      +'<input type="text" class="i-ctl meld-st-zeit" data-c="'+c+'" data-k="'+k+'" value="'+esc(z.meldezeit||'')+'" placeholder="Zeit" inputmode="decimal" maxlength="12"'+(darfEdit?'':' disabled')+' aria-label="Meldezeit '+nrM+'. Mannschaft" data-no-save>'
      +'<button type="button" class="i-btn i-btn-g i-btn-sm meld-st-auf" data-c="'+c+'" data-k="'+k+'"'+(darfEdit?'':' disabled')+' title="'+(namen?esc(namen.replace(/&amp;/g,'&')):'Aufstellung (freiwillig)')+'">Aufstellung '+voll+'/'+n+'</button>'
      +(namen?'<div class="meld-st-namen">'+namen+'</div>':'')+'</div>';
  });
  return h;
}
$(document).on('input change','.meld-st-zeit',function(e){
  var z=meldStaffelTeams(parseInt($(this).data('c'),10))[parseInt($(this).data('k'),10)];
  if(!z) return;
  z.meldezeit=$.trim($(this).val());
  if(e.type==='change'&&z.meldezeit&&meldZeitOk(z.meldezeit)){ z.meldezeit=meldZeitAnz(z.meldezeit); $(this).val(z.meldezeit); }
  $(this).toggleClass('i-feld-fehler',!!z.meldezeit&&!meldZeitOk(z.meldezeit));
});
$(document).on('click','.meld-st-auf',function(){
  var c=parseInt($(this).data('c'),10), k=parseInt($(this).data('k'),10), sp=(Meld.spalten||[])[c], z=meldStaffelTeams(c)[k];
  if(!sp||!z) return;
  var n=meldStaffelAnz(sp), a=z.aufstellung||[], g=sp.geschlecht;
  var leute=$.grep(Meld.schwimmer||[],function(s){ return !(g==='M'||g==='W')||!s.geschlecht||s.geschlecht===g||s.geschlecht==='D'; });
  var opt=function(sel){ return '<option value="0">— offen —</option>'+$.map(leute,function(s){ return '<option value="'+s.id+'"'+(s.id===sel?' selected':'')+'>'+esc((s.nachname||'')+', '+(s.vorname||s.name||''))+(s.jahrgang?' ('+s.jahrgang+')':'')+(s.geschlecht?' '+s.geschlecht.toLowerCase():'')+'</option>'; }).join(''); };
  var h='<div id="meld-auf-popup" class="i-ov open" style="z-index:100000"><div class="i-modal" style="max-width:460px"><div style="padding:16px">'
    +'<div style="font-weight:600;margin-bottom:4px">Aufstellung — '+(k+1)+'. Mannschaft</div>'
    +'<div class="i-muted" style="font-size:12px;margin-bottom:10px">Nr. '+esc(sp.nr)+' · '+esc(meldSpalteKurz(sp))+(g==='M'?' · männlich':g==='W'?' · weiblich':g==='X'?' · mixed':'')+' — freiwillig, kann offen bleiben.</div>';
  for(var i=0;i<n;i++) h+='<label class="mexp-feld" style="margin-bottom:6px"><span>Position '+(i+1)+'</span><select class="i-ctl meld-auf-pos" data-i="'+i+'">'+opt(a[i]||0)+'</select></label>';
  h+='<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:10px"><button class="i-btn i-btn-g" id="meld-auf-zu">Abbrechen</button><button class="i-btn i-btn-p" id="meld-auf-ok" data-c="'+c+'" data-k="'+k+'">Übernehmen</button></div></div></div></div>';
  $('#meld-auf-popup').remove(); ($('#lsv07i-root').length?$('#lsv07i-root'):$('body')).append(h);
});
$(document).on('click','#meld-auf-zu',function(){ $('#meld-auf-popup').remove(); });
$(document).on('click','#meld-auf-ok',function(){
  var c=parseInt($(this).data('c'),10), k=parseInt($(this).data('k'),10), z=meldStaffelTeams(c)[k];
  var a=$('#meld-auf-popup .meld-auf-pos').map(function(){ return parseInt($(this).val(),10)||0; }).get();
  var ohne0=$.grep(a,function(x){ return x>0; });
  if(ohne0.length!==$.unique(ohne0.slice()).length){ toast('Ein Schwimmer steht zweimal in derselben Staffel.','err'); return; }
  while(a.length&&!a[a.length-1]) a.pop();
  if(z) z.aufstellung=a;
  $('#meld-auf-popup').remove(); meldTabelle();
});

/* ── Wettkampfliste bearbeiten ── */
function meldWklEntwurfLesen(){
  var strecken=(Meld.basis&&Meld.basis.strecken)||{};
  $('#meld-tab-inhalt .meld-wkl-tab tbody tr').each(function(){
    var i=parseInt($(this).data('i'),10), e=Meld.wklEntwurf[i]; if(!e) return;
    $(this).find('.meld-wkl-f').each(function(){
      var feld=$(this).data('f');
      e[feld]=feld==='ist_staffel'?(this.checked?1:0):feld==='wir'?this.checked:$.trim($(this).val());
    });
    e.strecke=meldStreckeWert(e.strecke,strecken);
  });
}
function meldWklLeer(nr,abschnitt){ return {nr:nr||'',abschnitt:abschnitt||'',strecke:'',ist_staffel:0,geschlecht:'',jg_von:0,jg_bis:0,wir:true}; }
// Noch leere Liste bei einer älteren Meldung: gleich deren Wettkämpfe vorschlagen.
function meldWklAusMeldung(entwurf){
  var da={};
  $.each(entwurf,function(i,e){ da[meldNrNorm(e.nr)]=1; });
  $.each(Meld.spalten||[],function(i,sp){
    if(sp.liste||!sp.nr||da[meldNrNorm(sp.nr)]) return;
    da[meldNrNorm(sp.nr)]=1;
    entwurf.push({nr:sp.nr,abschnitt:sp.abschnitt,strecke:sp.strecke,ist_staffel:sp.ist_staffel?1:0,geschlecht:'',jg_von:0,jg_bis:0,wir:true});
  });
  return entwurf;
}
$(document).on('click','#meld-wkl-bearbeiten',function(){
  var aus=meldOhneSet();
  Meld.wklEntwurf=$.map(Meld.liste||[],function(e){ return $.extend({},e,{wir:!aus[meldNrNorm(e.nr)]}); });
  if(!Meld.wklEntwurf.length) meldWklAusMeldung(Meld.wklEntwurf);
  if(!Meld.wklEntwurf.length) Meld.wklEntwurf.push(meldWklLeer('1','1'));
  Meld.wklOffen=true; meldTabelle(true);
  $('#meld-tab-inhalt .meld-wkl-f[data-f="strecke"]').first().trigger('focus');
});
$(document).on('click','#meld-wkl-plus',function(){
  meldWklEntwurfLesen();
  var letzte=Meld.wklEntwurf[Meld.wklEntwurf.length-1]||{};
  var nr=/^\d+$/.test(letzte.nr||'')?String(parseInt(letzte.nr,10)+1):'';
  Meld.wklEntwurf.push(meldWklLeer(nr,letzte.abschnitt));
  meldTabelle(true);
  $('#meld-tab-inhalt .meld-wkl-tab tbody tr').last().find('[data-f="strecke"]').trigger('focus');
});
$(document).on('click','.meld-wkl-weg',function(){
  meldWklEntwurfLesen();
  Meld.wklEntwurf.splice(parseInt($(this).closest('tr').data('i'),10),1);
  meldTabelle(true);
});
$(document).on('click','#meld-wkl-uebernehmen',function(){
  meldWklEntwurfLesen();
  meldWklAusMeldung(Meld.wklEntwurf);
  meldTabelle(true);
});
$(document).on('click','#meld-wkl-abbrechen',function(){ Meld.wklOffen=false; Meld.wklEntwurf=null; meldTabelle(true); });
$(document).on('click','#meld-wkl-alle,#meld-wkl-keine',function(){
  $('#meld-tab-inhalt .meld-wkl-wir-cb').prop('checked',this.id==='meld-wkl-alle');
});
function meldAuswahlSpeichern(eintraege,fertig){
  var ohne=$.map(eintraege,function(e){ return (e.nr&&e.wir===false)?String(e.nr):null; });
  return ajax('lsv07i_meld_auswahl_save',{meldung_id:Meld.kopf.id, ohne:JSON.stringify(ohne)}).done(function(r){
    if(!r||!r.success){ toast((r&&r.data&&r.data.message)||'Die Auswahl konnte nicht gespeichert werden.','err'); fertig(false); return; }
    Meld.ohne=r.data.ohne_wk||[];
    fertig(true,r.data.message);
  }).fail(function(xhr){ toast(errMsg(xhr),'err'); fertig(false); });
}
$(document).on('click','#meld-wkl-speichern',function(){
  meldWklEntwurfLesen();
  var eintraege=$.grep(Meld.wklEntwurf,function(e){ return e.nr||e.abschnitt||e.strecke; });
  if(!Meld.kopf) return;
  var $b=$(this).beschaeftigt('…'), knopf=Meld.darfListe?'Liste speichern':'Auswahl speichern';
  var zu=function(text){ Meld.wklOffen=false; Meld.wklEntwurf=null; meldVorbereiten(); meldTabelle(true); toast(text); };
  if(!Meld.darfListe){
    meldAuswahlSpeichern(eintraege,function(ok,text){ if(ok) zu(text||'Auswahl gespeichert.'); else $b.frei(knopf); });
    return;
  }
  ajax('lsv07i_meld_wkl_save',{wettkampf_id:Meld.kopf.wettkampf_id, eintraege:JSON.stringify(eintraege)}).done(function(r){
    if(!r||!r.success){
      var d=(r&&r.data)||{};
      var $tr=d.zeile?$('#meld-tab-inhalt .meld-wkl-tab tbody tr').filter(function(){ return Meld.wklEntwurf[$(this).data('i')]===eintraege[d.zeile-1]; }):$();
      var $f=d.feld?$tr.find('[data-f="'+d.feld+'"]'):$();
      if($f.length) feldFehler(d.message||'Fehler.',$f); else toast(d.message||'Fehler.','err');
      $b.frei('Liste speichern'); return;
    }
    Meld.liste=r.data.eintraege||[];
    var listeText=r.data.message||'Wettkampfliste gespeichert.';
    meldAuswahlSpeichern(eintraege,function(ok,text){
      if(ok) zu(listeText+' '+(text||''));
      else { Meld.wklOffen=false; Meld.wklEntwurf=null; meldVorbereiten(); meldTabelle(true); }
    });
  }).fail(function(xhr){ toast(errMsg(xhr),'err'); $b.frei('Liste speichern'); });
});

// Reihenfolge für Speichern und Export: Schwimmer wie im Kader, darin die
// Wettkämpfe wie in der Liste; die Staffeln am Ende.
function meldOrdnen(){
  var rang={};
  $.each(Meld.schwimmer||[],function(i,s){ rang[s.id]=i; });
  var mit=$.map(Meld.zeilen,function(z,i){ return {z:z,i:i}; });
  mit.sort(function(a,b){
    var sa=a.z.ist_staffel?1:0, sb=b.z.ist_staffel?1:0;
    if(sa!==sb) return sa-sb;
    if(!sa){
      var ra=(a.z.schwimmer_id in rang)?rang[a.z.schwimmer_id]:1e6, rb=(b.z.schwimmer_id in rang)?rang[b.z.schwimmer_id]:1e6;
      if(ra!==rb) return ra-rb;
    }
    var ca=isFinite(a.z.c)?a.z.c:1e6, cb=isFinite(b.z.c)?b.z.c:1e6;
    return ca!==cb?ca-cb:a.i-b.i;
  });
  Meld.zeilen=$.map(mit,function(x){ return x.z; });
}

// Stichtag für die Attest-Prüfung: der erste Wettkampftag, sonst heute
function meldStichtag(){
  var d=(Meld.kopf&&Meld.kopf.datum_von)||'';
  if(/^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
  var h=new Date();
  return h.getFullYear()+'-'+String(h.getMonth()+1).padStart(2,'0')+'-'+String(h.getDate()).padStart(2,'0');
}

function meldAttestKlasse(wert,stichtag){
  if(!wert) return ' fehlt';
  return wert<stichtag?' abgelaufen':'';
}

function meldAttestHinweis(wert,stichtag){
  if(!wert) return 'Kein Attest hinterlegt';
  if(wert<stichtag) return 'Attest ist zum Wettkampf abgelaufen';
  return 'Attest gültig bis '+de(wert);
}

// Gespeichert wird das Kürzel einer bekannten Strecke, angezeigt ihr
// Klartext — und alles andere wortwörtlich.
function meldStreckeAnzeige(wert,strecken){
  wert=wert==null?'':String(wert);
  return (wert&&strecken&&strecken[wert])?strecken[wert]:wert;
}

// Umgekehrter Weg: aus dem Getippten das Kürzel machen, wenn es eine
// bekannte Strecke ist — egal ob Kürzel, Klartext oder mit anderen
// Leerzeichen geschrieben. Sonst bleibt der Text, wie er ist.
function meldStreckeWert(eingabe,strecken){
  var text=$.trim(eingabe==null?'':String(eingabe));
  if(!text) return '';
  if(strecken&&Object.prototype.hasOwnProperty.call(strecken,text)) return text;
  var norm=function(s){ return String(s==null?'':s).toLowerCase().replace(/\s+/g,''); };
  var suche=norm(text), gefunden='';
  $.each(strecken||{},function(kuerzel,name){
    if(gefunden) return;
    if(norm(kuerzel)===suche||norm(name)===suche) gefunden=kuerzel;
  });
  return gefunden||text;
}

$('#meld-tab-zurueck').on('click',function(){ if(Meld.fokus) meldFokus(false); meldSchritt('kopf'); });

$('#meld-tab-speichern').on('click',function(){
  if(!Meld.kopf) return;
  if(Meld.wklOffen){ toast('Bitte zuerst die Wettkampfliste speichern oder abbrechen.','err'); return; }
  var falsch=$.grep(Meld.zeilen,function(z){ return z.meldezeit&&!meldZeitOk(z.meldezeit); })[0];
  if(falsch){
    var $f=$('#meld-tab-inhalt .meld-zeit[data-sid="'+falsch.schwimmer_id+'"][data-c="'+falsch.c+'"]');
    var text='Meldezeit „'+falsch.meldezeit+'" bei '+(falsch.name||'?')+' nicht verstanden — Format 00:01:02,45 (oder kurz 1:02,45).';
    if($f.length&&$f.is(':visible')) feldFehler(text,$f); else toast(text,'err');
    return;
  }
  var unzulaessig=null;
  $.each(Meld.zeilen,function(i,z){
    if(z.ist_staffel) return;
    var sp=(Meld.spalten||[])[z.c], s=meldSchwimmer(z.schwimmer_id);
    if(sp&&s){ var d=meldDarf(s,sp); if(!d.ok){ unzulaessig={z:z,sp:sp,grund:d.grund}; return false; } }
  });
  if(unzulaessig){
    toast((unzulaessig.z.name||'?')+' · '+meldSpalteKurz(unzulaessig.sp)+': '+unzulaessig.grund+' — bitte das rot markierte Häkchen entfernen.','err');
    return;
  }
  meldOrdnen();
  var $b=$(this).beschaeftigt('Speichern…');
  ajax('lsv07i_meld_save_starts',{
    meldung_id:Meld.kopf.id,
    abschnitte_aus:JSON.stringify(Meld.aus||{}),
    starts:JSON.stringify($.map(Meld.zeilen,function(z){
      if(z.ist_staffel){
        return { ist_staffel:1, schwimmer_id:0, abschnitt:z.abschnitt||'', wettkampf_nr:z.wettkampf_nr||'', strecke:z.strecke||'',
          meldezeit:z.meldezeit||'', aufstellung:z.aufstellung||[] };
      }
      return { schwimmer_id:z.schwimmer_id, abschnitt:z.abschnitt||'', wettkampf_nr:z.wettkampf_nr||'', strecke:z.strecke||'',
        meldezeit:z.meldezeit||'', attest_bis:z.attest_bis||'' };
    }))
  }).done(function(r){
    if(!r||!r.success){ toast((r&&r.data&&r.data.message)||'Fehler.','err'); return; }
    toast((r.data&&r.data.message)||'Meldung gespeichert.');
    if(r.data&&r.data.staffel_belegt) Meld.stBelegt=r.data.staffel_belegt;
    // 9.46.0: vom Server vergebene Staffel-Nummern übernehmen (gleiche Reihenfolge)
    var stSrv=$.grep((r.data&&r.data.starts)||[],function(s){ return parseInt(s.ist_staffel,10)===1; }), stTab=$.grep(Meld.zeilen,function(z){ return z.ist_staffel; });
    if(stSrv.length===stTab.length) $.each(stTab,function(i,z){ z.staffel_nr=parseInt(stSrv[i].staffel_nr,10)||0; });
    Meld.stand=meldStandKey();
    if(Meld.nachSpeichernExport){ Meld.nachSpeichernExport=false; meldExportPopup(); }
    // Gespeicherter Stand: Hinweise auf Doppeltes und Abweichendes sind erledigt
    Meld.hinweise={abweichend:[],doppelt:[],art:[],weg:{}};
    $('#meld-tab-inhalt .i-notice').remove();
    meldListeLaden();
  }).fail(function(xhr){ toast(errMsg(xhr),'err'); })
    .always(function(){ $b.frei('Speichern'); });
});

/* ── Liste: Öffnen und Löschen ──────────────────────────────────── */

$(document).on('click','.meld-oeffnen',function(){
  var id=parseInt($(this).data('id'),10)||0;
  if(!id) return;
  var $b=$(this).beschaeftigt('…');
  ajax('lsv07i_meld_get',{id:id}).done(function(r){
    if(!r||!r.success){ toast((r&&r.data&&r.data.message)||'Fehler.','err'); return; }
    Meld.kopf=(r.data&&r.data.kopf)||null;
    if(!Meld.kopf){ toast('Diese Meldung konnte nicht geöffnet werden.','err'); return; }
    $('#meld-wk').val(Meld.kopf.wettkampf_id);
    meldMannschaftenFuellen(Meld.kopf.wettkampf_id);
    $('#meld-mann').val(Meld.kopf.mannschaft_id);
    meldLaden();
  }).fail(function(xhr){ toast(errMsg(xhr),'err'); })
    .always(function(){ $b.frei('Öffnen'); });
});

$(document).on('click','.meld-del',function(){
  var id=parseInt($(this).data('id'),10)||0;
  var name=$(this).data('name')||'';
  if(!id) return;
  if(!confirm('Meldung „'+name+'" wirklich löschen?\n\nAlle Starts gehen verloren.')) return;
  var $b=$(this).beschaeftigt('…');
  ajax('lsv07i_meld_delete',{id:id}).done(function(r){
    if(!r||!r.success){ toast((r&&r.data&&r.data.message)||'Fehler.','err'); $b.frei('Löschen'); return; }
    toast((r.data&&r.data.message)||'Meldung gelöscht.');
    if(Meld.kopf&&parseInt(Meld.kopf.id,10)===id) Meld.kopf=null;
    meldListeLaden();
  }).fail(function(xhr){ toast(errMsg(xhr),'err'); $b.frei('Löschen'); });
});

/* ── Exportieren (9.37.0) ─────────────────────────────────────────
   Ein Knopf, ein Popup mit allen Formaten. PDF, Excel und CSV entstehen
   hier im Browser aus der Tabelle; DSV7, DSV8z, Lenex und die
   DSV-Formulare 101/102 baut der Server aus dem GESPEICHERTEN Stand —
   darum vorher speichern. Was nicht geht, steht ausgegraut mit Grund da. */

function meldStandKey(){
  return JSON.stringify($.map(Meld.zeilen||[],function(z){
    return [[z.ist_staffel?1:0,z.schwimmer_id||0,String(z.abschnitt||''),String(z.wettkampf_nr||''),String(z.strecke||''),String(z.meldezeit||''),String(z.attest_bis||''),(z.aufstellung||[]).join(',')]];
  }));
}
function meldExportZu(){ $('#meld-export-popup').remove(); }
var MELD_NUR_TABELLE={pdf:1,xlsx:1,csv:1};   // entstehen im Browser aus der offenen Tabelle

/* 9.39.0: Das Export-Fenster öffnet aus der Meldetabelle (quelle 'tabelle')
   oder aus der Freigaben-Ansicht des Empfängers (quelle 'empfang'). */
var MeldExp={id:0,titel:'',quelle:'tabelle'};
$('#meld-tab-export').on('click',function(){
  if(!Meld.kopf) return;
  MeldExp={id:Meld.kopf.id,titel:meldTitel(),quelle:'tabelle',ohne:[]};
  if(!Meld.zeilen.length){ toast('Die Tabelle ist leer.','err'); return; }
  if(Meld.stand!==meldStandKey()){
    if(!(Meld.basis&&Meld.basis.darf_edit)){ toast('Die Tabelle wurde geändert, aber nicht gespeichert. Bitte neu laden.','err'); return; }
    if(!confirm('Die Meldung hat ungespeicherte Änderungen.\n\nExportiert wird der gespeicherte Stand. Jetzt speichern und dann exportieren?')) return;
    Meld.nachSpeichernExport=true;
    $('#meld-tab-speichern').trigger('click');
    setTimeout(function(){ Meld.nachSpeichernExport=false; },8000);
    return;
  }
  meldExportPopup();
});

/* 9.42.0: ohne Beschreibungen — nur Knöpfe. Welche der Meldungs-Empfänger
   sieht, stellt der Admin ein (Admin → Meldungs-Export). */
var MELD_FORMATE=[
  {k:'pdf',t:'PDF'},{k:'xlsx',t:'Excel'},{k:'csv',t:'CSV'},
  {k:'dsv7',t:'DSV7'},{k:'dsv8z',t:'DSV8z'},
  {k:'form101',t:'DSV Form 101'},{k:'form102',t:'DSV Form 102'},
  {k:'lenex',t:'Lenex'},{k:'easyclub',t:'Excel EasyClub'}
];
/* PDF, Excel und CSV: aus der offenen Tabelle (Mannschaft) — oder vom
   Server aus den gespeicherten Meldungen (Empfänger, „alle Mannschaften“). */
function meldVomServer(){ return MeldExp.quelle==='empfang'||Meld.exportUmfang==='alle'; }

function meldExportPopup(){
  meldExportZu();
  var $wurzel=$('#lsv07i-root'); if(!$wurzel.length) $wurzel=$('body');
  $wurzel.append('<div id="meld-export-popup" class="i-ov open" style="z-index:100000"><div class="i-modal" style="max-width:520px">'
    +'<div style="padding:16px"><div style="font-weight:600;margin-bottom:4px">Exportieren</div>'
    +'<div class="i-muted" style="font-size:12px;margin-bottom:10px">'+esc(MeldExp.titel)+'</div>'
    +'<div id="meld-export-inhalt"></div>'
    +'<div style="display:flex;justify-content:flex-end;margin-top:12px"><button class="i-btn i-btn-g" id="meld-export-zu">Schließen</button></div>'
    +'</div></div></div>');
  Meld.exportUmfang=MeldExp.umfang||'eine'; meldExportInhalt(Meld.exportUmfang);
}
function meldExportInhalt(umfang){
  skel($('#meld-export-inhalt'),'rows',4);
  ajax('lsv07i_meld_export_info',{id:MeldExp.id,umfang:umfang,ohne:(MeldExp.ohne||[]).join(',')}).done(function(r){
    if(!r||!r.success){
      if(umfang==='alle'){ Meld.exportUmfang='eine'; meldExportInhalt('eine'); toast((r&&r.data&&r.data.message)||'Fehler.','err'); return; }
      $('#meld-export-inhalt').html('<div class="i-notice i-notice-r">'+esc((r&&r.data&&r.data.message)||'Fehler.')+'</div>'); return;
    }
    Meld.exportUmfang=r.data.umfang;
    var f=r.data.formate||{}, a=r.data.alle||{}, h='';
    if(a.moeglich){
      h+='<div class="meld-export-umfang" role="radiogroup" aria-label="Umfang">'
        +'<label><input type="radio" name="meld-export-umfang" value="eine"'+(r.data.umfang==='eine'?' checked':'')+'> Diese Mannschaft</label>'
        +'<label><input type="radio" name="meld-export-umfang" value="alle"'+(r.data.umfang==='alle'?' checked':'')+'> Alle freigegebenen Mannschaften ('+(a.mannschaften||[]).length+')</label>'
        +(r.data.umfang==='alle'?'<div class="i-muted" style="font-size:12px">'+esc((a.mannschaften||[]).join(', '))+' — zusammen '+a.anzahl+' Starts'
          +((a.fehlen||[]).length?'<br><span style="color:#b45309">Noch nicht freigegeben: '+esc(a.fehlen.join(', '))+'</span>':'')+'</div>'
          // 9.45.0: einzelne Mannschaften (z. B. schon erledigt) aus dem Export nehmen
          +((a.liste||[]).length>1||(a.ausgeschlossen||[]).length?'<div class="meld-export-mannsch" role="group" aria-label="Mannschaften im Export">'
            +$.map(a.liste||[],function(x){ return '<label><input type="checkbox" class="meld-export-mitm" value="'+(parseInt(x.id,10)||0)+'"'+(x.ohne?'':' checked')+'> '+esc(x.name)+'</label>'; }).join('')
            +((a.ausgeschlossen||[]).length?'<div class="meld-export-ohne">Nicht im Export: '+esc(a.ausgeschlossen.join(', '))+'</div>':'')+'</div>':''):'')
        +'</div>';
    }
    // 9.40.0: Die Mannschaft (Trainer) exportiert nur PDF und gibt frei; alle Dateiformate macht der Meldungs-Empfänger
    // 9.42.0: nur Knöpfe, keine Beschreibungen; ausgeblendete Formate fehlen ganz. Gründe stehen nur bei gesperrten Knöpfen.
    var nurPdf=!r.data.darf_alle, knoepfe='', gruende=[];
    $.each(MELD_FORMATE,function(i,x){
      if(nurPdf&&x.k!=='pdf') return;
      var info=f[x.k]||{ok:true,gruende:[]};
      if(info.versteckt) return;
      knoepfe+='<button type="button" class="i-btn '+(info.ok?'i-btn-p':'i-btn-g')+' meld-export-los" data-f="'+x.k+'"'+(info.ok?'':' disabled')
        +' title="'+esc(info.ok?(info.hinweis||''):(info.gruende||[]).join(' '))+'">'+esc(x.t)+'</button>';
      if(!info.ok) gruende.push('<strong>'+esc(x.t)+':</strong> '+$.map(info.gruende||[],esc).join(' '));
    });
    h+='<div class="meld-export-knoepfe">'+(knoepfe||'<span class="i-muted">Keine Formate freigeschaltet.</span>')+'</div>';
    if(gruende.length) h+='<div class="meld-export-grund" style="margin-top:6px">'+gruende.join('<br>')+'</div>';
    h+='<div class="meld-export-liste" style="margin-top:10px">';
    var mail=f.mail||{ok:false,gruende:[]}, fg=r.data.freigabe||{};
    if(MeldExp.quelle==='tabelle'&&r.data.umfang!=='alle'){
      if(fg.am){
        h+='<div class="meld-export-z"><button type="button" class="i-btn i-btn-g meld-export-los" data-f="zurueck"'+(fg.darf_zurueck?'':' disabled')+'>Freigabe zurückziehen</button>'
          +'<div class="meld-export-txt"><div><strong>Freigegeben</strong> am '+esc(pdfDe(String(fg.am).slice(0,10)))+' '+esc(String(fg.am).slice(11,16))+(fg.von?' von '+esc(fg.von):'')+(fg.empfaenger?' an '+esc(fg.empfaenger):'')+'</div></div></div>';
      } else {
        h+='<div class="meld-export-z'+(mail.ok?'':' aus')+'">'
          +'<button type="button" class="i-btn '+(mail.ok?'i-btn-p':'i-btn-g')+' meld-export-los" data-f="mail"'+(mail.ok?'':' disabled')+'>'+esc(mail.ok?'Freigeben & Mail an '+mail.name:'Freigeben & Mail an …')+'</button>'
          +(mail.ok?'':'<div class="meld-export-txt"><div class="meld-export-grund">'+$.map(mail.gruende||[],esc).join('<br>')+'</div></div>')
          +(mail.ok&&mail.hinweis?'<div class="meld-export-txt"><div class="meld-export-hinweis">'+esc(mail.hinweis)+'</div></div>':'')+'</div>';
      }
    }
    h+='</div>';
    if((f.hinweise||[]).length) h+='<div class="i-notice" style="margin-top:10px;font-size:12px">'+$.map(f.hinweise,esc).join('<br>')+'</div>';
    if(!nurPdf) h+=meldExportDiagnose(r.data);
    $('#meld-export-inhalt').html(h);
  }).fail(function(xhr){ $('#meld-export-inhalt').html('<div class="i-notice i-notice-r">'+esc(errMsg(xhr))+'</div>'); });
}

/* 9.38.2: Fehlt die Ausschreibung, zeigt das Fenster genau, was vorliegt —
   und die DSV-Datei lässt sich direkt hier einlesen (Wettkampfliste bleibt). */
function meldExportDiagnose(d){
  var g=d.diagnose; if(!g||d.ausschreibung) return '';
  var alt=g.server&&g.server!==LSV07I_APP;
  var zeile=function(t,ok){ return '<li>'+(ok?'✓ ':'✗ ')+t+'</li>'; };
  return '<div class="i-notice i-notice-a meld-export-diag" style="margin-top:10px;font-size:12px">'
    +'<strong>DSV-Ausschreibung zu diesem Wettkampf</strong>'
    +'<ul>'
    +zeile('Wettkampf: '+esc(g.wettkampf||'?')+(g.datum?' ('+esc(de(g.datum))+')':'')+' · Nr. '+g.wettkampf_id,true)
    +zeile('Eckdaten (Bahn, Zeitmessung, Abschnitte): '+(g.eckdaten?'vorhanden':'fehlen'),g.eckdaten)
    +zeile('Gespeicherte DSV-Datei: '+(g.datei?esc(g.datei.dateiname)+' ('+esc(de(String(g.datei.gespeichert_am||'').slice(0,10)))+')':'keine'),!!g.datei)
    +zeile('Wettkampfliste: '+g.liste+' Wettkämpfe, davon '+g.liste_dsv+' mit DSV-Angaben',g.liste>0&&g.liste_dsv===g.liste)
    +(g.spalte?'':zeile('Die Datenbank hat die Spalte für die Eckdaten nicht angelegt — bitte den Admin informieren (Datenbank-Rechte).',false))
    +zeile('Programm: Server '+esc(g.server)+' · Browser '+esc(LSV07I_APP),!alt)
    +'</ul>'
    +(alt?'<div style="color:#b91c1c;margin:4px 0">Der Browser nutzt noch eine alte Programmdatei. Bitte die Seite neu laden (Strg+F5, am Handy Cache leeren) und dann die DSV-Datei noch einmal einlesen.</div>':'')
    +'<label class="i-btn i-btn-p i-btn-sm" style="margin-top:6px;cursor:pointer">DSV-Datei hier einlesen'
    +'<input type="file" id="meld-export-dsv" data-wid="'+g.wettkampf_id+'" accept=".dsv7,.dsv8,.dsv8z,.DSV7,.DSV8,.DSV8z,text/plain" style="display:none" data-no-save></label>'
    +' <span class="i-muted">Die Wettkampfliste bleibt, wie sie ist.</span></div>';
}
$(document).on('change','#meld-export-dsv',function(){
  var datei=this.files&&this.files[0], wid=parseInt($(this).data('wid'),10)||0;
  if(!datei||!wid) return;
  if(datei.size>1024*1024){ toast('Die Datei ist zu gross (höchstens 1 MB).','err'); return; }
  var fd=new FormData();
  fd.append('action','lsv07i_wk_dsv7_uebernehmen'); fd.append('nonce',LSV07I.nonce);
  fd.append('wettkampf_id',wid); fd.append('liste','0'); fd.append('datei',datei); fd.append('app',LSV07I_APP);
  $('.meld-export-diag').append('<div class="i-muted">Wird gelesen…</div>');
  $.ajax({url:LSV07I.ajax_url,type:'POST',data:fd,processData:false,contentType:false,dataType:'json',timeout:30000})
   .done(function(r){
     if(!r||!r.success){ toast((r&&r.data&&r.data.message)||'Die Datei ließ sich nicht übernehmen.','err'); meldExportInhalt(Meld.exportUmfang||'eine'); return; }
     toast(r.data.message||'Gespeichert.');
     meldExportInhalt(Meld.exportUmfang||'eine');
   })
   .fail(function(xhr){ toast(errMsg(xhr),'err'); meldExportInhalt(Meld.exportUmfang||'eine'); });
});

$(document).on('change','input[name="meld-export-umfang"]',function(){ meldExportInhalt($(this).val()); });
$(document).on('change','.meld-export-mitm',function(){
  MeldExp.ohne=$('.meld-export-mitm:not(:checked)').map(function(){ return parseInt(this.value,10)||0; }).get();
  meldExportInhalt('alle');
});
$(document).on('click','#meld-export-zu',meldExportZu);
$(document).on('click','#meld-export-popup',function(e){ if(e.target===this) meldExportZu(); });
$(document).on('keydown',function(e){ if(e.key==='Escape'&&$('#meld-export-popup').length) meldExportZu(); });

$(document).on('click','.meld-export-los',function(){
  var f=$(this).data('f'), $b=$(this), text=$b.text();
  if(MELD_NUR_TABELLE[f]&&!meldVomServer()){
    if(f==='pdf'){ meldExportZu(); $('#meld-tab-pdf').trigger('click'); return; }
    if(f==='xlsx'){ meldExportZu(); $('#meld-tab-excel').trigger('click'); return; }
    if(f==='csv'){ meldExportZu(); meldCsv(); return; }
  }
  if(f==='zurueck'){ $('#meld-freigabe-zurueck').length?$('#meld-freigabe-zurueck').trigger('click'):(function(){
      if(!confirm('Freigabe zurückziehen?')) return;
      ajax('lsv07i_meld_freigabe_zurueck',{id:MeldExp.id}).done(function(r){ toast((r&&r.data&&r.data.message)||'Fehler.',r&&r.success?'':'err'); if(r&&r.success){ meldExportZu(); if(Meld.kopf){ Meld.kopf.freigegeben_am=null; meldLaden(); } } });
    })(); return; }
  if(f==='mail'){
    if(!confirm(text+'?\n\nDie Meldung wird freigegeben und ist danach gesperrt (Ändern erst nach „Freigabe zurückziehen“). Der Empfänger bekommt eine Benachrichtigung und eine Mail mit Link — keine Dateien.')) return;
    $b.beschaeftigt('…');
    ajax('lsv07i_meld_export_mail',{id:MeldExp.id,seite:location.href.split('#')[0]}).done(function(r){
      if(!r||!r.success){ toast((r&&r.data&&r.data.message)||'Fehler.','err'); return; }
      toast(r.data.message,r.data.warnung?'err':''); meldExportZu();
      if(Meld.kopf&&parseInt(Meld.kopf.id,10)===parseInt(MeldExp.id,10)) meldLaden();
    }).fail(function(xhr){ toast(errMsg(xhr),'err'); }).always(function(){ $b.frei(text); });
    return;
  }
  $b.beschaeftigt('…');
  ajax('lsv07i_meld_export',{id:MeldExp.id,format:f,umfang:Meld.exportUmfang||'eine',ohne:Meld.exportUmfang==='alle'?(MeldExp.ohne||[]).join(','):''}).done(function(r){
    if(!r||!r.success){ toast((r&&r.data&&r.data.message)||'Fehler.','err'); return; }
    if(f==='pdf'){   // 9.42.0: PDF baut der Browser aus der Tabelle des Servers
      if(!window.jspdf||!window.jspdf.jsPDF){ toast('PDF-Bibliothek nicht geladen. Bitte Seite neu laden.','err'); return; }
      var tab=r.data.tabelle||[], titel=r.data.titel||'', name=r.data.dateiname;
      pdfLogo(function(logo){ meldPdfZeichnen(logo,titel,tab[0]||[],tab.slice(1),name); toast(name+' gespeichert.'); });
      return;
    }
    var bin=atob(r.data.daten), bytes=new Uint8Array(bin.length);
    for(var i=0;i<bin.length;i++) bytes[i]=bin.charCodeAt(i);
    var url=URL.createObjectURL(new Blob([bytes],{type:r.data.mime||'application/octet-stream'})), a=document.createElement('a');
    a.href=url; a.download=r.data.dateiname; document.body.appendChild(a); a.click();
    setTimeout(function(){ URL.revokeObjectURL(url); a.remove(); },1000);
    toast(r.data.dateiname+' gespeichert.');
  }).fail(function(xhr){ toast(errMsg(xhr),'err'); }).always(function(){ $b.frei(text); });
});

/* CSV: dieselben Spalten wie die PDF-Liste (ohne Attest), Semikolon,
   UTF-8 mit BOM (Excel erkennt so die Umlaute). Zellen, die mit = + - @
   beginnen, bekommen ein ' davor — sonst rechnete eine Tabelle sie aus. */
function meldCsv(){
  meldOrdnen();
  var strecken=(Meld.basis&&Meld.basis.strecken)||{};
  var zelle=function(v){ var t=String(v==null?'':v); if(/^[=+\-@\t\r]/.test(t)) t="'"+t; return /[";\r\n]/.test(t)?'"'+t.replace(/"/g,'""')+'"':t; };
  var zeilen=[['Schwimmer/in','Jahrgang','Abschnitt','WettkampfNr.','Strecke','Meldezeit']];
  $.each(Meld.zeilen,function(i,z){
    zeilen.push(z.ist_staffel
      ? ['Staffel','',z.abschnitt||'',z.wettkampf_nr||'',z.strecke?(strecken[z.strecke]||z.strecke):'',meldZeitDsv(z.meldezeit||'')]
      : [z.name||'',z.jahrgang||'',z.abschnitt||'',z.wettkampf_nr||'',z.strecke?(strecken[z.strecke]||z.strecke):'',meldZeitDsv(z.meldezeit||meldBestzeit(meldSchwimmer(z.schwimmer_id),z.strecke))]);
  });
  var text='\ufeff'+$.map(zeilen,function(z){ return z.map(zelle).join(';'); }).join('\r\n')+'\r\n';
  var url=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8'})), a=document.createElement('a');
  a.href=url; a.download=meldDateiName('csv'); document.body.appendChild(a); a.click();
  setTimeout(function(){ URL.revokeObjectURL(url); a.remove(); },1000);
  toast('Meldeliste als CSV exportiert ('+Meld.zeilen.length+' Starts).');
}

/* ── 9.39.0: Freigaben (Ansicht des Meldungs-Empfängers) ─────────── */
var MEmpf={sprung:0,ziel:0};
function mempfLaden(){
  var $b=$('#mempf-liste'); if(!$b.length) return;
  skel($b,'rows',4);
  ajax('lsv07i_meld_empfang_liste',{}).done(function(r){
    if(!r||!r.success){ $b.html('<div class="i-notice i-notice-r">'+esc((r&&r.data&&r.data.message)||'Fehler.')+'</div>'); return; }
    var l=r.data.wettkaempfe||[];
    if(!l.length){ $b.html('<div class="i-hint">Noch keine freigegebenen Meldungen.</div>'); return; }
    var h='';
    $.each(l,function(_,w){
      var erste=$.grep(w.mannschaften,function(m){ return m.meldung_id&&m.freigegeben_am; })[0];
      h+='<div class="i-card mempf-wk" id="mempf-wk-'+w.id+'" style="margin-bottom:12px"><div class="i-card-hd"><span>'+esc(w.name)
        +' <span class="i-muted" style="font-size:12px;font-weight:400">'+esc(w.ort||'')+' · '+esc(pdfDe(w.datum_von))+(w.datum_bis&&w.datum_bis!==w.datum_von?' – '+esc(pdfDe(w.datum_bis)):'')
        +(w.meldeschluss?' · Meldeschluss '+esc(pdfDe(String(w.meldeschluss).slice(0,10))):'')+'</span></span>'
        +(erste?'<button type="button" class="i-btn i-btn-p i-btn-sm mempf-export" data-id="'+erste.meldung_id+'" data-umfang="alle" data-titel="'+esc(w.name+' – alle freigegebenen Mannschaften')+'">Dateien für alle freigegebenen ('+w.freigegeben+')</button>':'')
        +'</div><div class="i-card-bd"><div class="i-twrap"><table class="i-tbl"><thead><tr><th>Mannschaft</th><th>Stand</th><th>Starts</th><th></th></tr></thead><tbody>';
      $.each(w.mannschaften,function(_,m){
        var frei=!!m.freigegeben_am;
        h+='<tr'+(frei?'':' class="mempf-offen"')+'><td>'+esc(m.name)+'</td><td>'
          +(frei?'✓ freigegeben '+esc(pdfDe(String(m.freigegeben_am).slice(0,10)))+' '+esc(String(m.freigegeben_am).slice(11,16))+(m.von?' · '+esc(m.von):''):'<span class="i-muted">noch nicht freigegeben</span>')
          +'</td><td>'+m.starts+'</td><td>'+(m.meldung_id&&frei?'<button type="button" class="i-btn i-btn-g i-btn-sm mempf-export" data-id="'+m.meldung_id+'" data-umfang="eine" data-titel="'+esc(w.name+' – '+m.name)+'">Dateien</button>':'')+'</td></tr>';
      });
      h+='</tbody></table></div></div></div>';
    });
    $b.html(h);
    // Ziel aus dem Mail-Link bleibt markiert (auch wenn die Liste neu lädt); gescrollt wird einmal
    if(MEmpf.ziel) $('#mempf-wk-'+MEmpf.ziel).addClass('mempf-ziel');
    if(MEmpf.sprung){
      var $z=$('#mempf-wk-'+MEmpf.sprung); MEmpf.sprung=0;
      if($z.length) $z[0].scrollIntoView({block:'start',behavior:'smooth'});
    }
  }).fail(function(xhr){ $b.html('<div class="i-notice i-notice-r">'+esc(errMsg(xhr))+'</div>'); });
}
$(document).on('click','#mempf-neu',mempfLaden);
$(document).on('click','.mempf-export',function(){
  MeldExp={id:parseInt($(this).data('id'),10)||0,titel:String($(this).data('titel')||''),quelle:'empfang',umfang:$(this).data('umfang')==='alle'?'alle':'eine',ohne:[]};
  meldExportPopup();
});
/* Link aus der Mail (ab 9.39.0): #meldeempfang-WETTKAMPF öffnet die Freigaben */
$(function(){
  var h=/^#meldeempfang-(\d+)$/.exec(location.hash||'');
  if(!h) return;
  MEmpf.sprung=MEmpf.ziel=parseInt(h[1],10);
  try{ history.replaceState(null,'',location.pathname+location.search); }catch(e){}
  setTimeout(function(){
    var $tab=$('.i-tab[data-panel="i-p-meld-empf"]').first();
    if(!$tab.length){ MEmpf.sprung=0; toast('Die Freigaben sieht nur der Meldungs-Empfänger.','err'); return; }
    var sec=($tab.closest('.i-sec').attr('id')||'').replace(/^i-sec-/,'');
    if(sec) lsvBereichZeigen(sec);
    setTimeout(function(){ $tab.trigger('click'); },400);
  },900);
});

/* Link aus der Mail: #meldung-ID öffnet die Meldung nach dem Laden */
$(function(){
  var h=/^#meldung-(\d+)$/.exec(location.hash||'');
  if(!h) return;
  Meld.sprung=parseInt(h[1],10);
  try{ history.replaceState(null,'',location.pathname+location.search); }catch(e){}
  setTimeout(function(){
    var $tab=$('.i-tab[data-panel="i-p-meld"]').first();
    if(!$tab.length){ Meld.sprung=0; return; }
    var sec=($tab.closest('.i-sec').attr('id')||'').replace(/^i-sec-/,'');
    if(sec) lsvBereichZeigen(sec);
    setTimeout(function(){ $tab.trigger('click'); },400);
  },900);
});

/* ── Excel-Export ───────────────────────────────────────────────── */

$('#meld-tab-excel').on('click',function(){
  if(!Meld.zeilen.length){ toast('Die Tabelle ist leer.','err'); return; }
  meldOrdnen();
  var strecken=(Meld.basis&&Meld.basis.strecken)||{};
  var titel=meldTitel();

  // Kopfzeile mit dem Titel, dann eine Leerzeile, dann die Tabelle
  var aoa=[[titel],[],
    ['Schwimmer/in','Jahrgang','Attest bis','Abschnitt','WettkampfNr.','Strecke','Meldezeit']];
  $.each(Meld.zeilen,function(i,z){
    if(z.ist_staffel){
      // Staffel: nur Abschnitt, Wettkampfnummer und Strecke.
      aoa.push(['Staffel','','',
        meldZelle(z.abschnitt),
        meldZelle(z.wettkampf_nr),
        meldStreckeAnzeige(z.strecke,strecken),meldZeitDsv(z.meldezeit||'')]);
      return;
    }
    aoa.push([
      z.name||'',
      meldZelle(z.jahrgang),
      z.attest_bis?de(z.attest_bis):'',
      meldZelle(z.abschnitt),
      meldZelle(z.wettkampf_nr),
      meldStreckeAnzeige(z.strecke,strecken),
      meldZeitDsv(z.meldezeit||meldBestzeit(meldSchwimmer(z.schwimmer_id),z.strecke))
    ]);
  });

  var $b=$(this).beschaeftigt('…');
  ladeXLSX(function(ok){
    $b.frei('Excel-Export');
    if(!ok||typeof XLSX==='undefined'){
      toast('Excel-Bibliothek konnte nicht geladen werden.','err');
      return;
    }
    var ws=XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols']=[{wch:28},{wch:10},{wch:12},{wch:11},{wch:14},{wch:22},{wch:12}];
    // Titel über alle sieben Spalten zusammenfassen
    ws['!merges']=[{s:{r:0,c:0},e:{r:0,c:6}}];
    var wb=XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb,ws,meldBlattName());
    XLSX.writeFile(wb,meldDateiName());
    toast('Meldeliste exportiert ('+Meld.zeilen.length+' Starts).');
  });
});

// Zelle für den Export: Eine reine Zahl soll in Excel als Zahl liegen,
// damit sich danach sortieren lässt. Freitext wie „1a" bleibt Text —
// Number() machte daraus NaN.
function meldZelle(wert){
  var t=$.trim(wert==null?'':String(wert));
  if(t==='') return '';
  return /^\d+$/.test(t)?Number(t):t;
}

// Excel erlaubt in Blattnamen kein : \ / ? * [ ] und höchstens 31 Zeichen
function meldBlattName(){
  var n=(Meld.kopf&&Meld.kopf.mannschaft_name)||'Meldung';
  return n.replace(/[:\\\/\?\*\[\]]/g,' ').slice(0,31)||'Meldung';
}

function meldDateiName(endung){
  var teil=function(s){ return (s||'').replace(/[^a-zA-Z0-9äöüÄÖÜß-]+/g,'_').slice(0,40); };
  return 'meldung_'+teil(Meld.kopf&&Meld.kopf.wettkampf_name)
    +'_'+teil(Meld.kopf&&Meld.kopf.mannschaft_name)+'.'+(endung||'xlsx');
}

/* ── PDF-Export ─────────────────────────────────────────────────────
   Inhalt und Aufbau wie beim Excel-Export — nur ohne die Spalte
   "Attest bis": Der Meldeliste, die nach aussen geht, muessen keine
   Gesundheitsdaten beiliegen. */
$('#meld-tab-pdf').on('click',function(){
  if(!Meld.zeilen.length){ toast('Die Tabelle ist leer.','err'); return; }
  meldOrdnen();
  if(!window.jspdf||!window.jspdf.jsPDF){ toast('PDF-Bibliothek nicht geladen. Bitte Seite neu laden.','err'); return; }
  pdfLogo(meldPdf);
});
function meldPdf(logo){
  var strecken=(Meld.basis&&Meld.basis.strecken)||{};
  // 9.38.0: laufende Nummer je Zeile, jede Zelle gefüllt (–)
  var lfd=0, staffelNr={}, oder=function(v){ v=v==null?'':String(v); return v===''?'–':v; }, rows=[];
  $.each(Meld.zeilen,function(i,z){
    lfd++;
    var nr=String(z.wettkampf_nr||'');
    if(z.ist_staffel){ staffelNr[nr]=(staffelNr[nr]||0)+1; }
    var zeit=z.ist_staffel?(z.meldezeit||''):(z.meldezeit||meldBestzeit(meldSchwimmer(z.schwimmer_id),z.strecke));
    var stNamen=z.ist_staffel?$.map(z.aufstellung||[],function(sid){ var s=sid?meldSchwimmer(sid):null; return s?(s.nachname||s.name):null; }).join(', '):'';
    rows.push([String(lfd),
         z.ist_staffel?(meldStaffelNummern(nr)[staffelNr[nr]-1]||staffelNr[nr])+'. Mannschaft'+(stNamen?' ('+stNamen+')':''):oder(z.name),
         z.ist_staffel?'–':oder(z.jahrgang),
         oder(z.abschnitt), oder(z.wettkampf_nr),
         oder(z.strecke?(strecken[z.strecke]||z.strecke):''),
         meldZeitDsv(zeit)]);
  });
  meldPdfZeichnen(logo,meldTitel(),['Nr.','Schwimmer/in','Jahrgang','Abschnitt','WettkampfNr.','Strecke','Meldezeit'],rows,meldDateiName('pdf'));
  toast('Meldeliste als PDF exportiert ('+Meld.zeilen.length+' Starts).');
}

/* Meldeliste als PDF: Kopf mit Logo und Titel, Tabelle mit Rahmen. Spalten
   wie im Excel-Export, ohne „Attest bis“; mit Spalte „Mannschaft“, wenn
   mehrere Mannschaften in einer Liste stehen (9.42.0). */
function meldPdfZeichnen(logo,titel,cols,rows,dateiname){
  var doc=new window.jspdf.jsPDF({unit:'mm',format:'a4'});
  var pageW=doc.internal.pageSize.getWidth(), pageH=doc.internal.pageSize.getHeight();
  var mL=12, mR=12, y=16;
  var colHead=[232,238,249], colLine=[150,162,178];
  var innerW=pageW-mL-mR, rowH=6;
  y=pdfKopf(doc,logo,pdfText(titel),'',mL);
  var mitM=cols.length===8;
  var anteile=mitM?[6,18,24,9,10,12,19,12]:[6,28,10,11,14,22,12];
  var rechts=mitM?[true,false,false,true,true,true,false,true]:[true,false,true,true,true,false,true];
  var summe=0; $.each(anteile,function(i,a){summe+=a;});
  var widths=$.map(anteile,function(a){ return innerW*a/summe; });
  function zeile(werte,fett,fuellen){
    var x=mL;
    doc.setDrawColor.apply(doc,colLine);
    doc.setLineWidth(0.2);
    doc.setFont('helvetica',fett?'bold':'normal');
    doc.setFontSize(9);
    doc.setTextColor(fett?40:30,fett?40:30,fett?40:30);
    $.each(werte,function(i,v){
      if(fuellen){ doc.setFillColor.apply(doc,colHead); doc.rect(x,y-4,widths[i],rowH,'FD'); }
      else { doc.rect(x,y-4,widths[i],rowH); }
      var t=pdfText(v==null?'':String(v));
      // Zu lange Namen/Strecken kuerzen, damit nichts in die Nachbarspalte laeuft
      while(t&&doc.getTextWidth(t)>widths[i]-4) t=t.slice(0,-1);
      doc.text(t,rechts[i]?x+widths[i]-2:x+2,y,{align:rechts[i]?'right':'left'});
      x+=widths[i];
    });
    y+=rowH;
  }
  zeile(cols,true,true);
  $.each(rows,function(i,r){
    if(y>pageH-16){ doc.addPage(); y=16; zeile(cols,true,true); }
    zeile(r,false,false);
  });
  doc.save(dateiname);
}

/* ── Meldung hochladen ─────────────────────────────────────────────────
   Gegenstück zum Excel-Export: dieselbe Tabelle in der anderen Richtung.
   Gelesen wird die Datei im Browser — die Excel-Bibliothek liegt für den
   Export ohnehin schon bereit, und so wandert keine Datei auf den Server.
   Der Server ordnet nur die Namen dem Kader zu und schickt eine Vorschau
   zurück. Übernommen landen die Zeilen in der Meldetabelle; gespeichert
   wird dort wie immer von Hand — ein Import ersetzt also keine abgegebene
   Meldung, ohne dass jemand hingesehen hat.                            */

var MeldImp = { daten:null };

// Überschrift einer Spalte auf Kleinbuchstaben ohne Zeichendreck
function meldImpNorm(wert){
  return String(wert==null?'':wert).toLowerCase().replace(/[^a-zäöüß0-9]/g,'');
}

// Erlaubte Schreibweisen der Spaltenüberschriften. Die erste ist die des
// Exports, die übrigen fangen handgeschriebene Listen mit auf.
var MELD_IMP_SPALTEN = {
  name:         ['schwimmerin','schwimmer','name','sportlerin','sportler','teilnehmerin','teilnehmer'],
  jahrgang:     ['jahrgang','jg','geburtsjahr'],
  attest_bis:   ['attestbis','attest','attestgültigbis'],
  abschnitt:    ['abschnitt','abschn'],
  wettkampf_nr: ['wettkampfnr','wknr','wettkampfnummer','wknummer','nummer'],
  strecke:      ['strecke','disziplin','lage'],
  meldezeit:    ['meldezeit','zeit']
};

// Zeile mit den Überschriften suchen. Der Export setzt darüber noch den
// Titel und eine Leerzeile, handgemachte Dateien manchmal mehr.
function meldImpKopf(aoa){
  var grenze=Math.min(aoa.length,15);
  for(var r=0;r<grenze;r++){
    var zuord={}, treffer=0;
    $.each(aoa[r]||[],function(c,zelle){
      var n=meldImpNorm(zelle);
      if(!n) return;
      $.each(MELD_IMP_SPALTEN,function(feld,namen){
        if(zuord[feld]!==undefined) return;
        if($.inArray(n,namen)>=0){ zuord[feld]=c; treffer++; }
      });
    });
    if(treffer>=2&&zuord.name!==undefined) return {zeile:r,spalten:zuord};
  }
  return null;
}

// Aus der Tabelle die Startzeilen holen. Gezählt wird die Zeilennummer
// der Tabelle, damit die Vorschau auf die Datei verweisen kann.
function meldImpZeilen(aoa){
  var kopf=meldImpKopf(aoa);
  if(!kopf) return null;
  var out=[];
  for(var r=kopf.zeile+1;r<aoa.length;r++){
    var row=aoa[r]||[];
    var hol=function(feld){
      var c=kopf.spalten[feld];
      return c===undefined?'':$.trim(String(row[c]==null?'':row[c]));
    };
    var e={
      zeile:r+1, name:hol('name'), jahrgang:hol('jahrgang'),
      attest_bis:hol('attest_bis'), abschnitt:hol('abschnitt'),
      wettkampf_nr:hol('wettkampf_nr'), strecke:hol('strecke'),
      meldezeit:(function(t){ t=$.trim(String(t==null?'':t)); return /^\d{1,2}:\d{2}:\d{2}[,.]\d{2}$/.test(t)&&!meldZeitHs(t)?'':t; })(hol('meldezeit'))
    };
    if(!e.name&&!e.abschnitt&&!e.wettkampf_nr&&!e.strecke&&!e.meldezeit) continue;
    out.push(e);
  }
  return out;
}

/* Die Datei zur Arbeitsmappe machen.
   Eine xlsx-Datei ist ein ZIP und fängt mit „PK" an — die liest die
   Bibliothek selbst richtig. Bei einer CSV rät sie dagegen Windows-1252,
   und aus „Müller" wird „MÃ¼ller". Deshalb wird Text hier selbst
   entschlüsselt: erst UTF-8, und nur wenn das nicht aufgeht, die alte
   Windows-Tabelle. */
function meldImpMappe(puffer){
  var bytes=new Uint8Array(puffer);
  if(bytes.length>1&&bytes[0]===0x50&&bytes[1]===0x4b) return XLSX.read(bytes,{type:'array'});
  var text=null;
  if(window.TextDecoder){
    try{ text=new TextDecoder('utf-8',{fatal:true}).decode(bytes); }
    catch(e){
      try{ text=new TextDecoder('windows-1252').decode(bytes); }catch(e2){ text=null; }
    }
  }
  if(text===null) return XLSX.read(bytes,{type:'array'});
  if(text.charCodeAt(0)===0xFEFF) text=text.slice(1);
  return XLSX.read(text,{type:'string'});
}

function meldImpMeldung(klasse,text){
  $('#mimp-ergebnis').html('<div class="i-notice i-notice-'+klasse+'">'+esc(text)+'</div>');
  $('#mimp-uebernehmen').prop('disabled',true);
}

$('#meld-import').on('click',function(){
  if(!Meld.basis){ toast('Die Auswahllisten sind noch nicht geladen. Bitte kurz warten.','err'); return; }
  MeldImp.daten=null;
  meldWettkaempfeFuellen('#mimp-wk');
  $('#mimp-wk').val($('#meld-wk').val()||'');
  meldMannschaftenFuellen($('#mimp-wk').val(),'#mimp-mann');
  $('#mimp-mann').val($('#meld-mann').val()||'');
  $('#mimp-datei').val('');
  $('#mimp-dateiname').text('');
  $('#mimp-ergebnis').empty();
  $('#mimp-uebernehmen').prop('disabled',true);
  openModal('m-meld-imp');
});

$('#mimp-wk').on('change',function(){
  meldMannschaftenFuellen($(this).val(),'#mimp-mann');
  meldImpLesen();
});

// Die Namen werden im Kader der gewählten Mannschaft gesucht — wechselt
// sie, muss neu zugeordnet werden.
$('#mimp-mann').on('change',function(){ meldImpLesen(); });

$('#mimp-datei').on('change',function(){
  var f=this.files&&this.files[0];
  $('#mimp-dateiname').text(f?f.name:'');
  MeldImp.daten=null;
  $('#mimp-uebernehmen').prop('disabled',true);
  if(f) meldImpLesen(); else $('#mimp-ergebnis').empty();
});

function meldImpLesen(){
  var el=$('#mimp-datei')[0];
  var datei=el&&el.files&&el.files[0];
  if(!datei) return;
  MeldImp.daten=null;
  var mann=parseInt($('#mimp-mann').val(),10)||0;
  if(!mann){
    meldImpMeldung('a','Bitte zuerst die Mannschaft wählen — die Namen aus der Datei werden in ihrem Kader gesucht.');
    return;
  }
  $('#mimp-ergebnis').html('<div class="i-laedt i-spin">Datei wird gelesen…</div>');
  $('#mimp-uebernehmen').prop('disabled',true);

  ladeXLSX(function(ok){
    if(!ok||typeof XLSX==='undefined'){
      meldImpMeldung('r','Die Excel-Bibliothek konnte nicht geladen werden. Bitte Seite neu laden.');
      return;
    }
    var fr=new FileReader();
    fr.onerror=function(){ meldImpMeldung('r','Die Datei konnte nicht gelesen werden.'); };
    fr.onload=function(e){
      var aoa=null;
      try{
        var wb=meldImpMappe(e.target.result);
        var blatt=wb&&wb.SheetNames&&wb.SheetNames[0];
        if(!blatt) throw new Error('kein Blatt');
        aoa=XLSX.utils.sheet_to_json(wb.Sheets[blatt],{header:1,raw:false,defval:''});
      }catch(err){
        meldImpMeldung('r','Diese Datei konnte nicht gelesen werden. Erwartet wird eine Excel- oder CSV-Datei.');
        return;
      }
      var zeilen=meldImpZeilen(aoa||[]);
      if(!zeilen){
        meldImpMeldung('r','Die Zeile mit den Spaltenüberschriften wurde nicht gefunden. Gebraucht wird eine Spalte „Schwimmer/in" und dazu mindestens eine von „Abschnitt", „WettkampfNr.", „Strecke" oder „Meldezeit".');
        return;
      }
      if(!zeilen.length){
        meldImpMeldung('r','Unter den Überschriften steht keine einzige Startzeile.');
        return;
      }
      ajax('lsv07i_meld_import',{mannschaft_id:mann,zeilen:JSON.stringify(zeilen)}).done(function(r){
        if(!r||!r.success){ meldImpMeldung('r',(r&&r.data&&r.data.message)||'Fehler.'); return; }
        MeldImp.daten=r.data||null;
        meldImpVorschau();
      }).fail(function(xhr){ meldImpMeldung('r',errMsg(xhr)); });
    };
    fr.readAsArrayBuffer(datei);
  });
}

function meldImpVorschau(){
  var d=MeldImp.daten;
  if(!d){ $('#mimp-ergebnis').empty(); return; }
  var z=d.zusammenfassung||{};
  var strecken=(Meld.basis&&Meld.basis.strecken)||{};
  var starts=parseInt(z.starts,10)||0;
  var staffeln=parseInt(z.staffeln,10)||0;
  var offen=parseInt(z.offen,10)||0;
  var gut=starts+staffeln;

  var h='<div class="i-notice i-notice-'+(gut?'g':'r')+'">'
    +gut+(gut===1?' Zeile':' Zeilen')+' werden übernommen'
    +(staffeln?' — davon '+staffeln+(staffeln===1?' Staffel':' Staffeln'):'')
    +'.</div>';
  if(offen){
    h+='<div class="i-notice i-notice-a">'+offen+(offen===1?' Zeile wird':' Zeilen werden')
      +' nicht übernommen — der Name ist im Kader dieser Mannschaft nicht zu finden.</div>';
  }

  // Fünf Spalten statt sieben: Abschnitt und Nummer gehören zusammen,
  // die Meldezeit steht unter der Strecke. Sieben Spalten quetschen sich
  // im Dialog so weit, dass jeder Name umbricht.
  h+='<div class="i-twrap" style="max-height:320px;overflow:auto">'
    +'<table class="i-tbl meld-imp-tab"><thead><tr>'
    +'<th>Zeile</th><th>Name</th><th>Abschnitt&nbsp;·&nbsp;Nr.</th>'
    +'<th>Strecke</th><th>Status</th></tr></thead><tbody>';
  $.each(d.zeilen||[],function(i,r){
    var art={ok:['g','Passt'],hinweis:['a','Prüfen'],staffel:['b','Staffel'],
              unbekannt:['r','Nicht gefunden'],mehrdeutig:['r','Mehrdeutig']}[r.status]||['a','Prüfen'];
    var kennung=[r.abschnitt||'–',r.wettkampf_nr||'–'].join(' · ');
    h+='<tr><td data-label="Zeile" class="meld-imp-eng">'+(parseInt(r.zeile,10)||'')+'</td>'
      +'<td data-label="Name">'+esc(r.status==='staffel'?'Staffel':(r.name||r.datei_name||''))
      +(r.datei_name&&r.name&&r.datei_name!==r.name&&r.status!=='staffel'
        ?'<div class="i-muted" style="font-size:11px">Datei: '+esc(r.datei_name)+'</div>':'')
      +'</td>'
      +'<td data-label="Abschnitt · Nr." class="meld-imp-eng">'+esc(kennung)+'</td>'
      +'<td data-label="Strecke">'+esc(meldStreckeAnzeige(r.strecke,strecken))
      +(r.meldezeit?'<div class="i-muted" style="font-size:11px">'+esc(meldZeitAnz(r.meldezeit)||r.meldezeit)+'</div>':'')
      +'</td>'
      +'<td data-label="Status"><span class="i-bdg i-bdg-'+art[0]+'">'+esc(art[1])+'</span>'
      +(r.hinweis?'<div class="i-muted" style="font-size:11px;margin-top:3px">'+esc(r.hinweis)+'</div>':'')
      +'</td></tr>';
  });
  h+='</tbody></table></div>';

  $('#mimp-ergebnis').html(h);
  $('#mimp-uebernehmen').prop('disabled',!gut);
}

$('#mimp-uebernehmen').on('click',function(){
  var d=MeldImp.daten;
  if(!d) return;
  var wk=parseInt($('#mimp-wk').val(),10)||0;
  var mann=parseInt($('#mimp-mann').val(),10)||0;
  if(!wk){ feldFehler('Bitte einen Wettkampf wählen.','#mimp-wk'); return; }
  if(!mann){ feldFehler('Bitte eine Mannschaft wählen.','#mimp-mann'); return; }

  var $b=$(this).beschaeftigt('…');
  var fertig=function(){ $b.frei('Übernehmen'); };

  ajax('lsv07i_meld_save_kopf',{ wettkampf_id:wk, mannschaft_id:mann }).done(function(r){
    if(!r||!r.success){ toast((r&&r.data&&r.data.message)||'Fehler.','err'); fertig(); return; }
    Meld.kopf=(r.data&&r.data.kopf)||null;
    if(!Meld.kopf){ toast('Die Meldung kam unvollständig zurück. Bitte Seite neu laden.','err'); fertig(); return; }
    var zeilen=[], genommen=0, weg=0;
    $.each(d.zeilen||[],function(i,r2){
      if(parseInt(r2.ist_staffel,10)===1){
        zeilen.push({ist_staffel:true,schwimmer_id:0,name:'',jahrgang:'',
          abschnitt:r2.abschnitt||'',wettkampf_nr:r2.wettkampf_nr||'',
          strecke:r2.strecke||'',meldezeit:'',attest_bis:''});
        genommen++; return;
      }
      var sid=parseInt(r2.schwimmer_id,10)||0;
      if(!sid){ weg++; return; }
      zeilen.push({schwimmer_id:sid,name:r2.name||'',jahrgang:r2.jahrgang||'',
        abschnitt:r2.abschnitt||'',wettkampf_nr:r2.wettkampf_nr||'',
        strecke:r2.strecke||'',meldezeit:r2.meldezeit||'',attest_bis:r2.attest_bis||''});
      genommen++;
    });
    // Schritt 1 nachziehen, damit ein Zurück-Sprung dasselbe zeigt
    $('#meld-wk').val(wk);
    meldMannschaftenFuellen(wk);
    $('#meld-mann').val(mann);
    closeModal('m-meld-imp',true);
    meldLaden(zeilen);
    toast(genommen+(genommen===1?' Zeile':' Zeilen')+' übernommen'
      +(weg?', '+weg+' übersprungen':'')+' — zum Sichern auf Speichern tippen.');
    fertig();
  }).fail(function(xhr){ toast(errMsg(xhr),'err'); fertig(); });
});

/* ══ ATTESTE ════════════════════════════════════════════════════════
   Mannschaft für Mannschaft, darin jede Person: Ablaufdatum direkt im
   Feld, Zustand, angehängtes Attest, Archiv der älteren und — wenn es
   abgelaufen ist oder bald abläuft — eine Erinnerung an die
   Kontaktperson.

   Das Datum wird gespeichert, sobald das Feld verlassen wird. Es liegt
   in derselben Spalte, aus der die Akte, die Meldungen und die
   nächtliche Erinnerung lesen — hier wird nichts Zweites geführt.    */

var ATT = {
  basis:  null,   // Mannschaften, Zustände, Rechte
  daten:  null,   // zuletzt geladene Liste
  laedt:  false
};

function attDarfSchreiben(){ return !!(ATT.basis && ATT.basis.darf_schreiben); }
function attDarfMailen(){ return !!(ATT.basis && ATT.basis.darf_mailen); }

function attOeffnen(){
  if(ATT.basis){ attLaden(); return; }
  skel($('#attv-liste'),'rows',5);
  ajax('lsv07i_attv_basis').done(function(r){
    if(!r||!r.success){
      $('#attv-liste').html('<div class="i-notice i-notice-r">'+esc((r&&r.data&&r.data.message)||'Fehler.')+'</div>');
      return;
    }
    ATT.basis=r.data||{};
    var h='<option value="">Alle Mannschaften</option>';
    $.each(ATT.basis.mannschaften||[],function(i,m){
      h+='<option value="'+m.id+'">'+esc(m.name)+'</option>';
    });
    $('#attv-mann').html(h);
    // Die Standardmannschaft gilt auch hier — dieselbe Frage, dieselbe Person.
    var standard=parseInt(window.LSV07I&&LSV07I.standard_mannschaft,10)||0;
    if(standard&&$('#attv-mann option[value="'+standard+'"]').length) $('#attv-mann').val(standard);
    attLaden();
  }).fail(function(xhr){
    $('#attv-liste').html('<div class="i-notice i-notice-r">'+esc(errMsg(xhr))+'</div>');
  });
}

$('#attv-laden').on('click',function(){ attLaden(); });
$('#attv-mann, #attv-zustand').on('change',function(){ attLaden(); });
$('#attv-suche').on('keydown',function(e){ if(e.key==='Enter') attLaden(); });

function attLaden(){
  if(ATT.laedt) return;
  ATT.laedt=true;
  skel($('#attv-liste'),'rows',5);
  ajax('lsv07i_attv_liste',{
    mannschaft_id:parseInt($('#attv-mann').val(),10)||0,
    zustand:$('#attv-zustand').val()||'',
    suche:$('#attv-suche').val()||''
  }).done(function(r){
    if(!r||!r.success){
      $('#attv-liste').html('<div class="i-notice i-notice-r">'+esc((r&&r.data&&r.data.message)||'Fehler.')+'</div>');
      $('#attv-kacheln').hide();
      return;
    }
    ATT.daten=r.data||{};
    attRendern();
  }).fail(function(xhr){
    $('#attv-liste').html('<div class="i-notice i-notice-r">'+esc(errMsg(xhr))+'</div>');
  }).always(function(){ ATT.laedt=false; });
}

function attRendern(){
  var d=ATT.daten||{};
  var zust=(ATT.basis&&ATT.basis.zustaende)||{};
  var gruppen=d.mannschaften||[];

  // Kacheln: wie viele in welchem Zustand
  var kh='';
  $.each(zust,function(k,name){
    kh+='<div class="attv-kachel '+esc(k)+'"><div class="attv-kachel-zahl">'
      +((d.zahl&&d.zahl[k])||0)+'</div><div class="attv-kachel-txt">'+esc(name)+'</div></div>';
  });
  $('#attv-kacheln').html(kh).show();

  if(!gruppen.length){
    $('#attv-liste').html('<span class="i-muted">Keine Sportlerin und kein Sportler passt zu dieser Auswahl.</span>');
    return;
  }

  var darf=attDarfSchreiben();
  var mail=attDarfMailen();
  var h='';
  $.each(gruppen,function(i,g){
    h+='<div class="attv-gruppe"><div class="attv-gruppe-kopf">'+esc(g.name)
      +' <span class="i-bdg i-bdg-b">'+(g.schwimmer||[]).length+'</span></div>'
      +'<div class="i-twrap"><table class="i-tbl attv-tbl"><thead><tr>'
      +'<th>Name</th><th>Gültig bis</th><th>Zustand</th><th>Attest</th><th>Archiv</th><th></th>'
      +'</tr></thead><tbody>';
    $.each(g.schwimmer||[],function(j,s){
      h+=attZeile(s,zust,darf,mail);
    });
    h+='</tbody></table></div></div>';
  });
  $('#attv-liste').html(h);
}

function attZeile(s,zust,darf,mail){
  var st=s.status||'keines';
  var marke={gueltig:'g',laeuft_ab:'a',abgelaufen:'r',keines:'a'}[st]||'a';
  var h='<tr data-id="'+s.id+'">'
    +'<td data-label="Name"><strong>'+esc(s.name)+'</strong>'
    +(s.jahrgang?' <span class="i-muted" style="font-size:11px">'+s.jahrgang+'</span>':'')
    +((s.auch&&s.auch.length)?'<div class="i-muted attv-auch" style="font-size:11px">auch in '+esc(s.auch.join(', '))+'</div>':'')+'</td>'
    +'<td data-label="Gültig bis"><input type="date" class="i-ctl attv-datum '+esc(st)+'"'
    +' data-id="'+s.id+'" value="'+esc(s.datum||'')+'" data-no-save'
    +' aria-label="Attest gültig bis — '+esc(s.name)+'"'+(darf?'':' disabled')+'></td>'
    +'<td data-label="Zustand" class="attv-eng"><span class="i-bdg i-bdg-'+marke+'">'
    +esc(zust[st]||st)+'</span></td>'
    +'<td data-label="Attest">'+attDateiZelle(s,darf)+'</td>'
    +'<td data-label="Archiv" class="attv-eng">'
    +(s.archiv>0
      ?'<button type="button" class="i-btn i-btn-g i-btn-sm attv-archiv" data-id="'+s.id+'"'
        +' data-name="'+esc(s.name)+'">'+s.archiv+' ältere</button>'
      :'<span class="i-muted">—</span>')
    +'</td>'
    +'<td data-label="" class="attv-eng"><div class="attv-aktionen">'
    +(mail&&st!=='gueltig'
      ?'<button type="button" class="i-btn i-btn-p i-btn-sm attv-mail" data-id="'+s.id+'"'
        +(s.empfaenger?'':' disabled')
        +' title="'+(s.empfaenger
            ?esc('Erinnerung an '+s.empfaenger+(parseInt(s.an_kontakt,10)===1?' (Kontaktperson'+(s.kontakt_name?': '+s.kontakt_name:'')+')':''))
            :'Keine E-Mail-Adresse hinterlegt')+'">Erinnern</button>'
      :'')
    +'</div></td></tr>';
  return h;
}

function attDateiZelle(s,darf){
  var h='<div class="attv-datei">';
  if(s.datei){
    h+='<a class="i-btn i-btn-g i-btn-sm" href="'+esc(attDateiUrl(s.datei.id))+'"'
      +' title="'+esc(s.datei.name+' · '+attGroesse(s.datei.groesse)
        +(s.datei.am?' · '+de(String(s.datei.am).slice(0,10)):'')
        +(s.datei.von?' · '+s.datei.von:''))+'">Öffnen</a>'
      +'<span class="attv-datei-name i-muted">'+esc(s.datei.name)+'</span>';
    if(darf){
      h+='<button type="button" class="i-btn i-btn-r i-btn-sm attv-del" data-id="'+s.datei.id+'"'
        +' data-sid="'+s.id+'" title="Dieses Attest löschen">Löschen</button>';
    }
  }else{
    h+='<span class="i-muted">kein Attest hinterlegt</span>';
  }
  if(darf){
    h+='<label class="i-btn i-btn-g i-btn-sm attv-hochladen">'+(s.datei?'Ersetzen':'Hochladen')
      +'<input type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"'
      +' data-id="'+s.id+'"></label>';
  }
  return h+'</div>';
}

function attDateiUrl(id){
  return LSV07I.ajax_url+'?action=lsv07i_attv_datei&id='+encodeURIComponent(id)
    +'&nonce='+encodeURIComponent(LSV07I.nonce);
}

function attGroesse(bytes){
  bytes=parseInt(bytes,10)||0;
  if(bytes>=1048576) return (Math.round(bytes/104857.6)/10)+' MB';
  return Math.max(1,Math.round(bytes/1024))+' kB';
}

/* ── Datum ändern ─────────────────────────────────────────────────── */

// Gespeichert wird, wenn das Feld verlassen wird oder der Wert sich
// ändert — nicht bei jedem Tastendruck, sonst stünden auf dem Weg zum
// fertigen Datum lauter halbe Jahreszahlen in der Datenbank.
$(document).on('change','.attv-datum',function(){
  if(!attDarfSchreiben()) return;
  var $f=$(this);
  var sid=parseInt($f.data('id'),10)||0;
  var wert=$f.val()||'';
  if(!sid) return;
  $f.prop('disabled',true);
  ajax('lsv07i_attv_datum',{schwimmer_id:sid,datum:wert}).done(function(r){
    if(!r||!r.success){ toast((r&&r.data&&r.data.message)||'Fehler.','err'); attLaden(); return; }
    // Zustand und Farbe sofort nachziehen, Kacheln und Knöpfe mit dem
    // nächsten Laden — ein Datum ändert auch die Zählung oben.
    // Steht die Person in mehreren Mannschaften, gibt es mehrere Zeilen —
    // alle ziehen mit.
    $('.attv-datum[data-id="'+sid+'"]').each(function(){
      $(this).val(wert).removeClass('gueltig laeuft_ab abgelaufen keines').addClass(r.data.status||'keines');
      attZustandZeigen($(this).closest('tr'),r.data.status);
    });
    toast(r.data.message||'Gespeichert.');
  }).fail(function(xhr){ toast(errMsg(xhr),'err'); })
    .always(function(){ $f.prop('disabled',false); });
});

function attZustandZeigen($tr,status){
  var zust=(ATT.basis&&ATT.basis.zustaende)||{};
  var marke={gueltig:'g',laeuft_ab:'a',abgelaufen:'r',keines:'a'}[status]||'a';
  $tr.find('td[data-label="Zustand"]').html('<span class="i-bdg i-bdg-'+marke+'">'
    +esc(zust[status]||status)+'</span>');
  // „Erinnern" gilt nur, solange etwas zu erinnern ist.
  var $mail=$tr.find('.attv-mail');
  if($mail.length) $mail.toggle(status!=='gueltig');
}

/* ── Hochladen ────────────────────────────────────────────────────── */

$(document).on('change','.attv-hochladen input[type=file]',function(){
  if(!attDarfSchreiben()) return;
  var el=this;
  var sid=parseInt($(el).data('id'),10)||0;
  var datei=el.files&&el.files[0];
  if(!sid||!datei) return;

  var grenze=((ATT.basis&&ATT.basis.max_mb)||5)*1024*1024;
  if(datei.size>grenze){
    toast('Die Datei ist zu groß (höchstens '+((ATT.basis&&ATT.basis.max_mb)||5)+' MB).','err');
    el.value='';
    return;
  }

  var $tr=$(el).closest('tr');
  var $knopf=$(el).closest('.attv-hochladen');
  var vorher=$knopf.contents().filter(function(){ return this.nodeType===3; }).text();
  $knopf.contents().filter(function(){ return this.nodeType===3; }).first().replaceWith('Lädt hoch…');

  var fd=new FormData();
  fd.append('action','lsv07i_attv_upload');
  fd.append('nonce',LSV07I.nonce);
  fd.append('schwimmer_id',sid);
  fd.append('datei',datei);
  // Das Datum aus der Zeile gleich mitschicken — beim Hochladen steht es
  // meist schon daneben.
  fd.append('datum',$tr.find('.attv-datum').val()||'');

  startLoader();
  $.ajax({
    url:LSV07I.ajax_url, type:'POST', data:fd,
    processData:false, contentType:false, dataType:'json', timeout:60000
  }).done(function(r){
    if(!r||!r.success){ toast((r&&r.data&&r.data.message)||'Hochladen fehlgeschlagen.','err'); return; }
    toast(r.data.message||'Attest hochgeladen.');
    attLaden();
  }).fail(function(xhr){
    toast(errMsg(xhr),'err');
  }).always(function(){
    stopLoader();
    el.value='';
    $knopf.contents().filter(function(){ return this.nodeType===3; }).first()
      .replaceWith(vorher||'Hochladen');
  });
});

/* ── Löschen ──────────────────────────────────────────────────────── */

$(document).on('click','.attv-del',function(){
  if(!attDarfSchreiben()) return;
  if(!confirm('Dieses Attest löschen?\n\nGibt es ältere im Archiv, rückt das jüngste nach.')) return;
  var $b=$(this).beschaeftigt('…');
  ajax('lsv07i_attv_del',{id:$b.data('id')}).done(function(r){
    if(!r||!r.success){
      toast((r&&r.data&&r.data.message)||'Fehler.','err');
      $b.frei('Löschen');
      return;
    }
    toast(r.data.message||'Gelöscht.');
    attLaden();
  }).fail(function(xhr){
    toast(errMsg(xhr),'err');
    $b.frei('Löschen');
  });
});

/* ── Archiv ───────────────────────────────────────────────────────── */

$(document).on('click','.attv-archiv',function(){
  var sid=parseInt($(this).data('id'),10)||0;
  if(!sid) return;
  $('#m-attv-archiv-ttl').text('Archiv — '+($(this).data('name')||''));
  $('#attv-archiv-inhalt').html('<div class="i-laedt i-spin">Wird geladen…</div>');
  openModal('m-attv-archiv');
  ajax('lsv07i_attv_archiv',{schwimmer_id:sid}).done(function(r){
    if(!r||!r.success){
      $('#attv-archiv-inhalt').html('<div class="i-notice i-notice-r">'
        +esc((r&&r.data&&r.data.message)||'Fehler.')+'</div>');
      return;
    }
    var liste=(r.data&&r.data.dateien)||[];
    if(!liste.length){
      $('#attv-archiv-inhalt').html('<span class="i-muted">Im Archiv liegt nichts.</span>');
      return;
    }
    var darf=attDarfSchreiben();
    var h='<div class="mb-liste">';
    $.each(liste,function(i,f){
      h+='<div class="mb-eintrag"><div class="mb-eintrag-txt">'
        +'<div class="mb-eintrag-kopf">'+esc(f.name)+'</div>'
        +'<div class="mb-eintrag-sub">'+esc(attGroesse(f.groesse))
        +(f.am?' · '+esc(de(String(f.am).slice(0,10))):'')
        +(f.von?' · '+esc(f.von):'')+'</div></div>'
        +'<div class="mb-eintrag-akt">'
        +'<a class="i-btn i-btn-g i-btn-sm" href="'+esc(attDateiUrl(f.id))+'">Öffnen</a>'
        +(darf?'<button type="button" class="i-btn i-btn-r i-btn-sm attv-arch-del" data-id="'+f.id
          +'" data-sid="'+sid+'">Löschen</button>':'')
        +'</div></div>';
    });
    $('#attv-archiv-inhalt').html(h+'</div>');
  }).fail(function(xhr){
    $('#attv-archiv-inhalt').html('<div class="i-notice i-notice-r">'+esc(errMsg(xhr))+'</div>');
  });
});

$(document).on('click','.attv-arch-del',function(){
  if(!attDarfSchreiben()) return;
  if(!confirm('Dieses archivierte Attest endgültig löschen?')) return;
  var $b=$(this).beschaeftigt('…');
  var sid=$b.data('sid');
  ajax('lsv07i_attv_del',{id:$b.data('id')}).done(function(r){
    if(!r||!r.success){
      toast((r&&r.data&&r.data.message)||'Fehler.','err');
      $b.frei('Löschen');
      return;
    }
    toast(r.data.message||'Gelöscht.');
    $('.attv-archiv[data-id="'+sid+'"]').trigger('click');
    attLaden();
  }).fail(function(xhr){
    toast(errMsg(xhr),'err');
    $b.frei('Löschen');
  });
});

/* ── Erinnerung ───────────────────────────────────────────────────── */

$(document).on('click','.attv-mail',function(){
  if(!attDarfMailen()) return;
  var $b=$(this).beschaeftigt('…');
  ajax('lsv07i_attv_mail',{schwimmer_id:$b.data('id')}).done(function(r){
    if(!r||!r.success){ toast((r&&r.data&&r.data.message)||'Fehler.','err'); return; }
    toast(r.data.message||'Erinnerung gesendet.');
  }).fail(function(xhr){ toast(errMsg(xhr),'err'); })
    .always(function(){ $b.frei('Erinnern'); });
});

/* ══ MANNSCHAFTSBUCH ════════════════════════════════════════════════
   Ein Trainingstag auf einer Seite: Anwesenheit mit sechs Zuständen,
   Dokumentation, Vermerke und Aufgaben. Bahnenbelegung und Statistik
   sind eigene Ansichten — beides braucht Platz und hat in der täglichen
   Erfassung nichts verloren.

   Gespeichert wird sofort: jeder Zustand, jeder Eintrag, jede
   verschobene Person. Ein Trainingsbuch, das erst auf einen
   Speichern-Knopf wartet, verliert am Beckenrand zu leicht etwas.    */

var MB = {
  basis:      null,   // Mannschaften, Zustände, Arten, Rechte
  mannschaft: 0,
  datum:      '',
  tag:        null,   // der geladene Trainingstag
  schwimmer:  [],
  trainer:    [],     // Trainer des Tages samt Stand der Abrechnung
  zustand:    {},     // schwimmer_id → {status, altbestand}
  eintraege:  [],     // Vermerke und Aufgaben des Tages
  ansicht:    '',     // anw (Heute) | mann (Mannschaft); leer: gemerkte bzw. erste
  bahnen:     [],     // [{name, schwimmer:[id]}]
  offen:      [],     // noch nicht zugeteilt
  vorlage:    null,
  gewaehlt:   0,      // angetippte Person in der Bahnenansicht
  bahnTimer:  null
};

function mbDarfSchreiben(){ return !!(MB.basis && MB.basis.darf_schreiben); }

// Beim Öffnen des Tabs: erst die Auswahllisten, dann der Tag.
function mbOeffnen(){
  if(MB.basis){ mbTagLaden(); return; }
  skel($('#mb-anw'),'rows',4);
  mbBasisHolen(mbTagLaden);
}

/** Die Auswahllisten (Mannschaften, Arten, Rechte) einmal holen. Das
    Mannschaftsbuch und Wettkämpfe → Anwesenheit teilen sie; wer zuerst
    fragt, lädt, wer währenddessen fragt, wartet mit. */
function mbBasisHolen(fertig){
  if(MB.basis){ fertig(); return; }
  if(MB.basisWarten){ MB.basisWarten.push(fertig); return; }
  MB.basisWarten=[fertig];
  ajax('lsv07i_mb_basis').done(function(r){
    var warten=MB.basisWarten||[]; MB.basisWarten=null;
    if(!r||!r.success){ toast((r&&r.data&&r.data.message)||'Fehler.','err'); return; }
    MB.basis=r.data||{};
    mbBasisEinrichten();
    $.each(warten,function(_,f){ f(); });
  }).fail(function(xhr){ MB.basisWarten=null; toast(errMsg(xhr),'err'); });
}

/** Vorauswahl: die selbst festgelegte Standardmannschaft. Gibt es keine
    und steht ohnehin nur eine zur Wahl, dann diese — eine Wahl mit einem
    Eintrag ist keine. */
function mbVorauswahl(){
  var liste=(MB.basis&&MB.basis.mannschaften)||[];
  var standard=parseInt(MB.basis&&MB.basis.standard,10)||0;
  var kennt=$.grep(liste,function(m){ return parseInt(m.id,10)===standard; }).length>0;
  if(standard&&kennt) return standard;
  if(liste.length===1) return parseInt(liste[0].id,10)||0;
  return 0;
}

function mbBasisEinrichten(){
  var h='<option value="">Mannschaft wählen…</option>';
  $.each(MB.basis.mannschaften||[],function(i,m){
    h+='<option value="'+(parseInt(m.id,10)||0)+'">'+esc(m.name)+'</option>';
  });
  $('#mb-mann').html(h);
  var vor=mbVorauswahl();
  if(vor) $('#mb-mann').val(vor);
  mbStandardKnopf();
  mbArtenFuellen();
  if(!mbDarfSchreiben()){
    $('#mb-doku').prop('disabled',true);
    $('#mb-doku-save,#mb-v-neu,#mb-a-neu,#mb-bahn-save,#mb-bahn-vorlage,#mb-bahn-mehr,#mb-bahn-weniger').hide();
  }
}

/* ── Standardmannschaft ───────────────────────────────────────────────
   Wer mehrere Mannschaften betreut, soll die, mit der er meistens
   arbeitet, nicht jedes Mal neu auswählen müssen. Der Schalter neben der
   Beschriftung merkt sich die gerade gewählte Mannschaft; ein zweiter
   Druck nimmt die Festlegung wieder zurück.                           */

function mbStandardKnopf(){
  var $k=$('#mb-standard');
  if(!$k.length) return;
  var liste=(MB.basis&&MB.basis.mannschaften)||[];
  // Bei nur einer Mannschaft gibt es nichts festzulegen.
  if(liste.length<2){ $k.hide(); return; }
  var gewaehlt=parseInt($('#mb-mann').val(),10)||0;
  var standard=parseInt(MB.basis&&MB.basis.standard,10)||0;
  if(!gewaehlt){ $k.hide(); return; }
  var ist=gewaehlt===standard;
  $k.show().toggleClass('an',ist)
    .attr('title',ist?'Vorauswahl aufheben':'Diese Mannschaft künftig vorauswählen')
    .html('<span class="mb-stern" aria-hidden="true">'+(ist?'★':'☆')+'</span>'
      +(ist?'Standard':'Als Standard'));
}

$('#mb-standard').on('click',function(){
  var gewaehlt=parseInt($('#mb-mann').val(),10)||0;
  if(!gewaehlt) return;
  var standard=parseInt(MB.basis&&MB.basis.standard,10)||0;
  var neu=gewaehlt===standard?0:gewaehlt;
  var $k=$(this).prop('disabled',true);
  ajax('lsv07i_mb_standard',{mannschaft_id:neu}).done(function(r){
    if(!r||!r.success){ toast((r&&r.data&&r.data.message)||'Fehler.','err'); return; }
    if(MB.basis) MB.basis.standard=parseInt(r.data.mannschaft_id,10)||0;
    // Auch die übrigen Bereiche sollen die Vorauswahl kennen, ohne dass
    // die Seite neu geladen werden muss.
    if(window.LSV07I) LSV07I.standard_mannschaft=parseInt(r.data.mannschaft_id,10)||0;
    mbStandardKnopf();
    toast(r.data.message||'Gespeichert.');
  }).fail(function(xhr){ toast(errMsg(xhr),'err'); })
    .always(function(){ $k.prop('disabled',false); });
});

function mbArtenFuellen(){
  var v='';
  $.each((MB.basis&&MB.basis.vermerk_arten)||{},function(k,n){
    v+='<option value="'+esc(k)+'">'+esc(n)+'</option>';
  });
  $('#mb-v-art').html(v);
  var a='';
  $.each((MB.basis&&MB.basis.aufgabe_arten)||{},function(k,n){
    a+='<option value="'+esc(k)+'">'+esc(n)+'</option>';
  });
  $('#mb-a-art').html(a);
}

// Die Personenlisten der beiden Formulare und der Statistik
function mbPersonenFuellen(){
  var liste=MB.schwimmer||[];
  var opt='';
  $.each(liste,function(i,s){ opt+='<option value="'+s.id+'">'+esc(s.name)+'</option>'; });
  var vAlt=$('#mb-v-person').val(), aAlt=$('#mb-a-person').val(), sAlt=$('#mb-stat-person').val();
  $('#mb-v-person').html('<option value="0">Ganze Mannschaft</option>'+opt).val(vAlt||'0');
  $('#mb-a-person').html('<option value="">Person wählen…</option>'+opt).val(aAlt||'');
  $('#mb-stat-person').html('<option value="0">Ganze Mannschaft</option>'+opt).val(sAlt||'0');
}

/* ── Ansicht umschalten ───────────────────────────────────────────
   Zwei Reiter, ein Panel (9.31.0): „Heute" (der Trainingstag) und
   „Mannschaft" (Bahnen, Statistik, Mitglieder). Der Reiter bringt seine
   Ansicht als data-mb mit; die zuletzt gewählte merkt sich das Gerät. */
var MB_ANSICHT_KEY='lsv07i_mb_ansicht';
/* Frühere Einzelseiten, die jetzt Ansichten des Buchs sind. Atteste,
   Bestzeiten, Reflexion, Akte und Abzeichen sind seit 9.31.0 wieder
   eigene Reiter unter „Schwimmer". */
var MB_TEILE={'i-p-anw':'anw','i-p-mann':'mann'};
function mbGemerkt(){
  var w='';
  try{ w=localStorage.getItem(MB_ANSICHT_KEY)||''; }catch(e){}
  if(w==='verw') w='mann';                       // Name bis 9.30
  return (w==='anw'||w==='mann')?w:'';
}
function mbAnsicht(welche){
  var buch=$('#mb-ansicht-buch').length>0;      // Recht „Mannschaftsbuch"
  if(welche!=='anw'&&welche!=='mann') welche='anw';
  if(welche==='anw'&&!buch) welche='mann';
  MB.ansicht=welche;
  try{ localStorage.setItem(MB_ANSICHT_KEY,welche); }catch(e){}
  $('#mb-teil-anw').toggle(welche==='anw');
  $('#mb-teil-verw').toggle(welche==='mann');
  if(!buch) return;
  if(welche==='anw') mbOeffnen();
  else if(MB.basis) mbBahnenLaden(); else mbOeffnen();
}
/** Mannschaftsbuch öffnen: die Ansicht des Reiters, sonst die gemerkte. */
function mbStart(welche){
  if(welche!=='anw'&&welche!=='mann') welche=MB.ansicht||mbGemerkt()||'anw';
  mbAnsicht(welche);
}
/** Einen Reiter im Bereich Schwimmen öffnen — über den normalen Weg
    (Bereich zeigen, Gruppe stellen, Reiter klicken), damit dort alles
    geladen wird wie bei einem Klick von Hand. `mb` wählt bei den zwei
    Reitern des Mannschaftsbuchs den richtigen. */
function swReiterOeffnen(panelId,mb){
  var $sec=$('#i-sec-s');
  if(!$sec.length) return false;
  var $r=$sec.find('.i-subtabs .i-tab[data-panel="'+panelId+'"]'+(mb?'[data-mb="'+mb+'"]':'')).first();
  if(!$r.length) return false;
  lsvBereichZeigen('s');
  lsvGruppeAnzeigen($sec,$r.data('grp'));
  $r.trigger('click');
  return true;
}
/** Eine frühere Einzelseite des Buchs öffnen (Startseite, gemerkter Ort). */
function mbTeilOeffnen(panelId){
  var welche=MB_TEILE[panelId]; if(!welche) return false;
  return swReiterOeffnen('i-p-mb',welche);
}

/* ── Wettkämpfe → Anwesenheit (seit 9.31.0 eigener Reiter) ────────────
   Mannschaft und Tag stehen oben, GETRENNT vom Mannschaftsbuch (WKA):
   gespeichert wird nur für die hier gewählte Mannschaft. Hat sie an dem
   Tag einen Wettkampf, erscheint seine Liste. Angesehen wird ohne
   anzulegen (vorschau) — die Session entsteht erst mit dem ersten
   Eintrag, damit die Statistik keine Wettkampftage zählt, an denen
   niemand etwas erfasst hat. */
var MBWK={tage:[],tag:0,lauf:0,anlegen:null,geladen:false};
var WKA={mannschaft:0,datum:'',bereit:false,vorgabe:null};

function wkaStart(){
  if(!$('#i-p-wk-anw').length) return;
  if(!MB.basis) skel($('#anw-eintraege'),'rows',3);
  mbBasisHolen(function(){
    if(!WKA.bereit){
      var h='<option value="">Mannschaft wählen…</option>';
      $.each(MB.basis.mannschaften||[],function(i,m){
        h+='<option value="'+(parseInt(m.id,10)||0)+'">'+esc(m.name)+'</option>';
      });
      $('#wka-mann').html(h);
      var vor=parseInt($('#mb-mann').val(),10)||mbVorauswahl();
      if(vor) $('#wka-mann').val(vor);
      WKA.bereit=true;
    }
    if(WKA.vorgabe){
      if($('#wka-mann option[value="'+WKA.vorgabe.mannschaft+'"]').length) $('#wka-mann').val(WKA.vorgabe.mannschaft);
      if(WKA.vorgabe.datum) $('#wka-datum').val(WKA.vorgabe.datum);
      WKA.vorgabe=null;
    }
    wkaLaden();
  });
}
function wkaLaden(){
  WKA.mannschaft=parseInt($('#wka-mann').val(),10)||0;
  WKA.datum=$('#wka-datum').val()||'';
  mbWkLaden();
}
$('#wka-mann,#wka-datum').on('change',function(){ if(WKA.bereit) wkaLaden(); });
$('#wka-heute').on('click',function(){ $('#wka-datum').val(mbHeute()); if(WKA.bereit) wkaLaden(); });
$('#wka-zurueck').on('click',function(){ $('#wka-datum').val(datumSchieben($('#wka-datum').val(),-1)); if(WKA.bereit) wkaLaden(); });
$('#wka-vor').on('click',function(){ $('#wka-datum').val(datumSchieben($('#wka-datum').val(),1)); if(WKA.bereit) wkaLaden(); });

/** Kein Wettkampf, wird geladen oder Liste da. */
function wkaStatus(){
  var kein=MBWK.geladen&&!MBWK.tage.length;
  $('#mb-wk-kein').toggle(kein);
  $('#mb-wk-status').toggle(!kein&&MBWK.geladen);
  if(kein){ $('#anw-eintraege').empty(); $('#mb-wk-wahl').hide(); $('#anw-form-titel').text('Wettkampf'); }
}
function mbWkLaden(){
  var $k=$('#mb-wk'); if(!$k.length) return;
  curWkAnwId=null; MBWK.tag=0; MBWK.anlegen=null; MBWK.tage=[]; MBWK.geladen=false;
  var lauf=++MBWK.lauf;
  $('#mb-wk-wahl').hide(); $('#mb-wk-kein,#mb-wk-status').hide();
  if(!WKA.mannschaft||!WKA.datum){
    $('#anw-eintraege').html('<span class="i-muted">Mannschaft und Datum wählen.</span>');
    return;
  }
  skel($('#anw-eintraege'),'rows',3);
  ajax('lsv07i_wk_anw_am',{mannschaft_id:WKA.mannschaft,datum:WKA.datum},{still:true}).done(function(r){
    if(lauf!==MBWK.lauf) return;
    var tage=(r&&r.success&&r.data&&r.data.tage)||[];
    MBWK.tage=tage; MBWK.geladen=true;
    wkaStatus();
    if(!tage.length) return;
    var h='';
    if(tage.length>1){
      $.each(tage,function(_,t){
        h+='<button type="button" class="i-btn i-btn-g i-btn-sm mb-wk-tag" data-tag="'+(parseInt(t.tag_id,10)||0)+'">'+esc(t.wettkampf_name)+'</button> ';
      });
    }
    $('#mb-wk-wahl').html(h).toggle(tage.length>1);
    $('#anw-form-titel').text('Wettkampf');
    mbWkTag(parseInt(tage[0].tag_id,10)||0);
  }).fail(function(){ if(lauf===MBWK.lauf){ MBWK.geladen=true; MBWK.tage=[]; wkaStatus(); } });
}
$(document).on('click','.mb-wk-tag',function(){ mbWkTag(parseInt($(this).data('tag'),10)||0); });
function mbWkTag(tagId){
  if(!tagId) return;
  MBWK.tag=tagId; curWkAnwId=null; curSid=null; MBWK.anlegen=null;
  $('.mb-wk-tag').each(function(){
    var an=parseInt($(this).data('tag'),10)===tagId;
    $(this).toggleClass('i-btn-p',an).toggleClass('i-btn-g',!an).attr('aria-pressed',an?'true':'false');
  });
  var lauf=MBWK.lauf;
  skel($('#anw-eintraege'),'rows',3);
  ajax('lsv07i_wk_anw_get',{wettkampf_tag_id:tagId,mannschaft_id:WKA.mannschaft,vorschau:1}).done(function(r){
    if(lauf!==MBWK.lauf||MBWK.tag!==tagId) return;
    if(!r||!r.success){ $('#anw-eintraege').html('<span class="i-muted">'+esc((r&&r.data&&r.data.message)||'Fehler.')+'</span>'); return; }
    curWkAnwId=r.data.anwesenheit?parseInt(r.data.anwesenheit.id,10):null;
    renderWkAnwForm(r.data);
    if(!curWkAnwId) $('#anw-save-status .txt').text('Noch nichts erfasst');
  }).fail(function(xhr){ $('#anw-eintraege').html('<span class="i-muted">'+esc(errMsg(xhr))+'</span>'); });
}
/** Die Session beim ersten Eintrag anlegen — einmal, auch bei schnellen Klicks. */
function wkAnwSicherstellen(fertig){
  if(curWkAnwId){ fertig(); return; }
  if(!MBWK.tag) return;
  if(MBWK.anlegen){ MBWK.anlegen.push(fertig); return; }
  MBWK.anlegen=[fertig];
  var tag=MBWK.tag, lauf=MBWK.lauf;
  ajax('lsv07i_wk_anw_get',{wettkampf_tag_id:tag,mannschaft_id:WKA.mannschaft}).done(function(r){
    var warten=MBWK.anlegen||[]; MBWK.anlegen=null;
    if(MBWK.tag!==tag||MBWK.lauf!==lauf) return;   // inzwischen andere Mannschaft/anderer Tag
    if(!r||!r.success||!r.data.anwesenheit){ toast((r&&r.data&&r.data.message)||'Die Anwesenheit konnte nicht angelegt werden.','err'); anwSaveStatus('error'); return; }
    curWkAnwId=parseInt(r.data.anwesenheit.id,10);
    $.each(warten,function(_,f){ f(); });
  }).fail(function(xhr){ MBWK.anlegen=null; toast(errMsg(xhr),'err'); anwSaveStatus('error',errMsg(xhr)); });
}

/* Hat die Mannschaft am Tag des Buchs einen Wettkampf, steht oben ein
   Hinweis — mit Sprung zu Wettkämpfe → Anwesenheit für dieselbe
   Mannschaft und denselben Tag, wenn der Reiter freigegeben ist. */
var MBH={lauf:0};
function mbWkHinweis(){
  var $h=$('#mb-wk-hinweis'); if(!$h.length) return;
  var lauf=++MBH.lauf;
  $h.hide().empty();
  if(!MB.mannschaft||!MB.datum) return;
  var mann=MB.mannschaft, datum=MB.datum;
  ajax('lsv07i_wk_anw_am',{mannschaft_id:mann,datum:datum},{still:true}).done(function(r){
    if(lauf!==MBH.lauf) return;
    var tage=(r&&r.success&&r.data&&r.data.tage)||[];
    if(!tage.length) return;
    var namen=$.map(tage,function(t){ return esc(t.wettkampf_name||'Wettkampf'); }).join(', ');
    var kann=$('#i-sec-s .i-subtabs .i-tab[data-panel="i-p-wk-anw"]').length>0;
    $h.html('An diesem Tag hat die Mannschaft Wettkampf: <strong>'+namen+'</strong>.'
      +(kann?' <button type="button" class="i-btn i-btn-p i-btn-sm" id="mb-wk-hinweis-los" data-mann="'+mann+'" data-datum="'+esc(datum)+'">Zur Wettkampf-Anwesenheit</button>':''))
      .show();
  });
}
$(document).on('click','#mb-wk-hinweis-los',function(){
  WKA.vorgabe={mannschaft:parseInt($(this).data('mann'),10)||0,datum:String($(this).data('datum')||'')};
  if(!swReiterOeffnen('i-p-wk-anw')){ WKA.vorgabe=null; toast('Die Wettkampf-Anwesenheit ist für dieses Konto nicht freigegeben.','err'); }
});

/* ── Tag laden ────────────────────────────────────────────────────── */

$('#mb-mann').on('change',function(){ mbStandardKnopf(); mbTagLaden(); });
$('#mb-datum').on('change',function(){ mbTagLaden(); });
$('#mb-heute').on('click',function(){
  $('#mb-datum').val(mbHeute()); mbTagLaden();
});
$('#mb-tag-zurueck').on('click',function(){ mbTagSchieben(-1); });
$('#mb-tag-vor').on('click',function(){ mbTagSchieben(1); });

function mbHeute(){
  var d=new Date();
  return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
}

function datumSchieben(iso,tage){
  var t=(iso||mbHeute()).split('-');
  var d=new Date(parseInt(t[0],10),parseInt(t[1],10)-1,parseInt(t[2],10));
  if(isNaN(d.getTime())) d=new Date();
  d.setDate(d.getDate()+tage);
  return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
}
function mbTagSchieben(tage){
  $('#mb-datum').val(datumSchieben($('#mb-datum').val(),tage));
  mbTagLaden();
}

function mbTagLaden(){
  var mann=parseInt($('#mb-mann').val(),10)||0;
  var datum=$('#mb-datum').val()||'';
  MB.mannschaft=mann; MB.datum=datum;
  $('#mb-tagstatus').hide().empty();
  mbWkHinweis();        // Hinweis des alten Tages weg, neuer wird geholt
  if(!mann||!datum){
    $('#mb-anw').html('<span class="i-muted">Mannschaft und Datum wählen.</span>');
    $('#mb-anw-summe').text('—');
    MB.trainer=[];
    $('#mb-trainer').html('<span class="i-muted">Mannschaft und Datum wählen.</span>');
    $('#mb-trainer-summe').text('—');
    $('#mb-plan').html('<span class="i-muted">Mannschaft und Datum wählen.</span>'); $('#mb-plan-umfang').text('—');
    return;
  }
  skel($('#mb-anw'),'rows',4);
  ajax('lsv07i_mb_tag',{mannschaft_id:mann,datum:datum}).done(function(r){
    if(!r||!r.success){
      $('#mb-anw').html('<div class="i-notice i-notice-r">'+esc((r&&r.data&&r.data.message)||'Fehler.')+'</div>');
      $('#mb-anw-summe').text('—');
      return;
    }
    var d=r.data||{};
    MB.tag=d.tag||null;
    MB.schwimmer=d.schwimmer||[];
    MB.zustand={};
    $.each(d.anwesenheit||[],function(i,a){
      MB.zustand[a.schwimmer_id]={
        status:a.status||'', altbestand:parseInt(a.altbestand,10)===1,
        minuten:parseInt(a.verspaetung,10)||0, grund:a.verspaetung_grund||''
      };
    });
    MB.trainer=d.trainer||[];
    MB.eintraege=d.eintraege||[];
    $('#mb-doku').val((d.tag&&d.tag.dokumentation)||'');
    $('#mb-doku-status').text('');
    mbAltKommentar(d);
    mbTagStatus(d);
    mbPersonenFuellen();
    mbTrainerRendern();
    mbAnwRendern();
    mbEintraegeRendern();
    mbPlanLaden();
    if(MB.ansicht==='mann') mbBahnenLaden();
  }).fail(function(xhr){
    $('#mb-anw').html('<div class="i-notice i-notice-r">'+esc(errMsg(xhr))+'</div>');
  });
}

/* ── Trainingsplan des Tages (seit 9.27.0) ─────────────────────────────
   Liegt für Mannschaft und Tag ein Plan, steht er oben im Training:
   Vollbild, Ansehen, in die Dokumentation übernehmen. Alle Trainer der
   Mannschaft sehen ihn, auch wenn er nicht freigegeben ist; legen und
   wechseln kann, wer Trainingspläne nutzt. */
var MBP={lauf:0,plan:null,kann:false};
function mbPlanLaden(){
  var $k=$('#mb-plan'); if(!$k.length) return;
  var lauf=++MBP.lauf; MBP.plan=null;
  skel($k,'rows',1);
  ajax('lsv07i_tp_tag_plan',{mannschaft_id:MB.mannschaft,datum:MB.datum},{still:true}).done(function(r){
    if(lauf!==MBP.lauf) return;
    if(!r||!r.success){ $k.html('<span class="i-muted">'+esc((r&&r.data&&r.data.message)||'Der Plan konnte nicht geladen werden.')+'</span>'); return; }
    MBP.plan=r.data.plan; MBP.kann=!!r.data.kann_zuordnen;
    mbPlanZeigen();
  }).fail(function(xhr){ if(lauf===MBP.lauf)$k.html('<span class="i-muted">'+esc(errMsg(xhr))+'</span>'); });
}
function mbPlanZeigen(){
  var d=MBP.plan, $k=$('#mb-plan');
  if(!d){
    $('#mb-plan-umfang').text('—');
    $k.html('<div class="mb-plan-leer"><span class="i-muted">Für diesen Tag ist kein Trainingsplan gelegt.</span>'
      +(MBP.kann?' <button type="button" class="i-btn i-btn-p i-btn-sm" id="mb-plan-waehlen">Plan wählen</button>':'')+'</div>');
    return;
  }
  var u=tpUmfang(d.sessions), gi=tpGliederungInfo(d.sessions), teile=[];
  $.each(gi.abschnittVor,function(i,a){ teile.push(esc(a)+(gi.mAbschnittAb[i]?' '+tpMeterText(gi.mAbschnittAb[i]):'')); });
  $('#mb-plan-umfang').text(u.gesamt?tpMeterText(u.gesamt):d.sessions.length+' Sessions');
  $k.html('<div class="mb-plan-titel">'+esc(d.titel)+'</div>'
    +'<div class="mb-plan-meta">'+esc(d.sessions.length+' Session'+(d.sessions.length===1?'':'s')+(d.ersteller_name?' · von '+d.ersteller_name:''))
    +(teile.length?'<br>'+teile.join(' · '):'')+'</div>'
    +'<div class="mb-plan-knoepfe">'
    +'<button type="button" class="i-btn i-btn-p i-btn-sm" id="mb-plan-vollbild">Vollbild</button>'
    +'<button type="button" class="i-btn i-btn-g i-btn-sm" id="mb-plan-ansehen">Ansehen</button>'
    +'<button type="button" class="i-btn i-btn-g i-btn-sm" id="mb-plan-doku">In die Dokumentation</button>'
    +(MBP.kann?'<button type="button" class="i-btn i-btn-g i-btn-sm" id="mb-plan-waehlen">Anderer Plan</button>'
      +'<button type="button" class="i-btn i-btn-r i-btn-sm" id="mb-plan-weg">Entfernen</button>':'')
    +'</div>');
}
$(document).on('click','#mb-plan-vollbild',function(){ if(MBP.plan)tpvOeffnen(MBP.plan); });
$(document).on('click','#mb-plan-ansehen',function(){ if(MBP.plan)tpAnsichtZeigen(MBP.plan,{ausZuordnung:true}); });
/* In die Dokumentation: eine Zeile mit Titel und Umfang anhängen und
   speichern — wie von Hand getippt. Doppelt wird sie nicht eingetragen. */
$(document).on('click','#mb-plan-doku',function(){
  var d=MBP.plan; if(!d) return;
  var u=tpUmfang(d.sessions);
  var zeile='Trainingsplan: '+d.titel+(u.gesamt?' ('+tpMeterText(u.gesamt).replace('\u00a0',' ')+')':'');
  var alt=$('#mb-doku').val()||'';
  if(alt.indexOf(zeile)>=0){ toast('Steht schon in der Dokumentation.'); return; }
  $('#mb-doku').val(alt?alt.replace(/\s+$/,'')+'\n'+zeile:zeile);
  $('#mb-doku-save').trigger('click');
});
$(document).on('click','#mb-plan-waehlen',function(){
  tpPlanWahl('Plan für '+pdfDe(MB.datum)+' wählen',function(id){
    return tpZuordnen(MB.mannschaft,MB.datum,id).done(function(r){ if(r&&r.success){ toast('Plan für den Tag gelegt.'); mbPlanLaden(); } });
  });
});
$(document).on('click','#mb-plan-weg',function(){
  tpZuordnen(MB.mannschaft,MB.datum,0).done(function(r){ if(r&&r.success){ toast('Plan vom Tag genommen.'); mbPlanLaden(); } });
});

/* ── Tagesstatus: abgesagt / zählt nicht (9.34.0) ─────────────────────
   Abgesagt wird über denselben Weg wie früher im Reiter „Anwesenheit"
   (lsv07i_anw_mark_ausfall): Springer, Erinnerungen und Abrechnung kennen
   die Absage damit wie gewohnt. Erfasstes bleibt stehen, zählt aber nicht. */
function mbTagStatus(d){
  var $s=$('#mb-tagstatus'); if(!$s.length) return;
  var darf=parseInt(d.darf_absagen,10)===1;
  var h='';
  if(parseInt(d.abgesagt,10)===1){
    h='<div class="i-notice i-notice-r mb-abgesagt" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">'
      +'<div style="flex:1;min-width:200px"><strong>Training abgesagt.</strong>'
      +(d.ausfall_grund?' Grund: '+esc(d.ausfall_grund)+'.':'')
      +' <span style="font-size:12px">Es zählt nicht in der Anwesenheit.</span></div>'
      +(darf?'<button type="button" class="i-btn i-btn-g i-btn-sm" id="mb-absage-weg">Absage zurücknehmen</button>':'')
      +'</div>';
  }else{
    if(parseInt(d.ohne_anwesenheit,10)===1){
      h+='<div class="i-notice i-notice-b mb-ohne-anw" style="margin-bottom:8px">Dieser Termin <strong>zählt nicht in der Anwesenheit</strong> (Einstellung bei den Trainingszeiten). Erfassen geht trotzdem; die Trainer rechnen normal ab.</div>';
    }
    if(darf&&mbDarfSchreiben()){
      h+='<div style="display:flex;justify-content:flex-end"><button type="button" class="i-btn i-btn-g i-btn-sm" id="mb-absagen">Training absagen</button></div>';
    }
  }
  $s.html(h).toggle(h!=='');
}
$(document).on('click','#mb-absagen',function(){
  if(!MB.mannschaft||!MB.datum) return;
  var g=prompt('Training am '+de(MB.datum)+' absagen.\nGrund (optional):','');
  if(g===null) return;                                   // abgebrochen
  var $b=$(this).prop('disabled',true);
  ajax('lsv07i_anw_mark_ausfall',{mannschaft_id:MB.mannschaft,datum:MB.datum,ausgefallen:1,grund:g}).done(function(r){
    if(!r||!r.success){ toast((r&&r.data&&r.data.message)||'Fehler.','err'); $b.prop('disabled',false); return; }
    toast('Training abgesagt.'); mbTagLaden();
  }).fail(function(xhr){ toast(errMsg(xhr),'err'); $b.prop('disabled',false); });
});
$(document).on('click','#mb-absage-weg',function(){
  if(!MB.mannschaft||!MB.datum) return;
  if(!confirm('Absage für '+de(MB.datum)+' zurücknehmen?')) return;
  var $b=$(this).prop('disabled',true);
  ajax('lsv07i_anw_mark_ausfall',{mannschaft_id:MB.mannschaft,datum:MB.datum,ausgefallen:0}).done(function(r){
    if(!r||!r.success){ toast((r&&r.data&&r.data.message)||'Fehler.','err'); $b.prop('disabled',false); return; }
    toast('Absage zurückgenommen.'); mbTagLaden();
  }).fail(function(xhr){ toast(errMsg(xhr),'err'); $b.prop('disabled',false); });
});

// Was im Reiter „Anwesenheit" für diesen Tag steht — nur zum Lesen,
// damit nichts übersehen wird, was dort schon notiert wurde.
function mbAltKommentar(d){
  var $k=$('#mb-alt-kommentar');
  var teile=[];
  if(d.alt_kommentar) teile.push('Kommentar aus der Anwesenheit: '+esc(d.alt_kommentar));
  if(!teile.length){ $k.hide().empty(); return; }
  $k.removeClass('i-notice-r').addClass('i-notice-a').html(teile.join('<br>')).show();
}

/* ── Trainer und Abrechnung ───────────────────────────────────────────
   Ein Knopf je Trainerin und Trainer, der den Trainingstag in die eigene
   Abrechnung einträgt. Dahinter steckt derselbe Weg wie beim Haken
   „anwesend" im Reiter „Anwesenheit" — gleiche Tabelle, gleiche
   Abrechnungs-Synchronisation. Wer dort schon eingetragen ist, sieht
   das hier und umgekehrt.                                            */

function mbTrainerRendern(){
  var liste=MB.trainer||[];
  var darf=mbDarfSchreiben();
  if(!liste.length){
    $('#mb-trainer').html('<span class="i-muted">Für diese Mannschaft ist niemand als Trainer hinterlegt.</span>');
    $('#mb-trainer-summe').text('—');
    return;
  }
  var h='<div class="mb-trainer-liste">';
  $.each(liste,function(i,t){
    var an=parseInt(t.abgerechnet,10)===1;
    var aus=parseInt(t.ausgeschlossen,10)===1;
    h+='<div class="mb-trainer-zeile'+(aus?' aus':'')+'" data-id="'+t.id+'">'
      +'<div class="mb-trainer-name">'+esc(t.name)
      +(parseInt(t.ist_springer,10)===1?' <span class="i-bdg i-bdg-b">Springer</span>':'')
      +(aus?' <span class="i-bdg i-bdg-r">ausgeschlossen</span>':'')
      +'</div>';
    if(!aus){
      h+='<button type="button" class="i-btn i-btn-sm mb-trainer-abr '+(an?'i-btn-ok':'i-btn-g')+'"'
        +' data-id="'+t.id+'" data-an="'+(an?0:1)+'"'+(darf?'':' disabled')
        +' title="'+(an?'Trainingstag aus der Abrechnung entfernen':'Trainingstag in die Abrechnung eintragen')+'">'
        +(an?'Abgerechnet':'Abrechnen')+'</button>';
    }
    h+='</div>';
  });
  $('#mb-trainer').html(h+'</div>');

  var zahl=0;
  $.each(liste,function(i,t){ if(parseInt(t.abgerechnet,10)===1) zahl++; });
  $('#mb-trainer-summe').text(zahl+' von '+liste.length+' abgerechnet');
}

$(document).on('click','.mb-trainer-abr',function(){
  if(!mbDarfSchreiben()) return;
  if(!MB.mannschaft||!MB.datum){ feldFehler('Bitte Mannschaft und Datum wählen.','#mb-mann','#mb-datum'); return; }
  var $b=$(this).prop('disabled',true);
  var vorher=$b.text();
  $b.text('…');
  ajax('lsv07i_mb_trainer',{mannschaft_id:MB.mannschaft,datum:MB.datum,
    trainer_id:$b.data('id'),abrechnen:$b.data('an')}).done(function(r){
    if(!r||!r.success){
      toast((r&&r.data&&r.data.message)||'Fehler.','err');
      $b.frei(vorher);
      return;
    }
    MB.trainer=r.data.trainer||[];
    mbTrainerRendern();
    toast(r.data.message||'Gespeichert.');
  }).fail(function(xhr){
    toast(errMsg(xhr),'err');
    $b.frei(vorher);
  });
});

/* ── 9.41.0: Fitness/Triathlon — Abrechnen je Trainer ─────────────────
   Wie im Mannschaftsbuch Schwimmen: Jeder Trainer der Gruppe hat einen
   Knopf. „Abrechnen" trägt den Tag in seine Quartalsabrechnung ein,
   „Abgerechnet" nimmt ihn wieder heraus. Nichts geschieht mehr
   automatisch beim Speichern der Anwesenheit.                        */
var SP_ABR={fit:{sess:null},tri:{sess:null}};
function spTrainerRendern(sp,liste,sess){
  SP_ABR[sp].sess=sess;
  var $c=$('#'+sp+'-anw-trainer-card');
  if(!sess){$c.hide();return;}
  $c.show();
  var aus=parseInt(sess.ausgefallen,10)===1;
  if(!liste.length){
    $('#'+sp+'-anw-trainer').html('<span class="i-muted">Für diese Gruppe ist niemand als Trainer hinterlegt.</span>');
    $('#'+sp+'-anw-trainer-summe').text('');
    return;
  }
  var h='<div class="mb-trainer-liste">',zahl=0;
  $.each(liste,function(i,t){
    var an=parseInt(t.abgerechnet,10)===1, gs=parseInt(t.gesperrt,10)===1;
    if(an)zahl++;
    var zu=gs||(!an&&(aus||t.hinweis));
    var titel=gs?'Abrechnung schon eingereicht':(!an&&aus)?'Training ausgefallen':(!an&&t.hinweis)?t.hinweis:(an?'Trainingstag aus der Abrechnung entfernen':'Trainingstag in die Abrechnung eintragen');
    h+='<div class="mb-trainer-zeile" data-id="'+(parseInt(t.id,10)||0)+'">'
      +'<div class="mb-trainer-name">'+esc(t.name)
      +(gs?' <span class="i-bdg i-bdg-a">eingereicht</span>':'')
      +(t.hinweis?'<div class="i-muted" style="font-size:12px;font-weight:400">'+esc(t.hinweis)+'</div>':'')
      +'</div>'
      +'<button type="button" class="i-btn i-btn-sm sp-trainer-abr '+(an?'i-btn-ok':'i-btn-g')+'" data-sp="'+sp+'"'
      +' data-id="'+(parseInt(t.id,10)||0)+'" data-an="'+(an?0:1)+'"'+(zu?' disabled':'')+' title="'+esc(titel)+'">'
      +(an?'Abgerechnet':'Abrechnen')+'</button></div>';
  });
  $('#'+sp+'-anw-trainer').html(h+'</div>');
  $('#'+sp+'-anw-trainer-summe').text('· '+zahl+' von '+liste.length+' abgerechnet');
}
$(document).on('click','.sp-trainer-abr',function(){
  var $b=$(this),sp=String($b.data('sp'));
  if(!SP_ABR[sp]||!SP_ABR[sp].sess)return;
  var vorher=$b.text();
  $b.prop('disabled',true).text('…');
  ajax('lsv07i_'+sp+'_anw_trainer',{anwesenheit_id:SP_ABR[sp].sess.id,trainer_id:$b.data('id'),abrechnen:$b.data('an')}).done(function(r){
    if(!r||!r.success){toast((r&&r.data&&r.data.message)||'Fehler.','err');$b.prop('disabled',false).text(vorher);return;}
    spTrainerRendern(sp,r.data.trainer||[],SP_ABR[sp].sess);
    toast(r.data.message||'Gespeichert.');
  }).fail(function(xhr){toast(errMsg(xhr),'err');$b.prop('disabled',false).text(vorher);});
});

/* ── Anwesenheit ──────────────────────────────────────────────────── */

function mbAnwRendern(){
  var liste=MB.schwimmer||[];
  if(!liste.length){
    $('#mb-anw').html('<span class="i-muted">Diese Mannschaft hat keine Sportler.</span>');
    $('#mb-anw-summe').text('—');
    return;
  }
  var zust=(MB.basis&&MB.basis.zustaende)||{};
  var alle=(MB.basis&&MB.basis.zustaende_alle)||zust;
  var darf=mbDarfSchreiben();
  var h='<div class="mb-anw-grid">';
  $.each(liste,function(i,s){
    var z=MB.zustand[s.id]||{status:'',altbestand:false,minuten:0,grund:''};
    /* Die gewählten Knöpfe — plus den Zustand, der bei dieser Person
       schon gesetzt ist, auch wenn er ausgeblendet wurde. Sonst wäre die
       Angabe unsichtbar, und ein Klick auf einen anderen Knopf würde sie
       überschreiben, ohne dass jemand sieht, was da stand. */
    var meine=zust;
    if(z.status&&!zust[z.status]&&alle[z.status]){
      meine={};
      $.each(alle,function(k,n){ if(zust[k]||k===z.status)meine[k]=n; });
    }
    h+='<div class="mb-anw-karte'+(z.altbestand?' alt':'')+'" data-id="'+s.id+'">'
      +'<div class="mb-anw-kopf"><span class="mb-anw-name" title="'+esc(s.name)+'">'+esc(s.name)+'</span>'
      +(z.altbestand?'<span class="mb-alt-marke" title="Übernommen aus der Anwesenheit — noch nicht im Buch bestätigt">Altbestand</span>':'')
      +(s.jahrgang?'<span class="mb-anw-jg">'+s.jahrgang+'</span>':'')
      +'</div><div class="mb-zustaende">';
    $.each(meine,function(k,name){
      h+='<button type="button" class="mb-z'+(z.status===k?' aktiv':'')+'" data-z="'+esc(k)+'"'
        +' data-id="'+s.id+'" title="'+esc(name)+'" aria-label="'+esc(name+' — '+s.name)+'"'
        +(darf?'':' disabled')+'>'+esc(name)+'</button>';
    });
    h+='</div><div class="mb-spaet" data-id="'+s.id+'">'+mbSpaetChip(s.id,z,darf)+'</div></div>';
  });
  $('#mb-anw').html(h+'</div>');
  mbAnwSumme();
}

/* ══ WELCHE KNÖPFE WILL ICH? ══════════════════════════════════════════
   Jeder Trainer stellt sich ein, welche der sechs Zustände als Knopf
   erscheinen. Standard sind drei: anwesend, abwesend, entschuldigt.
   Gespeichert und geprüft wird auf dem Server — die Regel („anwesend"
   ist immer dabei, eine leere Auswahl gibt es nicht) steht dort an
   einer Stelle, und zurück kommt, was wirklich gespeichert wurde. */
$(document).on('click','#mb-zust-einst',function(){
  var alle=(MB.basis&&MB.basis.zustaende_alle)||{};
  var meine=(MB.basis&&MB.basis.zustaende)||{};
  var fest=(MB.basis&&MB.basis.zustaende_fest)||['anwesend'];
  var h='';
  $.each(alle,function(k,name){
    var istFest=fest.indexOf(k)>=0;
    h+='<label class="mb-zust-z">'
      +'<input type="checkbox" class="mb-zust-cb" data-z="'+esc(k)+'"'
      +(meine[k]||istFest?' checked':'')+(istFest?' disabled':'')+'> '
      +'<span>'+esc(name)+(istFest?' <span class="i-muted">(immer)</span>':'')+'</span>'
      +'</label>';
  });
  $('#mb-zust-liste').html(h);
  openModal('m-mb-zust');
});

$(document).on('click','#mb-zust-save',function(){
  var wahl=[];
  $('#mb-zust-liste .mb-zust-cb').each(function(){
    if($(this).prop('checked')||$(this).prop('disabled'))wahl.push($(this).data('z'));
  });
  var $b=$(this).beschaeftigt('Speichert…');
  ajax('lsv07i_mb_zustaende',{zustaende:JSON.stringify(wahl)}).done(function(r){
    if(!r||!r.success){toast((r&&r.data&&r.data.message)||'Das Speichern ging nicht.','err');return;}
    if(MB.basis)MB.basis.zustaende=r.data.zustaende;
    closeModal('m-mb-zust');
    toast(r.data.message||'Gespeichert.');
    mbAnwRendern();
  }).always(function(){ $b.frei('Speichern'); });
});

/* ── Verspätung ──────────────────────────────────────────────────────
   Minuten und ein freiwilliger Grund, je Person und Tag. Die Angabe
   sitzt in der Karte selbst statt in einem Fenster: Am Beckenrand wird
   sie oft gleich beim Hereinkommen eingetippt, und ein Dialog je Person
   wäre dafür zu umständlich.                                         */

function mbSpaetChip(sid,z,darf){
  var min=parseInt(z.minuten,10)||0;
  if(min>0){
    return '<button type="button" class="mb-spaet-chip an" data-id="'+sid+'"'
      +(darf?'':' disabled')+' title="Verspätung ändern">'
      +min+' Min zu spät'+(z.grund?' · '+esc(z.grund):'')+'</button>';
  }
  if(!darf) return '';
  return '<button type="button" class="mb-spaet-chip" data-id="'+sid+'">+ Verspätung</button>';
}

$(document).on('click','.mb-spaet-chip',function(){
  if(!mbDarfSchreiben()) return;
  var sid=parseInt($(this).data('id'),10)||0;
  var z=MB.zustand[sid]||{};
  var min=parseInt(z.minuten,10)||0;
  $(this).closest('.mb-spaet').html(
    '<div class="mb-spaet-form">'
    +'<input type="number" class="i-ctl mb-spaet-min" min="0" max="720" step="5" inputmode="numeric"'
    +' value="'+(min||'')+'" placeholder="Min" aria-label="Minuten zu spät" data-no-save>'
    +'<input type="text" class="i-ctl mb-spaet-grund" maxlength="200" value="'+esc(z.grund||'')+'"'
    +' placeholder="Grund (optional)" aria-label="Grund der Verspätung" data-no-save>'
    +'<div class="mb-spaet-tasten">'
    +'<button type="button" class="i-btn i-btn-p i-btn-sm mb-spaet-ok" data-id="'+sid+'">Übernehmen</button>'
    +(min?'<button type="button" class="i-btn i-btn-r i-btn-sm mb-spaet-weg" data-id="'+sid+'">Entfernen</button>':'')
    +'<button type="button" class="i-btn i-btn-g i-btn-sm mb-spaet-ab" data-id="'+sid+'">Abbrechen</button>'
    +'</div></div>'
  );
  $(this).closest('.mb-anw-karte').find('.mb-spaet-min').trigger('focus');
});

$(document).on('click','.mb-spaet-ab',function(){
  var sid=parseInt($(this).data('id'),10)||0;
  var z=MB.zustand[sid]||{};
  $(this).closest('.mb-spaet').html(mbSpaetChip(sid,z,mbDarfSchreiben()));
});

$(document).on('click','.mb-spaet-ok',function(){
  var sid=parseInt($(this).data('id'),10)||0;
  var $box=$(this).closest('.mb-spaet');
  mbSpaetSpeichern(sid,parseInt($box.find('.mb-spaet-min').val(),10)||0,
    $box.find('.mb-spaet-grund').val()||'');
});

$(document).on('click','.mb-spaet-weg',function(){
  mbSpaetSpeichern(parseInt($(this).data('id'),10)||0,0,'');
});

$(document).on('keydown','.mb-spaet-min,.mb-spaet-grund',function(e){
  if(e.key!=='Enter') return;
  e.preventDefault();
  $(this).closest('.mb-spaet').find('.mb-spaet-ok').trigger('click');
});

function mbSpaetSpeichern(sid,minuten,grund){
  if(!sid||!MB.mannschaft||!MB.datum) return;
  minuten=Math.max(0,Math.min(720,parseInt(minuten,10)||0));
  ajax('lsv07i_mb_spaet',{mannschaft_id:MB.mannschaft,datum:MB.datum,
    schwimmer_id:sid,minuten:minuten,grund:grund||''}).done(function(r){
    if(!r||!r.success){ toast((r&&r.data&&r.data.message)||'Fehler.','err'); return; }
    var z=MB.zustand[sid]||{status:'',altbestand:false};
    z.minuten=parseInt(r.data.verspaetung,10)||0;
    z.grund=r.data.grund||'';
    // Wer zu spät kommt, ist da — der Server setzt das notfalls selbst.
    if(r.data.status){ z.status=r.data.status; z.altbestand=false; }
    MB.zustand[sid]=z;
    if(MB.tag&&!MB.tag.id&&r.data.tag_id) MB.tag.id=r.data.tag_id;
    mbAnwRendern();
    toast(r.data.message||'Gespeichert.');
  }).fail(function(xhr){ toast(errMsg(xhr),'err'); });
}

function mbAnwSumme(){
  var gesamt=(MB.schwimmer||[]).length, da=0, erfasst=0, spaet=0;
  $.each(MB.zustand,function(k,z){
    if((parseInt(z.minuten,10)||0)>0) spaet++;
    if(!z.status) return;
    erfasst++;
    if(z.status==='anwesend') da++;
  });
  $('#mb-anw-summe').text(da+' von '+gesamt+' anwesend'
    +(spaet?' · '+spaet+' zu spät':'')
    +(erfasst<gesamt?' · '+(gesamt-erfasst)+' offen':''));
}

// Ein Klick setzt den Zustand, ein zweiter auf denselben nimmt ihn zurück.
$(document).on('click','.mb-z',function(){
  if(!mbDarfSchreiben()) return;
  var $b=$(this);
  var sid=parseInt($b.data('id'),10)||0;
  var neu=$b.data('z');
  if(!sid||!MB.mannschaft||!MB.datum) return;
  var vorher=(MB.zustand[sid]||{}).status||'';
  if(vorher===neu) neu='';

  // Wird der Zustand zurückgenommen, verschwindet die Zeile — und mit
  // ihr die Verspätung. Für den Tag ist dann nichts mehr erfasst.
  var vorherZ=MB.zustand[sid]||{};
  var minuten=neu?(parseInt(vorherZ.minuten,10)||0):0;
  var grund=neu?(vorherZ.grund||''):'';

  // Sofort anzeigen, danach bestätigen lassen — am Beckenrand soll die
  // Taste nicht erst auf das Netz warten.
  MB.zustand[sid]={status:neu,altbestand:false,minuten:minuten,grund:grund};
  var $karte=$b.closest('.mb-anw-karte');
  $karte.removeClass('alt').find('.mb-alt-marke').remove();
  $karte.find('.mb-z').removeClass('aktiv');
  if(neu) $karte.find('.mb-z[data-z="'+neu+'"]').addClass('aktiv');
  $karte.find('.mb-spaet').html(mbSpaetChip(sid,MB.zustand[sid],true));
  mbAnwSumme();

  ajax('lsv07i_mb_status',{mannschaft_id:MB.mannschaft,datum:MB.datum,
    schwimmer_id:sid,status:neu},{still:true}).done(function(r){
    if(!r||!r.success){
      toast((r&&r.data&&r.data.message)||'Konnte nicht gespeichert werden.','err');
      MB.zustand[sid]=vorherZ;
      mbAnwRendern();
      return;
    }
    if(MB.tag&&!MB.tag.id&&r.data&&r.data.tag_id) MB.tag.id=r.data.tag_id;
  }).fail(function(xhr){
    toast(errMsg(xhr),'err');
    MB.zustand[sid]=vorherZ;
    mbAnwRendern();
  });
});

/* ── Dokumentation ────────────────────────────────────────────────── */

$('#mb-doku-save').on('click',function(){
  if(!MB.mannschaft||!MB.datum){ feldFehler('Bitte Mannschaft und Datum wählen.','#mb-mann','#mb-datum'); return; }
  var $b=$(this).beschaeftigt('Speichern…');
  ajax('lsv07i_mb_doku',{mannschaft_id:MB.mannschaft,datum:MB.datum,text:$('#mb-doku').val()||''})
  .done(function(r){
    if(!r||!r.success){ toast((r&&r.data&&r.data.message)||'Fehler.','err'); return; }
    $('#mb-doku-status').text('Gespeichert um '+new Date().toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'}));
    toast('Dokumentation gespeichert.');
  }).fail(function(xhr){ toast(errMsg(xhr),'err'); })
    .always(function(){ $b.frei('Dokumentation speichern'); });
});

/* ── Vermerke und Aufgaben ────────────────────────────────────────── */

function mbEintraegeRendern(){
  var arten={vermerk:(MB.basis&&MB.basis.vermerk_arten)||{},
             aufgabe:(MB.basis&&MB.basis.aufgabe_arten)||{}};
  var namen={};
  $.each(MB.schwimmer||[],function(i,s){ namen[s.id]=s.name; });
  var darf=mbDarfSchreiben();

  function liste(art){
    var rows=$.grep(MB.eintraege||[],function(e){ return e.art===art; });
    if(!rows.length){
      return '<span class="i-muted">'+(art==='aufgabe'?'Noch keine Aufgabe.':'Noch kein Vermerk.')+'</span>';
    }
    var h='<div class="mb-liste">';
    $.each(rows,function(i,e){
      var wer=e.schwimmer_id?(namen[e.schwimmer_id]||'Unbekannt'):'Ganze Mannschaft';
      var bez=arten[art][e.kategorie]||e.kategorie;
      var fertig=art==='aufgabe'&&parseInt(e.erledigt,10)===1;
      h+='<div class="mb-eintrag'+(fertig?' fertig':'')+'" data-id="'+e.id+'">'
        +'<div class="mb-eintrag-txt">'
        +'<div class="mb-eintrag-kopf">'+esc(wer)+' · '+esc(bez)+'</div>'
        +(e.text?'<div class="mb-eintrag-sub">'+esc(e.text)+'</div>':'')
        +'<div class="mb-eintrag-sub">'+esc(e.von||'')+'</div>'
        +'</div><div class="mb-eintrag-akt">'
        +(darf&&art==='aufgabe'
          ?'<button type="button" class="i-btn i-btn-sm '+(fertig?'i-btn-g':'i-btn-ok')+' mb-e-haken"'
            +' data-id="'+e.id+'" data-erledigt="'+(fertig?0:1)+'">'+(fertig?'Offen':'Erledigt')+'</button>'
          :'')
        +(darf?'<button type="button" class="i-btn i-btn-r i-btn-sm mb-e-del" data-id="'+e.id+'">Löschen</button>':'')
        +'</div></div>';
    });
    return h+'</div>';
  }

  $('#mb-vermerke').html(liste('vermerk'));
  $('#mb-aufgaben').html(liste('aufgabe'));
}

function mbEintragAnlegen(art){
  if(!MB.mannschaft||!MB.datum){ feldFehler('Bitte Mannschaft und Datum wählen.','#mb-mann','#mb-datum'); return; }
  var pFeld=art==='aufgabe'?'#mb-a-person':'#mb-v-person';
  var aFeld=art==='aufgabe'?'#mb-a-art':'#mb-v-art';
  var tFeld=art==='aufgabe'?'#mb-a-text':'#mb-v-text';
  var person=$(pFeld).val();
  if(art==='aufgabe'&&!person){ feldFehler('Bitte eine Person wählen.',pFeld); return; }
  var $b=$(art==='aufgabe'?'#mb-a-neu':'#mb-v-neu').beschaeftigt('…');
  ajax('lsv07i_mb_eintrag',{
    mannschaft_id:MB.mannschaft, datum:MB.datum,
    schwimmer_id:parseInt(person,10)||0,
    art:art, kategorie:$(aFeld).val()||'sonstiges', text:$(tFeld).val()||''
  }).done(function(r){
    if(!r||!r.success){ toast((r&&r.data&&r.data.message)||'Fehler.','err'); return; }
    MB.eintraege=r.data.eintraege||[];
    if(MB.tag&&!MB.tag.id&&r.data.tag_id) MB.tag.id=r.data.tag_id;
    $(tFeld).val('');
    mbEintraegeRendern();
    toast(r.data.message||'Eingetragen.');
  }).fail(function(xhr){ toast(errMsg(xhr),'err'); })
    .always(function(){ $b.frei('Eintragen'); });
}

$('#mb-v-neu').on('click',function(){ mbEintragAnlegen('vermerk'); });
$('#mb-a-neu').on('click',function(){ mbEintragAnlegen('aufgabe'); });
$('#mb-v-text').on('keydown',function(e){ if(e.key==='Enter') mbEintragAnlegen('vermerk'); });
$('#mb-a-text').on('keydown',function(e){ if(e.key==='Enter') mbEintragAnlegen('aufgabe'); });

$(document).on('click','.mb-e-haken',function(){
  var $b=$(this).prop('disabled',true);
  ajax('lsv07i_mb_eintrag_zu',{id:$(this).data('id'),erledigt:$(this).data('erledigt')})
  .done(function(r){
    if(!r||!r.success){ toast((r&&r.data&&r.data.message)||'Fehler.','err'); return; }
    MB.eintraege=r.data.eintraege||[];
    mbEintraegeRendern();
  }).fail(function(xhr){ toast(errMsg(xhr),'err'); $b.prop('disabled',false); });
});

$(document).on('click','.mb-e-del',function(){
  if(!confirm('Diesen Eintrag löschen?')) return;
  var $b=$(this).beschaeftigt('…');
  ajax('lsv07i_mb_eintrag_del',{id:$(this).data('id')}).done(function(r){
    if(!r||!r.success){ toast((r&&r.data&&r.data.message)||'Fehler.','err'); $b.frei('Löschen'); return; }
    MB.eintraege=r.data.eintraege||[];
    mbEintraegeRendern();
    toast(r.data.message||'Gelöscht.');
  }).fail(function(xhr){ toast(errMsg(xhr),'err'); $b.frei('Löschen'); });
});

/* ── Bahnenbelegung ───────────────────────────────────────────────── */

function mbBahnenLaden(){
  if(!MB.mannschaft||!MB.datum){
    $('#mb-bahnen').html('<span class="i-muted">Mannschaft und Datum wählen.</span>');
    $('#mb-pool').empty();
    return;
  }
  ajax('lsv07i_mb_bahnen',{mannschaft_id:MB.mannschaft,datum:MB.datum}).done(function(r){
    if(!r||!r.success){ toast((r&&r.data&&r.data.message)||'Fehler.','err'); return; }
    var d=r.data||{};
    MB.schwimmer=d.schwimmer||MB.schwimmer;
    MB.bahnen=d.bahnen||[];
    MB.vorlage=d.vorlage||null;
    MB.gewaehlt=0;
    // Noch gar keine Bahnen? Zwei als Anfang — ein leeres Becken hilft
    // niemandem beim Verteilen.
    if(!MB.bahnen.length) MB.bahnen=[{name:'Bahn 1',schwimmer:[]},{name:'Bahn 2',schwimmer:[]}];
    mbBahnenRendern();
  }).fail(function(xhr){ toast(errMsg(xhr),'err'); });
}

function mbVerteilt(){
  var alle=[];
  $.each(MB.bahnen||[],function(i,b){ alle=alle.concat(b.schwimmer||[]); });
  return alle;
}

function mbBahnenRendern(){
  var namen={};
  $.each(MB.schwimmer||[],function(i,s){ namen[s.id]=s.name; });
  var verteilt=mbVerteilt();
  var offen=$.map(MB.schwimmer||[],function(s){ return $.inArray(s.id,verteilt)<0?s.id:null; });

  function chips(ids){
    if(!ids.length) return '<span class="i-muted" style="font-size:12px">leer</span>';
    var h='';
    $.each(ids,function(i,sid){
      h+='<span class="mb-chip'+(MB.gewaehlt===sid?' gewaehlt':'')+'" data-id="'+sid+'">'
        +'<span class="mb-griff" aria-hidden="true">⠿</span>'
        +'<span class="mb-chip-name">'+esc(namen[sid]||('#'+sid))+'</span></span>';
    });
    return h;
  }

  $('#mb-pool').html(chips(offen));
  $('#mb-pool').closest('.mb-bahn').find('.mb-bahn-zahl').text(offen.length);

  var h='';
  $.each(MB.bahnen||[],function(i,b){
    h+='<div class="mb-bahn" data-bahn="'+i+'">'
      +'<div class="mb-bahn-kopf"><span class="mb-bahn-name">'+esc(b.name||('Bahn '+(i+1)))+'</span>'
      +'<span class="i-bdg i-bdg-b mb-bahn-zahl">'+(b.schwimmer||[]).length+'</span></div>'
      +'<div class="mb-bahn-liste">'+chips(b.schwimmer||[])+'</div></div>';
  });
  $('#mb-bahnen').html(h);
  $('#mb-bahn-zahl').text((MB.bahnen||[]).length+((MB.bahnen||[]).length===1?' Bahn':' Bahnen'));

  var v=MB.vorlage&&MB.vorlage.datum;
  $('#mb-bahn-vorlage').toggle(!!v&&mbDarfSchreiben())
    .text(v?('Vom '+de(v)+' übernehmen'):'Vom letzten Mal');
  $('#mb-bahn-hinweis').text(MB.gewaehlt
    ? 'Jetzt die Bahn antippen, auf die die Person soll.'
    : 'Namen am Griff ziehen — oder antippen und dann die Bahn antippen.');
}

// Eine Person auf eine Bahn setzen (-1 = zurück an den Beckenrand).
function mbChipSetzen(sid,bahn){
  if(!mbDarfSchreiben()) return;
  $.each(MB.bahnen||[],function(i,b){
    b.schwimmer=$.grep(b.schwimmer||[],function(x){ return x!==sid; });
  });
  if(bahn>=0&&MB.bahnen[bahn]){
    MB.bahnen[bahn].schwimmer=(MB.bahnen[bahn].schwimmer||[]).concat([sid]);
  }
  mbBahnenRendern();
  mbBahnenMerken();
}

// Speichern mit kurzer Verzögerung: Beim Verteilen werden schnell
// mehrere Namen bewegt, daraus soll nicht je eine Anfrage werden.
function mbBahnenMerken(){
  if(MB.bahnTimer) clearTimeout(MB.bahnTimer);
  MB.bahnTimer=setTimeout(function(){ mbBahnenSpeichern(true); },700);
}

function mbBahnenSpeichern(still){
  if(!mbDarfSchreiben()||!MB.mannschaft||!MB.datum) return;
  if(MB.bahnTimer){ clearTimeout(MB.bahnTimer); MB.bahnTimer=null; }
  ajax('lsv07i_mb_bahnen_save',{mannschaft_id:MB.mannschaft,datum:MB.datum,
    bahnen:JSON.stringify({bahnen:MB.bahnen||[]})},still?{still:true}:undefined)
  .done(function(r){
    if(!r||!r.success){ toast((r&&r.data&&r.data.message)||'Fehler.','err'); return; }
    if(!still) toast(r.data.message||'Bahnenbelegung gespeichert.');
  }).fail(function(xhr){ toast(errMsg(xhr),'err'); });
}

$('#mb-bahn-save').on('click',function(){ mbBahnenSpeichern(false); });

$('#mb-bahn-mehr').on('click',function(){
  var max=(MB.basis&&MB.basis.bahnen_max)||12;
  if((MB.bahnen||[]).length>=max){ toast('Mehr als '+max+' Bahnen sind nicht vorgesehen.','err'); return; }
  MB.bahnen.push({name:'Bahn '+(MB.bahnen.length+1),schwimmer:[]});
  mbBahnenRendern(); mbBahnenMerken();
});

$('#mb-bahn-weniger').on('click',function(){
  if(!(MB.bahnen||[]).length) return;
  // Wer auf der letzten Bahn stand, wartet wieder am Beckenrand.
  MB.bahnen.pop();
  mbBahnenRendern(); mbBahnenMerken();
});

$('#mb-bahn-vorlage').on('click',function(){
  if(!MB.vorlage||!MB.vorlage.bahnen||!MB.vorlage.bahnen.length){ toast('Es gibt nichts zu übernehmen.','err'); return; }
  MB.bahnen=$.map(MB.vorlage.bahnen,function(b){
    return {name:b.name,schwimmer:(b.schwimmer||[]).slice()};
  });
  mbBahnenRendern(); mbBahnenMerken();
  toast('Belegung vom '+de(MB.vorlage.datum)+' übernommen.');
});

/* Ziehen mit Maus und Finger. Fasst wird am Griff — läge die Berührung
   auf dem ganzen Namen, liesse sich die Seite mit dem Finger nicht mehr
   scrollen. Wer nicht ziehen mag oder kann, tippt den Namen an und dann
   die Bahn. */
var MBZieh=null;

// Welche Bahn liegt gerade unter dem Zeiger?
function mbZielPruefen(){
  if(!MBZieh) return;
  // Das Schattenbild hängt am Zeiger und läge sonst immer selbst darunter.
  MBZieh.$geist.hide();
  var unter=document.elementFromPoint(MBZieh.x,MBZieh.y);
  MBZieh.$geist.show();
  var $bahn=unter?$(unter).closest('#mb-ansicht-bahnen .mb-bahn'):$();
  $('#mb-ansicht-bahnen .mb-bahn').removeClass('ziel');
  MBZieh.ziel=$bahn.length?$bahn:null;
  if($bahn.length) $bahn.addClass('ziel');
}

// Das Element, das beim Ziehen mitlaufen soll — meistens die Seite.
function mbRollZiel(){
  var el=document.getElementById('mb-ansicht-bahnen');
  while(el&&el!==document.body&&el!==document.documentElement){
    var s=window.getComputedStyle(el);
    if(/(auto|scroll)/.test(s.overflowY)&&el.scrollHeight>el.clientHeight+2) return el;
    el=el.parentElement;
  }
  return null;
}

/* Am oberen und unteren Rand läuft die Seite mit. Auf dem Handy liegt
   die Zielbahn fast immer ausserhalb des Bildes — ohne das liesse sich
   dorthin gar nicht ziehen. */
function mbZiehSchritt(){
  if(!MBZieh) return;
  var rand=70, h=window.innerHeight||0, schritt=0;
  if(MBZieh.y<rand) schritt=-Math.max(6,(rand-MBZieh.y)/3);
  else if(h&&MBZieh.y>h-rand) schritt=Math.max(6,(MBZieh.y-(h-rand))/3);
  if(schritt){
    var ziel=mbRollZiel();
    if(ziel) ziel.scrollTop+=schritt; else window.scrollBy(0,schritt);
  }
  mbZielPruefen();
  MBZieh.lauf=window.requestAnimationFrame(mbZiehSchritt);
}

$(document).on('pointerdown','#mb-ansicht-bahnen .mb-griff',function(e){
  if(!mbDarfSchreiben()) return;
  if(e.pointerType==='mouse'&&e.button!==undefined&&e.button!==0) return;
  var $chip=$(this).closest('.mb-chip');
  var sid=parseInt($chip.data('id'),10)||0;
  if(!sid) return;
  e.preventDefault();
  var k=$chip[0].getBoundingClientRect();
  var $geist=$chip.clone().addClass('mb-geist').css({
    left:k.left+'px', top:k.top+'px', width:k.width+'px', margin:0
  }).appendTo('body');
  MBZieh={sid:sid,$chip:$chip,$geist:$geist,
          dx:e.clientX-k.left,dy:e.clientY-k.top,
          x:e.clientX,y:e.clientY,ziel:null,lauf:null};
  $chip.css('opacity','.35');
  try{ this.setPointerCapture(e.pointerId); }catch(err){}
  if(window.requestAnimationFrame) MBZieh.lauf=window.requestAnimationFrame(mbZiehSchritt);
});

$(document).on('pointermove',function(e){
  if(!MBZieh) return;
  MBZieh.x=e.clientX; MBZieh.y=e.clientY;
  MBZieh.$geist.css({left:(e.clientX-MBZieh.dx)+'px',top:(e.clientY-MBZieh.dy)+'px'});
  mbZielPruefen();
});

$(document).on('pointerup pointercancel',function(e){
  if(!MBZieh) return;
  var z=MBZieh; MBZieh=null;
  if(z.lauf&&window.cancelAnimationFrame) window.cancelAnimationFrame(z.lauf);
  z.$geist.remove();
  z.$chip.css('opacity','');
  $('#mb-ansicht-bahnen .mb-bahn').removeClass('ziel');
  if(z.ziel&&z.ziel.length) mbChipSetzen(z.sid,parseInt(z.ziel.data('bahn'),10));
});

// Antippen statt ziehen: erst der Name, dann die Bahn.
$(document).on('click','#mb-ansicht-bahnen .mb-chip',function(e){
  if(!mbDarfSchreiben()) return;
  if($(e.target).closest('.mb-griff').length) return;
  var sid=parseInt($(this).data('id'),10)||0;
  MB.gewaehlt=(MB.gewaehlt===sid?0:sid);
  mbBahnenRendern();
});

$(document).on('click','#mb-ansicht-bahnen .mb-bahn',function(e){
  if(!mbDarfSchreiben()||!MB.gewaehlt) return;
  if($(e.target).closest('.mb-chip').length) return;
  var sid=MB.gewaehlt;
  MB.gewaehlt=0;
  mbChipSetzen(sid,parseInt($(this).data('bahn'),10));
});

/* ── Bahnenbelegung als PDF ───────────────────────────────────────── */

$('#mb-bahn-pdf').on('click',function(){
  if(!window.jspdf||!window.jspdf.jsPDF){ toast('PDF-Bibliothek nicht geladen. Bitte Seite neu laden.','err'); return; }
  if(!(MB.bahnen||[]).length){ toast('Es gibt keine Bahnen.','err'); return; }
  pdfLogo(mbBahnPdf);
});
function mbBahnPdf(logo){
  var namen={};
  $.each(MB.schwimmer||[],function(i,s){ namen[s.id]=s.name; });
  var mannName=$('#mb-mann option:selected').text()||'Mannschaft';

  var doc=new window.jspdf.jsPDF({unit:'mm',format:'a4'});
  var breite=doc.internal.pageSize.getWidth(), hoehe=doc.internal.pageSize.getHeight();
  var mL=14, mR=14, y=18, innen=breite-mL-mR;

  y=pdfKopf(doc,logo,pdfText('Bahnenbelegung'),pdfText(mannName+' · '+de(MB.datum)),mL);

  /* Die Bahnen stehen auch auf dem Blatt nebeneinander und laufen nach
     unten — so, wie man am Becken davorsteht. Mehr als sechs passen
     nicht nebeneinander; dann folgt ein zweiter Block darunter. */
  doc.setDrawColor(150,162,178);
  var proReihe=Math.min(MB.bahnen.length,6)||1;
  var spalte=innen/proReihe;
  var kuerzen=function(text,platz){
    var t=pdfText(text);
    while(t&&doc.getTextWidth(t)>platz) t=t.slice(0,-1);
    return t;
  };

  // Masse des Kastens: Kopfzeile, dann je Name eine Zeile und etwas Luft
  // darunter — ohne die sässe der letzte Name auf dem Rahmen.
  var kopfH=8, zeileH=5, luft=3.5, grundlinie=4.4;

  for(var start=0;start<MB.bahnen.length;start+=proReihe){
    var block=MB.bahnen.slice(start,start+proReihe);
    var maxNamen=1;
    $.each(block,function(i,b){ maxNamen=Math.max(maxNamen,(b.schwimmer||[]).length); });
    var koerperH=maxNamen*zeileH+luft;
    var hoeheBlock=kopfH+koerperH;
    if(y+hoeheBlock>hoehe-16){ doc.addPage(); y=18; }

    /* jshint loopfunc:true */
    (function(block,y,start){
      $.each(block,function(i,b){
        var x=mL+i*spalte;
        var w=spalte-2;
        var leute=$.map(b.schwimmer||[],function(sid){ return namen[sid]||('#'+sid); });

        doc.setFillColor(232,238,249);
        doc.rect(x,y,w,kopfH,'FD');
        doc.setFont('helvetica','bold'); doc.setFontSize(9); doc.setTextColor(30,58,95);
        doc.text(kuerzen(b.name||('Bahn '+(start+i+1)),w-10),x+2,y+5.5);
        doc.setFont('helvetica','normal'); doc.setTextColor(60);
        doc.text(String(leute.length),x+w-2,y+5.5,{align:'right'});

        doc.rect(x,y+kopfH,w,koerperH);
        doc.setFontSize(9); doc.setTextColor(30);
        var ny=y+kopfH+grundlinie;
        if(!leute.length){
          doc.setTextColor(140);
          doc.text(pdfText('leer'),x+2,ny);
          doc.setTextColor(30);
        }
        $.each(leute,function(j,n){ doc.text(kuerzen(n,w-4),x+2,ny); ny+=zeileH; });
      });
    })(block,y,start);
    y+=hoeheBlock+5;
  }

  // Wer auf keiner Bahn steht, gehört trotzdem aufs Blatt.
  var verteilt=mbVerteilt();
  var offen=$.map(MB.schwimmer||[],function(s){ return $.inArray(s.id,verteilt)<0?s.name:null; });
  if(offen.length){
    var oz=doc.splitTextToSize(pdfText(offen.join(' · ')),innen-6);
    if(y+10+oz.length*5>hoehe-16){ doc.addPage(); y=18; }
    doc.setFont('helvetica','bold'); doc.setFontSize(10); doc.setTextColor(120);
    doc.text(pdfText('Nicht zugeteilt'),mL,y+4);
    doc.setFont('helvetica','normal'); doc.setTextColor(60);
    var y2=y+10;
    $.each(oz,function(j,zeile){ doc.text(zeile,mL,y2); y2+=5; });
  }

  var teil=function(s){ return (s||'').replace(/[^a-zA-Z0-9äöüÄÖÜß-]+/g,'_').slice(0,40); };
  doc.save('bahnen_'+teil(mannName)+'_'+MB.datum+'.pdf');
  toast('Bahnenbelegung als PDF gespeichert.');
}

/* ── Statistik ────────────────────────────────────────────────────── */

$('#mb-stat-laden').on('click',function(){ mbStatLaden(); });

function mbStatLaden(){
  if(!MB.mannschaft){ feldFehler('Bitte eine Mannschaft wählen.','#mb-mann'); return; }
  var $b=$('#mb-stat-laden').beschaeftigt('…');
  skel($('#mb-stat-inhalt'),'rows',5);
  ajax('lsv07i_mb_statistik',{
    mannschaft_id:MB.mannschaft,
    schwimmer_id:parseInt($('#mb-stat-person').val(),10)||0,
    von:$('#mb-stat-von').val()||'', bis:$('#mb-stat-bis').val()||''
  }).done(function(r){
    if(!r||!r.success){
      $('#mb-stat-inhalt').html('<div class="i-notice i-notice-r">'+esc((r&&r.data&&r.data.message)||'Fehler.')+'</div>');
      return;
    }
    mbStatRendern(r.data||{});
  }).fail(function(xhr){
    $('#mb-stat-inhalt').html('<div class="i-notice i-notice-r">'+esc(errMsg(xhr))+'</div>');
  }).always(function(){ $b.frei('Laden'); });
}

/** Nicht gezählte Tage (9.34.0): abgesagt bzw. Termin ohne Anwesenheit. */
function mbStatAusgenommen(a){
  a=a||{}; var t=[];
  var ab=parseInt(a.abgesagt,10)||0, oh=parseInt(a.ohne_anwesenheit,10)||0;
  if(ab) t.push(ab+(ab===1?' abgesagtes Training':' abgesagte Trainings'));
  if(oh) t.push(oh+(oh===1?' Termin':' Termine')+' ohne Anwesenheit');
  return t.length?'<span class="mb-stat-ausgenommen"> · nicht gezählt: '+esc(t.join(', '))+'</span>':'';
}
function mbStatRendern(d){
  var zust=(MB.basis&&MB.basis.zustaende)||{};
  var vArt=(MB.basis&&MB.basis.vermerk_arten)||{};
  var aArt=(MB.basis&&MB.basis.aufgabe_arten)||{};
  var einzeln=parseInt(d.schwimmer_id,10)>0;
  var s=d.summe||{zahl:{},termine:0};

  var h='<div class="i-muted" style="font-size:12px;margin-bottom:10px">'
    +esc(de(d.von)+' bis '+de(d.bis))+' · '+(s.tage||0)+(s.tage===1?' Trainingstag':' Trainingstage')
    +(s.altbestand?' · '+s.altbestand+' aus der bisherigen Anwesenheit übernommen':'')
    +mbStatAusgenommen(d.ausgenommen)
    +'</div>';

  h+='<div class="mb-kacheln">';
  $.each(zust,function(k,name){
    h+='<div class="mb-kachel"><div class="mb-kachel-zahl">'+((s.zahl&&s.zahl[k])||0)+'</div>'
      +'<div class="mb-kachel-txt">'+esc(name)+'</div></div>';
  });
  h+='</div>';

  var spaetZahl=parseInt(s.verspaetungen,10)||0;
  var spaetMin=parseInt(s.verspaetung_minuten,10)||0;
  h+='<div class="mb-kacheln" style="grid-template-columns:repeat(2,1fr)">'
    +'<div class="mb-kachel"><div class="mb-kachel-zahl">'+(s.termine||0)+'</div>'
    +'<div class="mb-kachel-txt">erfasste Teilnahmen</div></div>'
    +'<div class="mb-kachel"><div class="mb-kachel-zahl">'+(s.quote===null||s.quote===undefined?'—':s.quote+'%')+'</div>'
    +'<div class="mb-kachel-txt">davon anwesend</div></div>'
    +'<div class="mb-kachel"><div class="mb-kachel-zahl">'+spaetZahl+'</div>'
    +'<div class="mb-kachel-txt">zu spät'+(spaetMin?', zusammen '+spaetMin+' Min':'')+'</div></div>'
    +'<div class="mb-kachel"><div class="mb-kachel-zahl">'+(d.aufgaben_offen||0)+'</div>'
    +'<div class="mb-kachel-txt">offene Aufgaben</div></div>'
    +'</div>';

  // ── Je Person ────────────────────────────────────────────────────
  h+='<div class="mb-stat-abschnitt">'+(einzeln?'Zustände':'Je Sportlerin und Sportler')+'</div>';
  var personen=d.personen||[];
  if(!personen.length){
    h+='<span class="i-muted">In diesem Zeitraum wurde nichts erfasst.</span>';
  }else{
    h+='<div class="i-twrap"><table class="i-tbl mb-stat-tbl"><thead><tr><th>Name</th>';
    $.each(zust,function(k,name){ h+='<th>'+esc(name)+'</th>'; });
    h+='<th>Zu spät</th><th>Termine</th><th>Quote</th><th>Vermerke</th><th>Aufgaben</th>'
      +'</tr></thead><tbody>';
    $.each(personen,function(i,pz){
      var pSpaet=parseInt(pz.verspaetungen,10)||0;
      var pMin=parseInt(pz.verspaetung_minuten,10)||0;
      h+='<tr><td data-label="Name"><strong>'+esc(pz.name)+'</strong></td>';
      $.each(zust,function(k,name){
        h+='<td data-label="'+esc(name)+'" class="mb-eng">'+((pz.zahl&&pz.zahl[k])||0)+'</td>';
      });
      h+='<td data-label="Zu spät" class="mb-eng">'
        +(pSpaet?(pSpaet+'× · '+pMin+' Min'):'—')+'</td>'
        +'<td data-label="Termine" class="mb-eng">'+(pz.termine||0)+'</td>'
        +'<td data-label="Quote" class="mb-eng">'+(pz.quote===null||pz.quote===undefined?'—':pz.quote+'%')+'</td>'
        +'<td data-label="Vermerke" class="mb-eng">'+(pz.vermerke_zahl||0)+'</td>'
        +'<td data-label="Aufgaben" class="mb-eng">'+(pz.aufgaben_zahl||0)+'</td></tr>';
    });
    h+='</tbody></table></div>';
  }

  // ── Verlauf einer Person ─────────────────────────────────────────
  if(einzeln&&personen.length&&personen[0].verlauf){
    var v=personen[0].verlauf, leer=true;
    var vh='<div class="mb-liste">';
    $.each(v,function(datum,eintrag){
      leer=false;
      var vMin=parseInt(eintrag.verspaetung,10)||0;
      vh+='<div class="mb-eintrag"><div class="mb-eintrag-txt">'
        +'<div class="mb-eintrag-kopf">'+esc(de(datum))+' · '+esc(zust[eintrag.status]||eintrag.status)
        +(vMin?' · '+vMin+' Min zu spät':'')+'</div>'
        +(vMin&&eintrag.grund?'<div class="mb-eintrag-sub">'+esc(eintrag.grund)+'</div>':'')
        +(parseInt(eintrag.altbestand,10)===1
          ?'<div class="mb-eintrag-sub">aus der bisherigen Anwesenheit übernommen</div>':'')
        +'</div></div>';
    });
    if(!leer) h+='<div class="mb-stat-abschnitt">Verlauf</div>'+vh+'</div>';
  }

  // ── Verspätungen ─────────────────────────────────────────────────
  h+='<div class="mb-stat-abschnitt">Verspätungen</div>';
  var spaetListe=d.verspaetungen||[];
  if(!spaetListe.length){
    h+='<span class="i-muted">Niemand kam zu spät.</span>';
  }else{
    h+='<div class="mb-liste">';
    $.each(spaetListe,function(i,v){
      h+='<div class="mb-eintrag"><div class="mb-eintrag-txt">'
        +'<div class="mb-eintrag-kopf">'+esc(de(v.datum))+' · '+esc(v.name)+' · '
        +(parseInt(v.minuten,10)||0)+' Min</div>'
        +(v.grund?'<div class="mb-eintrag-sub">'+esc(v.grund)+'</div>':'')
        +'</div></div>';
    });
    h+='</div>';
  }

  // ── Vermerke ─────────────────────────────────────────────────────
  h+='<div class="mb-stat-abschnitt">Vermerke</div>';
  h+=mbStatListe(d.vermerke||[],vArt,false);

  // ── Aufgaben ─────────────────────────────────────────────────────
  h+='<div class="mb-stat-abschnitt">Aufgaben</div>';
  var zahlen=[];
  $.each(aArt,function(k,name){
    var n=(d.aufgaben_zahl&&d.aufgaben_zahl[k])||0;
    if(n) zahlen.push(esc(name)+': '+n);
  });
  if(zahlen.length) h+='<div class="i-muted" style="font-size:12px;margin-bottom:8px">'+zahlen.join(' · ')+'</div>';
  h+=mbStatListe(d.aufgaben||[],aArt,true);

  // ── Dokumentation ────────────────────────────────────────────────
  h+='<div class="mb-stat-abschnitt">Dokumentation</div>';
  var doku=d.dokumentation||[];
  if(!doku.length){
    h+='<span class="i-muted">Keine Dokumentation im Zeitraum.</span>';
  }else{
    h+='<div class="mb-liste">';
    $.each(doku,function(i,t){
      h+='<div class="mb-eintrag"><div class="mb-eintrag-txt">'
        +'<div class="mb-eintrag-kopf">'+esc(de(t.datum))+'</div>'
        +'<div class="mb-eintrag-sub" style="white-space:pre-wrap">'+esc(t.text)+'</div>'
        +'</div></div>';
    });
    h+='</div>';
  }

  $('#mb-stat-inhalt').html(h);
}

function mbStatListe(rows,arten,mitHaken){
  if(!rows.length) return '<span class="i-muted">Nichts im Zeitraum.</span>';
  var h='<div class="mb-liste">';
  $.each(rows,function(i,e){
    var wer=e.schwimmer_id?e.name:'Ganze Mannschaft';
    var fertig=mitHaken&&parseInt(e.erledigt,10)===1;
    h+='<div class="mb-eintrag'+(fertig?' fertig':'')+'"><div class="mb-eintrag-txt">'
      +'<div class="mb-eintrag-kopf">'+esc(de(e.datum))+' · '+esc(wer)+' · '
      +esc(arten[e.kategorie]||e.kategorie)+(fertig?' (erledigt)':'')+'</div>'
      +(e.text?'<div class="mb-eintrag-sub">'+esc(e.text)+'</div>':'')
      +'</div></div>';
  });
  return h+'</div>';
}

/* ══ JAHRESÜBERSICHT KASSENWART ═════════════════════════════════ */
var S_jahrData=null;

$('#kw-jahr-laden').on('click',function(){
  var $b=$(this).beschaeftigt('Laden…');
  var jahr=$('#kw-jahr-sel').val();
  skel($('#kw-jahr-content'),'block');
  ajax('lsv07i_abr_jahresuebersicht',{jahr:jahr}).done(function(r){
    if(!r.success){toast(r.data&&r.data.message?r.data.message:'Fehler.','err');return;}
    S_jahrData=r.data;
    // Jahr-Dropdown aktualisieren
    var $sel=$('#kw-jahr-sel');
    $sel.find('option').remove();
    $.each(r.data.jahre,function(i,j){$sel.append('<option value="'+j+'"'+(j==r.data.jahr?' selected':'')+'>'+j+'</option>');});
    renderJahresuebersicht(r.data);
    // Kostenauswertung nach Mannschaft (nur genehmigte Abrechnungen) anhängen
    ajax('lsv07i_abr_kosten_mannschaft',{jahr:r.data.jahr}).done(function(kr){
      if(kr.success) renderKostenMannschaft(kr.data);
    });
    $('#kw-csv-export').css('display','inline-flex');
    $('#kw-jahr-pdf').css('display','inline-flex');
  }).fail(function(xhr){toast(errMsg(xhr),'err');$('#kw-jahr-content').html('<span class="i-muted">Fehler beim Laden.</span>');})
    .always(function(){$b.frei('Laden');});
});

function renderJahresuebersicht(d){
  var trainer=d.trainer||[],jahr=d.jahr;
  if(!trainer.length){$('#kw-jahr-content').html('<span class="i-muted">Keine Abrechnungen für '+jahr+'.</span>');return;}
  var quartale=['Q1','Q2','Q3','Q4'];
  var gesamtJahr=0,bezahltJahr=0,offenJahr=0;

  var h='<div style="overflow-x:auto"><table class="i-tbl" style="min-width:700px">';
  h+='<thead><tr>'
    +'<th style="text-align:left">Trainer</th>'
    +'<th style="text-align:right">Q1</th>'
    +'<th style="text-align:right">Q2</th>'
    +'<th style="text-align:right">Q3</th>'
    +'<th style="text-align:right">Q4</th>'
    +'<th style="text-align:right">Gesamt</th>'
    +'<th style="text-align:center" title="Übungsleiterfreibetrag 3.000 € pro Jahr">Freibetrag</th>'
    +'<th style="text-align:center">Bezahlt</th>'
    +'<th style="text-align:right">Offen</th>'
    +'</tr></thead><tbody>';

  $.each(trainer,function(i,t){
    gesamtJahr+=t.gesamt;bezahltJahr+=t.bezahlt;offenJahr+=t.offen;
    h+='<tr>';
    h+='<td data-label="Trainer" style="font-weight:500">'+esc(t.trainer_name)+'</td>';
    $.each(quartale,function(j,q){
      var qd=t.quartale[q];
      if(!qd){h+='<td data-label="'+q+'" style="text-align:right;color:#8b8ea0">–</td>';return;}
      var statusColor=qd.abr_status==='genehmigt'?'#15803d':qd.abr_status==='eingereicht'?'#b45309':'#5b6072';
      var bezIcon=qd.bezahlt?'<span style="color:#15803d;margin-left:4px">✓</span>':'';
      h+='<td data-label="'+q+'" style="text-align:right">'
        +'<span style="font-size:13px;color:'+statusColor+'">'+eur(qd.gesamt)+'</span>'+bezIcon
        +'</td>';
    });
    h+='<td data-label="Gesamt" style="text-align:right;font-weight:700">'+eur(t.gesamt)+'</td>';
    // Übungsleiterfreibetrag-Ampel: 3.000 €/Jahr (§ 3 Nr. 26 EStG).
    // Grün < 80 %, Gelb ab 80 %, Rot ab 100 %. Liegen noch nicht alle vier
    // Quartale vor, wird zusätzlich aufs Jahr hochgerechnet (Pfeil ↗),
    // damit der Kassenwart früh gegensteuern kann.
    (function(){
      var FREI=3000, pct=t.gesamt/FREI*100;
      var nQ=0;$.each(['Q1','Q2','Q3','Q4'],function(_,q){if(t.quartale[q])nQ++;});
      var hoch=(nQ>0&&nQ<4)?t.gesamt/nQ*4:null;
      var cls=pct>=100?'r':pct>=80?'a':'g', txt=Math.round(pct)+'%';
      var tip='Jahressumme '+eur(t.gesamt)+' von 3.000,00 € Freibetrag';
      if(hoch!==null){
        tip+=' | Hochrechnung ('+nQ+' Quartal'+(nQ>1?'e':'')+'): '+eur(hoch);
        if(hoch>=FREI && pct<100){cls=(cls==='g')?'a':cls;txt+=' ↗';}
      }
      h+='<td data-label="Freibetrag" style="text-align:center"><span title="'+tip+'">'+bdg(cls,txt)+'</span></td>';
    })();
    h+='<td data-label="Bezahlt" style="text-align:center">'+eur(t.bezahlt)+'</td>';
    h+='<td data-label="Offen" style="text-align:right;color:'+(t.offen>0?'#b91c1c':'#5b6072')+'">'+eur(t.offen)+'</td>';
    h+='</tr>';
  });

  // Summenzeile
  h+='<tr style="font-weight:700;background:rgba(91,148,255,0.12);border-top:2px solid rgba(255,255,255,0.15)">';
  h+='<td data-label="">Gesamt '+jahr+'</td>';
  h+='<td data-label="Q1" colspan="1"></td><td data-label="Q2" colspan="1"></td><td data-label="Q3" colspan="1"></td><td data-label="Q4" colspan="1"></td>';
  h+='<td data-label="Gesamt" style="text-align:right">'+eur(gesamtJahr)+'</td>';
  h+='<td data-label="Freibetrag"></td>';
  h+='<td data-label="Bezahlt" style="text-align:center">'+eur(bezahltJahr)+'</td>';
  h+='<td data-label="Offen" style="text-align:right;color:'+(offenJahr>0?'#b91c1c':'#5b6072')+'">'+eur(offenJahr)+'</td>';
  h+='</tr>';
  h+='</tbody></table></div>';

  // Zusammenfassung oben
  var summary='<div style="display:flex;gap:16px;flex-wrap:wrap;margin-bottom:14px">'
    +'<div style="background:rgba(91,148,255,0.12);border-radius:8px;padding:10px 16px;min-width:140px">'
    +'<div style="font-size:11px;color:#6b6e85;text-transform:uppercase;letter-spacing:.5px;margin-bottom:4px">Auszahlungen gesamt</div>'
    +'<div style="font-size:20px;font-weight:700;color:#5b94ff">'+eur(gesamtJahr)+'</div></div>'
    +'<div style="background:rgba(22,163,74,0.15);border-radius:8px;padding:10px 16px;min-width:140px">'
    +'<div style="font-size:11px;color:#6b6e85;text-transform:uppercase;letter-spacing:.5px;margin-bottom:4px">Bereits bezahlt</div>'
    +'<div style="font-size:20px;font-weight:700;color:#15803d">'+eur(bezahltJahr)+'</div></div>'
    +'<div style="background:rgba(217,119,6,0.15);border-radius:8px;padding:10px 16px;min-width:140px">'
    +'<div style="font-size:11px;color:#6b6e85;text-transform:uppercase;letter-spacing:.5px;margin-bottom:4px">Noch offen</div>'
    +'<div style="font-size:20px;font-weight:700;color:'+(offenJahr>0?'#b91c1c':'#5b6072')+'">'+eur(offenJahr)+'</div></div>'
    +'</div>';

  $('#kw-jahr-content').html(summary+h);
}

// Jahresübersicht als echtes PDF herunterladen (Querformat wegen vieler Spalten)
function kwGenerateJahrPdf(d) {
  if (!window.jspdf || !window.jspdf.jsPDF) { toast('PDF-Bibliothek nicht geladen. Bitte Seite neu laden.', 'err'); return; }
  pdfLogo(function (logo) { kwGenerateJahrPdfMitLogo(d, logo); });
}
function kwGenerateJahrPdfMitLogo(d, logo) {
  var fmtEur = pdfEur;
  var trainer = d.trainer || [], jahr = d.jahr;
  var doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', orientation: 'landscape' });
  var pageW = doc.internal.pageSize.getWidth(), pageH = doc.internal.pageSize.getHeight();
  var mL = 12, mR = 12, y = 16;
  var colBlue = [30, 58, 95], colHead = [232, 238, 249];
  var quartale = ['Q1', 'Q2', 'Q3', 'Q4'];

  // Kopf mit Seitenlogo
  y = pdfKopf(doc, logo, 'Jahresuebersicht Abrechnungen ' + jahr, '', mL);

  // Summen berechnen
  var gesamtJahr = 0, bezahltJahr = 0, offenJahr = 0;
  trainer.forEach(function (t) { gesamtJahr += t.gesamt; bezahltJahr += t.bezahlt; offenJahr += t.offen; });

  // Zusammenfassungs-Boxen
  doc.setFontSize(9);
  function box(x, w, label, val, rgb) {
    doc.setFillColor(rgb[0], rgb[1], rgb[2]); doc.roundedRect(x, y, w, 15, 2, 2, 'F');
    doc.setTextColor(90, 90, 90); doc.setFont('helvetica', 'normal'); doc.setFontSize(8);
    doc.text(label, x + 4, y + 5);
    doc.setTextColor.apply(doc, colBlue); doc.setFont('helvetica', 'bold'); doc.setFontSize(12);
    doc.text(val, x + 4, y + 12);
  }
  var bw = (pageW - mL - mR - 8) / 3;
  box(mL, bw, 'Auszahlungen gesamt', fmtEur(gesamtJahr), [238, 243, 252]);
  box(mL + bw + 4, bw, 'Bereits bezahlt', fmtEur(bezahltJahr), [233, 245, 236]);
  box(mL + 2 * (bw + 4), bw, 'Noch offen', fmtEur(offenJahr), [250, 240, 230]);
  y += 22;

  // Tabelle
  var cols = ['Trainer', 'Q1', 'Q2', 'Q3', 'Q4', 'Gesamt', 'Bezahlt', 'Offen'];
  var innerW = pageW - mL - mR;
  var wTr = innerW * 0.24, wQ = innerW * 0.10, wRest = innerW * 0.12;
  var widths = [wTr, wQ, wQ, wQ, wQ, wRest, wRest, wRest];

  function headerRow() {
    var x = mL;
    doc.setFillColor.apply(doc, colHead); doc.rect(mL, y - 4, innerW, 7, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(40, 40, 40);
    cols.forEach(function (c, i) {
      var alignR = (i >= 1);
      doc.text(c, alignR ? x + widths[i] - 2 : x + 2, y, { align: alignR ? 'right' : 'left' });
      x += widths[i];
    });
    y += 6;
  }
  headerRow();

  doc.setFont('helvetica', 'normal'); doc.setTextColor(30, 30, 30);
  trainer.forEach(function (t) {
    if (y > pageH - 18) { doc.addPage(); y = 16; headerRow(); doc.setFont('helvetica', 'normal'); doc.setTextColor(30, 30, 30); }
    var x = mL;
    doc.setFontSize(9);
    doc.text(String(t.trainer_name || ''), x + 2, y); x += widths[0];
    quartale.forEach(function (q, qi) {
      var qd = t.quartale[q];
      doc.text(qd ? fmtEur(qd.gesamt) : '-', x + widths[qi + 1] - 2, y, { align: 'right' });
      x += widths[qi + 1];
    });
    doc.setFont('helvetica', 'bold');
    doc.text(fmtEur(t.gesamt), x + widths[5] - 2, y, { align: 'right' }); x += widths[5];
    doc.setFont('helvetica', 'normal');
    doc.text(fmtEur(t.bezahlt), x + widths[6] - 2, y, { align: 'right' }); x += widths[6];
    doc.text(fmtEur(t.offen), x + widths[7] - 2, y, { align: 'right' });
    doc.setDrawColor(235, 235, 235); doc.line(mL, y + 1.5, pageW - mR, y + 1.5);
    y += 6;
  });

  // Summenzeile
  if (y > pageH - 18) { doc.addPage(); y = 16; }
  var x2 = mL;
  doc.setFillColor(238, 243, 252); doc.rect(mL, y - 4, innerW, 7, 'F');
  doc.setFont('helvetica', 'bold'); doc.setTextColor.apply(doc, colBlue);
  doc.text('Gesamt ' + jahr, x2 + 2, y); x2 += widths[0] + widths[1] + widths[2] + widths[3] + widths[4];
  doc.text(fmtEur(gesamtJahr), x2 + widths[5] - 2, y, { align: 'right' }); x2 += widths[5];
  doc.text(fmtEur(bezahltJahr), x2 + widths[6] - 2, y, { align: 'right' }); x2 += widths[6];
  doc.text(fmtEur(offenJahr), x2 + widths[7] - 2, y, { align: 'right' });

  doc.save('Jahresuebersicht_' + jahr + '.pdf');
}

$('#kw-jahr-pdf').on('click', function () {
  if (!S_jahrData) { toast('Bitte zuerst eine Jahresübersicht laden.', 'err'); return; }
  kwGenerateJahrPdf(S_jahrData);
});

$('#kw-csv-export').on('click',function(){
  var $b=$(this).beschaeftigt('Exportiert…');
  var jahr=$('#kw-jahr-sel').val();
  ajax('lsv07i_abr_csv_export',{jahr:jahr}).done(function(r){
    if(!r.success){toast((r.data&&r.data.message)?r.data.message:'CSV-Export fehlgeschlagen.','err');return;}
    // CSV als Datei-Download auslösen
    var blob=new Blob([r.data.csv],{type:'text/csv;charset=utf-8;'});
    var url=URL.createObjectURL(blob);
    var a=document.createElement('a');
    a.href=url;a.download='abrechnungen_'+jahr+'.csv';
    document.body.appendChild(a);a.click();
    document.body.removeChild(a);URL.revokeObjectURL(url);
    toast(r.data.rows+' Abrechnungen exportiert.');
  }).fail(function(xhr){toast(errMsg(xhr),'err');})
    .always(function(){$b.frei('CSV exportieren');});
});

/* ══ SCHWIMMER-PROFIL MODAL ═════════════════════════════════ */
$(document).on('click','.sw-row, .sw-zeile',function(){
  var sid=$(this).data('sid');
  if(!sid)return;
  $('#m-sw-profil-ttl').text('Wird geladen…');
  skel($('#m-sw-profil-bd'),'lines',6);
  openModal('m-sw-profil');
  ajax('lsv07i_schwimmen_get_profil',{swimmer_id:sid}).done(function(r){
    if(!r.success){$('#m-sw-profil-bd').html('<div class="i-notice i-notice-r">'+esc(r.data&&r.data.message?r.data.message:'Fehler')+'</div>');return;}
    renderSwProfil(r.data);
  }).fail(function(xhr){$('#m-sw-profil-bd').html('<div class="i-notice i-notice-r">'+esc(errMsg(xhr))+'</div>');});
});

// Zwischenspeicher für die Bestzeiten des aktuell geöffneten Profils
var SW_PROFIL_BZ='';
// Button im Profil öffnet das Bestzeiten-Popup
$(document).on('click','#prof-bz-btn',function(){
  var ttl=$('#m-sw-profil-ttl').text();
  $('#m-sw-bz-ttl').text('Bestzeiten – '+ttl);
  $('#m-sw-bz-bd').html(SW_PROFIL_BZ||'<span class="i-muted">Keine Bestzeiten.</span>');
  openModal('m-sw-bz');
});

function renderSwProfil(d){
  // Gegen unvollständige Antworten absichern: fehlt ein Block, brach die
  // Anzeige vorher mit einem Fehler ab und das Fenster blieb leer.
  d = d || {};
  var s=d.swimmer||{}, anw=d.anwesenheit||{}, bz=d.bestzeiten||[];
  if(!s.id&&!s.last_name){
    $('#m-sw-profil-bd').html('<div class="i-notice i-notice-r">Profil konnte nicht geladen werden.</div>');
    return;
  }
  var name=esc((s.last_name||'')+', '+(s.first_name||''));
  $('#m-sw-profil-ttl').text(s.first_name+' '+s.last_name);

  // Attest
  var attColor=s.attest_status==='abgelaufen'?'#b91c1c':s.attest_status==='laeuft_ab'?'#d97706':'#16a34a';
  var attLabel=s.attest_status==='abgelaufen'?'Abgelaufen':s.attest_status==='laeuft_ab'?'Läuft bald ab':s.attest_status==='gueltig'?'Gültig':'Kein Attest';
  var attHtml=s.attest_expires&&s.attest_expires!=='0000-00-00'
    ?'<span style="color:'+attColor+';font-weight:600">'+de(s.attest_expires)+'</span> <span style="font-size:11px;color:'+attColor+'">'+attLabel+'</span>'
    :'<span style="color:#7c7f94">Kein Attest hinterlegt</span>';

  // Anwesenheitsquote
  var gesamt=anw.sessions_mann||0;
  var quote=gesamt>0?Math.round(anw.anwesend/gesamt*100):0;
  var qColor=quote>=75?'#16a34a':quote>=50?'#d97706':'#b91c1c';

  // Letzte Trainings (max 8)
  var letzteH='';
  if(anw.letzte&&anw.letzte.length){
    $.each(anw.letzte,function(i,t){
      var icon,color;
      if(t.ausgefallen==1){icon='✕';color='#5b6072';}
      else if(t.status==='anwesend'){icon='✓';color='#16a34a';}
      else if(t.status==='entschuldigt'){icon='E';color='#d97706';}
      else if(t.status==='abwesend'){icon='✗';color='#b91c1c';}
      else{icon='?';color='#5b6072';}
      letzteH+='<span title="'+de(t.training_datum)+(t.ausgefallen==1?' (Ausgefallen)':'')+'" style="display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:50%;background:'+color+'22;color:'+color+';font-size:13px;font-weight:700;border:1.5px solid '+color+'40">'+icon+'</span>';
    });
  }else{letzteH='<span style="color:#7c7f94;font-size:12px">Keine Daten</span>';}

  // Bestzeiten — werden in einem separaten Popup angezeigt
  var bzPopupH='';
  var bzCount = (bz&&bz.length)?bz.length:0;
  if(bz&&bz.length){
    var STRECKEN_LABELS={
      '50F':'50m Freistil','100F':'100m Freistil','200F':'200m Freistil','400F':'400m Freistil','800F':'800m Freistil','1500F':'1500m Freistil',
      '50B':'50m Brust','100B':'100m Brust','200B':'200m Brust',
      '50R':'50m Rücken','100R':'100m Rücken','200R':'200m Rücken',
      '50S':'50m Schmetterling','100S':'100m Schmetterling','200S':'200m Schmetterling',
      '100L':'100m Lagen','200L':'200m Lagen','400L':'400m Lagen'
    };
    bzPopupH='<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">';
    $.each(bz,function(i,b){
      bzPopupH+='<div style="background:rgba(91,148,255,0.12);border-radius:6px;padding:8px 10px">'
        +'<div style="font-size:11px;color:#6b6e85">'+esc(STRECKEN_LABELS[b.strecke]||b.strecke)+'</div>'
        +'<div style="font-size:15px;font-weight:700;font-family:monospace;color:#5b94ff;letter-spacing:.5px">'+esc(b.zeit_raw)+'</div>'
        +'<div style="font-size:10px;color:#7c7f94">'+(b.datum?de(b.datum):'eingel. '+de(b.importiert_am?b.importiert_am.slice(0,10):''))+'</div>'
        +'</div>';
    });
    bzPopupH+='</div>';
    if(s.id)bzPopupH+='<button type="button" class="i-btn i-btn-p bz-verlauf-btn" data-sw="'+parseInt(s.id,10)+'" style="width:100%;margin-top:10px">Verlauf als Grafik</button>';
  }else{bzPopupH='<span style="color:#6b6e85;font-size:13px">Keine Bestzeiten erfasst.</span>';}
  // Inhalt fürs Popup zwischenspeichern, Button öffnet es
  SW_PROFIL_BZ=bzPopupH;
  var bzH = bzCount>0
    ? '<button id="prof-bz-btn" class="i-btn i-btn-g" style="width:100%">Bestzeiten anzeigen ('+bzCount+')</button>'
    : '<span style="color:#7c7f94;font-size:12px">Keine Bestzeiten erfasst</span>';

  // Kontaktpersonen
  var ktH='';
  if(s.kontakte&&s.kontakte.length){
    $.each(s.kontakte,function(i,k){
      ktH+='<div style="padding:8px 0;border-bottom:1px solid #f0f4f8">'
        +'<div style="font-weight:500;font-size:13px">'+esc(k.name)+'</div>'
        +'<div style="font-size:12px;margin-top:2px;display:flex;flex-wrap:wrap;gap:8px">';
      if(k.telefon)ktH+='<a href="tel:'+esc(k.telefon)+'" style="color:#5b94ff;display:flex;align-items:center;gap:3px">📞 '+esc(k.telefon)+'</a>';
      if(k.email)ktH+='<a href="mailto:'+esc(k.email)+'" style="color:#5b94ff;display:flex;align-items:center;gap:3px">✉ '+esc(k.email)+'</a>';
      ktH+='</div></div>';
    });
  }else{ktH='<span style="color:#7c7f94;font-size:12px">Keine Kontaktpersonen</span>';}

  var sek=function(lbl,val){return '<div style="margin-bottom:16px">'
    +'<div style="font-size:11px;font-weight:700;color:#6b6e85;text-transform:uppercase;letter-spacing:.5px;margin-bottom:6px">'+lbl+'</div>'
    +val+'</div>';};

  // Alle Mannschaften des Schwimmers
  var gruppenStr=s.alle_gruppen_namen&&s.alle_gruppen_namen.length?s.alle_gruppen_namen.map(esc).join(' / '):esc(s.mannschaft_name||'–');
  var html='<div style="padding:16px 18px">'
    // Avatar + Name
    +'<div style="display:flex;align-items:center;gap:14px;margin-bottom:20px;padding-bottom:16px;border-bottom:1px solid #e5edf5">'
    +'<div style="width:56px;height:56px;border-radius:50%;background:linear-gradient(135deg,#5b94ff,#3584e4);display:flex;align-items:center;justify-content:center;font-size:22px;font-weight:700;color:#1c1d2e;flex-shrink:0">'+esc(s.first_name.charAt(0))+esc(s.last_name.charAt(0))+'</div>'
    +'<div><div style="font-size:18px;font-weight:700;color:#1c1d2e">'+esc(s.first_name+' '+s.last_name)+'</div>'
    +'<div style="font-size:13px;color:#6b6e85">'+gruppenStr+(s.birth_date&&s.birth_date!=='0000-00-00'?' · '+de(s.birth_date):'')+'</div>'
    +(s.dsv_id?'<div style="font-size:11px;color:#6b6e85">DSV-ID: '+esc(s.dsv_id)+'</div>':'')
    +(s.email?'<a href="mailto:'+esc(s.email)+'" style="font-size:12px;color:#5b94ff">'+esc(s.email)+'</a>':'')
    +(parseInt(s.datenschutz)?'<div style="font-size:11px;color:#22c55e;margin-top:2px">✓ Datenschutz unterzeichnet</div>':'<div style="font-size:11px;color:#b91c1c;margin-top:2px">✗ Datenschutz fehlt</div>')
    +'</div></div>'

    // Attest
    +sek('Attest', attHtml)

    // Anwesenheit
    +sek('Anwesenheit', '<div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">'
      +'<div style="text-align:center"><div style="font-size:26px;font-weight:800;color:'+qColor+'">'+quote+'%</div>'
      +'<div style="font-size:11px;color:#6b6e85">von '+gesamt+' erfassten Trainings</div></div>'
      +'<div style="font-size:12px;color:#6b6e85;line-height:1.8">'
      +'<span style="color:#22c55e;font-weight:600">'+anw.anwesend+'✓</span> anwesend&nbsp;&nbsp;'
      +'<span style="color:#b91c1c;font-weight:600">'+anw.abwesend+'✗</span> abwesend&nbsp;&nbsp;'
      +'<span style="color:#d97706;font-weight:600">'+anw.entschuldigt+'E</span> entschuldigt'
      +'</div></div>'
      +'<div style="margin-top:10px"><div style="font-size:11px;color:#7c7f94;margin-bottom:6px">Letzte Trainings (neueste zuerst)</div>'
      +'<div style="display:flex;gap:4px;flex-wrap:wrap">'+letzteH+'</div></div>'
    )

    // Bestzeiten
    +sek('Bestzeiten', bzH)

    // Dateien — werden asynchron nach dem Render geladen
    +sek('Dateien', '<div id="prof-dateien"><span class="i-laedt" style="color:#7c7f94;font-size:12px">Lade…</span></div>')

    // Kontakte
    +sek('Kontaktpersonen', ktH)

    // Notizen
    +(s.notes?sek('Notizen','<div style="font-size:13px;color:#6b6e85;line-height:1.6;white-space:pre-wrap">'+esc(s.notes)+'</div>'):'')

    // Bearbeiten-Knopf nur, wenn das Speichern danach auch durchgeht — der
    // Server sagt das mit kann_bearbeiten. Wer nur Leserecht auf alle
    // Mannschaften hat (oder eine fremde Mannschaft ansieht), bekommt statt
    // eines Knopfes, der später abgewiesen wird, einen klaren Hinweis.
    +(d.kann_bearbeiten
      ? '<div style="padding:12px 0 4px;border-top:1px solid #e5edf5;margin-top:12px;display:flex;flex-direction:column;gap:8px">'
        +'<button id="prof-edit-btn" class="i-btn i-btn-p" data-sid="'+s.id+'" style="width:100%">Daten bearbeiten</button>'
        /* Versetzen steht hier, im Mannschaftsbuch — dort, wo man mit der
           Mannschaft arbeitet und merkt, dass jemand in der falschen
           steht. */
        +'<button id="prof-mv-btn" class="i-btn i-btn-g" data-sid="'+s.id+'" style="width:100%">In andere Mannschaft versetzen</button>'
        +'</div>'
      : '<div class="i-muted" id="prof-nur-lesen" style="padding:12px 0 4px;border-top:1px solid #e5edf5;margin-top:12px;font-size:12px">Nur-Lese-Ansicht — diese Daten lassen sich hier nicht ändern.</div>')

    +'</div>';

  $('#m-sw-profil-bd').html(html);

  // Dateien des Schwimmers asynchron nachladen
  loadProfDateien(s.id);
}

// Profil-Datei-Sektion neu rendern (eigene Funktion, weil sie nach
// Upload/Delete erneut aufgerufen werden muss).
function loadProfDateien(sid){
  var $box=$('#prof-dateien');
  if(!$box.length)return;
  $box.html('<span class="i-laedt" style="color:#7c7f94;font-size:12px">Lade…</span>');
  ajax('lsv07i_sw_datei_list',{schwimmer_id:sid}).done(function(r){
    if(!r||!r.success){
      var msg=(r&&r.data&&r.data.message)?r.data.message:'Keine Berechtigung oder Fehler.';
      $box.html('<span style="color:#7c7f94;font-size:12px">'+esc(msg)+'</span>');
      return;
    }
    // Backend liefert jetzt {files, can}
    var files=(r.data&&r.data.files)?r.data.files:(Array.isArray(r.data)?r.data:[]);
    var can=(r.data&&r.data.can)?r.data.can:{upload:false,delete:false};

    var h='';

    // Upload-Form (nur wenn User Upload-Recht hat)
    if(can.upload){
      h+='<div style="margin-bottom:10px">'
        +'<button type="button" class="i-btn i-btn-g i-btn-sm prof-datei-add" data-sid="'+sid+'">+ Datei hochladen</button>'
        +'<div class="prof-datei-form" data-sid="'+sid+'" style="display:none;margin-top:8px;padding:10px;background:rgba(91,148,255,0.12);border-radius:8px">'
        +'<input type="file" class="prof-datei-input i-ctl" accept=".pdf,.jpg,.jpeg,.png">'
        +'<input type="text" class="prof-datei-kom i-ctl" placeholder="Kommentar (optional, z.B. \'Attest 2025/2026\')" maxlength="500" style="margin-top:6px">'
        +'<div style="display:flex;gap:6px;justify-content:flex-end;margin-top:8px">'
        +'<button type="button" class="i-btn i-btn-r i-btn-sm prof-datei-cancel">Abbrechen</button>'
        +'<button type="button" class="i-btn i-btn-p i-btn-sm prof-datei-upload" data-sid="'+sid+'">Hochladen</button>'
        +'</div>'
        +'<div class="i-lbl-hint" style="margin-top:6px">PDF, JPG, PNG · max. 5 MB</div>'
        +'</div></div>';
    }

    if(!files.length){
      h+='<span style="color:#7c7f94;font-size:12px">Keine Dateien hochgeladen</span>';
      $box.html(h);
      return;
    }

    h+='<div style="display:flex;flex-direction:column;gap:6px">';
    $.each(files,function(i,f){
      var size=Math.round(f.groesse/1024);
      var sizeStr=size>1024?(Math.round(size/1024*10)/10)+' MB':size+' kB';
      var dat=f.hochgeladen_am?de(String(f.hochgeladen_am).slice(0,10)):'';
      var icon=f.mime_type==='application/pdf'?'📄':'🖼';
      var dlUrl=LSV07I.ajax_url+'?action=lsv07i_sw_datei_download&id='+f.id+'&nonce='+encodeURIComponent(LSV07I.nonce);
      var kom=f.kommentar?'<div style="font-size:11.5px;color:#6b6e85;margin-top:2px">'+esc(f.kommentar)+'</div>':'';
      var delBtn=can['delete']
        ?'<button type="button" class="i-btn i-btn-r i-btn-sm prof-datei-del" data-id="'+f.id+'" data-sid="'+sid+'" title="Löschen" style="flex-shrink:0">✕</button>'
        :'';
      h+='<div style="display:flex;align-items:flex-start;gap:8px;padding:8px 10px;background:rgba(91,148,255,0.12);border-radius:8px">'
        +'<span style="font-size:18px;flex-shrink:0">'+icon+'</span>'
        +'<div style="flex:1;min-width:0">'
        +'<a href="'+dlUrl+'" target="_blank" style="font-size:13px;font-weight:600;color:#5b94ff;word-break:break-all">'+esc(f.dateiname)+'</a>'
        +'<div style="font-size:11px;color:#6b6e85;margin-top:1px">'+sizeStr+' · '+esc(dat)+' · '+esc(f.hochgeladen_von_name||'?')+'</div>'
        +kom
        +'</div>'
        +delBtn
        +'</div>';
    });
    h+='</div>';
    $box.html(h);
  }).fail(function(){
    $box.html('<span style="color:#7c7f94;font-size:12px">Dateien konnten nicht geladen werden.</span>');
  });
}

// ─── Profil-Datei: Upload-Form öffnen / schließen ─────────────────────
$(document).on('click','.prof-datei-add',function(){
  $(this).next('.prof-datei-form').show();
  $(this).hide();
});
$(document).on('click','.prof-datei-cancel',function(){
  var $form=$(this).closest('.prof-datei-form');
  $form.find('.prof-datei-input').val('');
  $form.find('.prof-datei-kom').val('');
  $form.hide();
  $form.prev('.prof-datei-add').show();
});

// Upload aus Profil
$(document).on('click','.prof-datei-upload',function(){
  var $btn=$(this);
  var sid=$btn.data('sid');
  var $form=$btn.closest('.prof-datei-form');
  var fileInput=$form.find('.prof-datei-input')[0];
  if(!fileInput.files||!fileInput.files.length){feldFehler('Bitte eine Datei wählen.',fileInput);return;}
  var file=fileInput.files[0];
  if(file.size>5*1024*1024){toast('Datei zu groß (max. 5 MB).','err');return;}

  var fd=new FormData();
  fd.append('action','lsv07i_sw_datei_upload');
  fd.append('nonce',LSV07I.nonce);
  fd.append('schwimmer_id',sid);
  fd.append('datei',file);
  fd.append('kommentar',$form.find('.prof-datei-kom').val()||'');

  $btn.beschaeftigt('Lädt hoch…');
  startLoader();
  $.ajax({
    url:LSV07I.ajax_url,
    type:'POST',
    data:fd,
    processData:false,
    contentType:false,
    // Siehe Profilbild-Upload: ohne dataType gilt eine Antwort mit
    // unerwartetem Content-Type als Misserfolg, obwohl sie geklappt hat.
    dataType:'json',
    timeout:30000
  }).done(function(r){
    if(!r||r==='0'){toast('Endpunkt nicht erreichbar.','err');return;}
    if(!r.success){
      toast((r.data&&r.data.message)||'Upload fehlgeschlagen.','err');
      return;
    }
    toast(r.data.message||'Hochgeladen.');
    loadProfDateien(sid);
  }).fail(function(xhr){
    toast('Upload-Fehler: '+errMsg(xhr),'err');
  }).always(function(){
    $btn.frei('Hochladen');
    stopLoader();
  });
});

// Löschen aus Profil
$(document).on('click','.prof-datei-del',function(){
  var id=$(this).data('id'),sid=$(this).data('sid');
  if(!confirm('Diese Datei wirklich löschen?'))return;
  ajax('lsv07i_sw_datei_delete',{id:id}).done(function(r){
    if(!r||!r.success){toast((r&&r.data&&r.data.message)||'Fehler.','err');return;}
    toast(r.data.message||'Gelöscht.');
    loadProfDateien(sid);
  });
});

// ── Schwimmer-Daten bearbeiten (Trainer/Schwimmwart/Admin) ────────
// Das aktuelle Profil-Objekt cachen für den Edit-Modus
var _currentProfilSwimmer=null;

$(document).on('click','#prof-edit-btn',function(e){
  e.preventDefault();
  e.stopPropagation();
  var sid=$(this).data('sid');
  ajax('lsv07i_schwimmen_get_profil',{swimmer_id:sid}).done(function(r){
    if(!r.success){toast(r.data&&r.data.message?r.data.message:'Fehler beim Laden.','err');return;}
    _currentProfilSwimmer=r.data.swimmer;
    var s=r.data.swimmer||{};
    var kontakte=s.kontakte||[];
    var ktH='';
    for(var i=0;i<3;i++){
      var k=kontakte[i]||{name:'',telefon:'',email:''};
      ktH+='<div class="prof-kontakt-row" style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;margin-bottom:6px">'
        +'<input type="text" class="i-ctl prof-kt-name" placeholder="Name" value="'+esc(k.name||'')+'" style="font-size:12px">'
        +'<input type="text" class="i-ctl prof-kt-tel" placeholder="Telefon" value="'+esc(k.telefon||'')+'" style="font-size:12px">'
        +'<input type="email" class="i-ctl prof-kt-mail" placeholder="E-Mail" value="'+esc(k.email||'')+'" style="font-size:12px">'
        +'</div>';
    }
    var html='<div style="padding:16px 18px">'
      +'<h3 style="margin:0 0 12px;font-size:15px;color:#1c1d2e">'+esc(s.first_name+' '+s.last_name)+' bearbeiten</h3>'
      +'<div style="font-size:12px;color:#6b6e85;margin-bottom:12px">Name, Geburtsdatum und Mannschaft k\u00f6nnen nur von Admins ge\u00e4ndert werden.</div>'
      +'<input type="hidden" id="prof-edit-id" value="'+s.id+'">'
      +'<label class="i-lbl">Attest g\u00fcltig bis</label>'
      +'<input type="date" id="prof-edit-attest" class="i-ctl" value="'+(s.attest_expires&&s.attest_expires!=='0000-00-00'?s.attest_expires:'')+'">'
      +'<label class="i-lbl">DSV-ID</label>'
      +'<input type="text" id="prof-edit-dsv" class="i-ctl" value="'+esc(s.dsv_id||'')+'">'
      +'<label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:13px;margin-top:10px">'
      +'<input type="checkbox" id="prof-edit-ds" '+(parseInt(s.datenschutz)?'checked':'')+' style="width:15px;height:15px;accent-color:#5b94ff"> Datenschutz unterzeichnet</label>'
      +'<label class="i-lbl" style="margin-top:10px">Kontaktpersonen (max. 3)</label>'
      +ktH
      +'<label class="i-lbl">Notizen</label>'
      +'<textarea id="prof-edit-notes" class="i-ctl" rows="3" style="resize:vertical">'+esc(s.notes||'')+'</textarea>'
      +'<div style="display:flex;gap:8px;margin-top:14px">'
      +'<button id="prof-edit-abbr" class="i-btn i-btn-r" style="flex:1">Abbrechen</button>'
      +'<button id="prof-edit-save" class="i-btn i-btn-p" style="flex:1">Speichern</button>'
      +'</div></div>';
    $('#m-sw-profil-bd').html(html);
    $('#m-sw-profil-ttl').text('Bearbeiten: '+s.first_name+' '+s.last_name);
  }).fail(function(xhr){toast(errMsg(xhr),'err');});
});

/* ══ VERSETZEN AUS DEM MANNSCHAFTSBUCH ════════════════════════════════
   Woher: eine Mannschaft, die man betreut (der Server prüft dasselbe wie
   beim Ändern der Daten). Wohin: jede Mannschaft des Vereins — auch
   eine, die man selbst nicht betreut. Genau das war vorher nicht
   möglich, und deshalb musste für jede Umgruppierung jemand mit mehr
   Rechten herhalten.

   Der Hinweis im Dialog ist kein Beiwerk: Versetzen ändert, wer die
   Daten dieser Person sehen darf. Wer die Zielmannschaft nicht betreut,
   sieht den Sportler danach nicht mehr — das soll man vorher wissen und
   nicht hinterher suchen. */
$(document).on('click','#prof-mv-btn',function(e){
  e.preventDefault();
  e.stopPropagation();
  var sid=$(this).data('sid');
  var name=$('#m-sw-profil-ttl').text();
  var $b=$(this).beschaeftigt('Lädt…');
  ajax('lsv07i_schwimmen_ziele',{swimmer_id:sid}).done(function(r){
    $b.frei('In andere Mannschaft versetzen');
    if(!r||!r.success){toast((r&&r.data&&r.data.message)||'Fehler beim Laden.','err');return;}
    var mann=r.data.mannschaften||[], aktuell=parseInt(r.data.aktuell,10)||0;
    /* Die Mannschaft, in der er schon steht, gehört nicht in die
       Auswahl: Sie würde nur einen Fehlgriff anbieten. */
    var aktuellName='', ziele=[];
    $.each(mann,function(_,m){
      if(parseInt(m.id,10)===aktuell){aktuellName=m.name;return;}
      ziele.push(m);
    });
    if(!ziele.length){
      toast('Es gibt keine andere Mannschaft, in die versetzt werden könnte.','err');
      return;
    }
    var opts='<option value="">— Mannschaft wählen —</option>';
    $.each(ziele,function(_,m){
      opts+='<option value="'+m.id+'">'+esc(m.name)+'</option>';
    });
    $('#swmv-popup').remove();
    $('body').append(
      '<div id="swmv-popup" class="i-ov open" style="z-index:100000">'
      +'<div class="i-modal" style="max-width:420px">'
      +'<div class="i-mhd"><span>Versetzen</span>'
      +'<button type="button" class="i-mx" id="swmv-x" aria-label="Schliessen">&#10005;</button></div>'
      +'<div class="i-mbd">'
      +'<div style="font-weight:600;margin-bottom:4px">'+esc(name)+'</div>'
      +(aktuellName?'<div class="i-muted" style="font-size:12px;margin-bottom:12px">Jetzt in: '+esc(aktuellName)+'</div>':'')
      +'<label class="i-lbl" for="swmv-ziel">Neue Mannschaft</label>'
      +'<select id="swmv-ziel" class="i-ctl" style="width:100%;margin-bottom:12px">'+opts+'</select>'
      +'<div class="i-notice" style="font-size:12px;margin:0 0 14px">'
      +'Der Sportler gehört danach <strong>nur noch</strong> zur neuen Mannschaft. '
      +'Betreust du sie nicht, siehst du ihn danach nicht mehr. Der Vorgang wird protokolliert.'
      +'</div>'
      +'<div style="display:flex;gap:8px;justify-content:flex-end">'
      +'<button class="i-btn i-btn-g" id="swmv-abbruch">Abbrechen</button>'
      +'<button class="i-btn i-btn-p" id="swmv-ok" data-sid="'+sid+'">Versetzen</button>'
      +'</div></div></div></div>');
  }).fail(function(xhr){
    $b.frei('In andere Mannschaft versetzen');
    toast(errMsg(xhr),'err');
  });
});

$(document).on('click','#swmv-abbruch, #swmv-x',function(){$('#swmv-popup').remove();});

$(document).on('click','#swmv-ok',function(){
  var sid=$(this).data('sid');
  var ziel=$('#swmv-ziel').val();
  if(!ziel){feldFehler('Bitte eine Mannschaft wählen.','#swmv-ziel');return;}
  var $b=$(this).beschaeftigt('…');
  ajax('lsv07i_schwimmen_verschieben',{swimmer_id:sid,ziel_mannschaft_id:ziel}).done(function(r){
    if(!r||!r.success){
      $b.frei('Versetzen');
      toast((r&&r.data&&r.data.message)||'Das Versetzen ging nicht.','err');
      return;
    }
    $('#swmv-popup').remove();
    toast('Versetzt nach '+(r.data.ziel_name||'der neuen Mannschaft')+'.');
    /* Steht der Sportler jetzt in einer Mannschaft, die dieses Konto
       nicht betreut, gibt es sein Profil für dieses Konto nicht mehr —
       dann bleibt es nicht offen stehen. */
    if(!r.data.noch_sichtbar){
      closeModal('m-sw-profil');
    }else{
      ajax('lsv07i_schwimmen_get_profil',{swimmer_id:sid}).done(function(r2){
        if(r2&&r2.success)renderSwProfil(r2.data);
      });
    }
    // Die Mannschaftslisten stimmen nicht mehr — neu holen.
    loadSchwimmen();
  }).fail(function(xhr){
    $b.frei('Versetzen');
    toast(errMsg(xhr),'err');
  });
});

// Abbrechen → Profil neu laden
$(document).on('click','#prof-edit-abbr',function(){
  var sid=$('#prof-edit-id').val();
  if(!sid)return;
  skel($('#m-sw-profil-bd'),'lines',6);
  ajax('lsv07i_schwimmen_get_profil',{swimmer_id:sid}).done(function(r){
    if(r.success)renderSwProfil(r.data);
  });
});

// Speichern
$(document).on('click','#prof-edit-save',function(){
  var sid=$('#prof-edit-id').val();
  var kontakte=[];
  $('.prof-kontakt-row').each(function(){
    var name=$(this).find('.prof-kt-name').val().trim();
    var tel=$(this).find('.prof-kt-tel').val().trim();
    var mail=$(this).find('.prof-kt-mail').val().trim();
    if(name||tel||mail)kontakte.push({name:name,telefon:tel,email:mail});
  });
  var $b=$(this).beschaeftigt('Speichern\u2026');
  ajax('lsv07i_schwimmen_update_schwimmer',{
    id:sid,
    attest_expires:$('#prof-edit-attest').val(),
    dsv_id:$('#prof-edit-dsv').val(),
    datenschutz:$('#prof-edit-ds').is(':checked')?1:0,
    notes:$('#prof-edit-notes').val(),
    kontakte_json:JSON.stringify(kontakte)
  }).done(function(r){
    if(r.success){
      toast(r.data&&r.data.message?r.data.message:'Gespeichert.');
      // Profil neu laden
      ajax('lsv07i_schwimmen_get_profil',{swimmer_id:sid}).done(function(r2){
        if(r2.success)renderSwProfil(r2.data);
      });
      // Mannschaftsliste neu rendern
      if(typeof renderMann==='function')renderMann($('#mv-filter').val());
    }else{
      toast(r.data&&r.data.message?r.data.message:'Fehler.','err');
    }
  }).fail(function(xhr){toast(errMsg(xhr),'err');}).always(function(){$b.frei('Speichern');});
});

/* ══ DATEN EINLESEN (ab 9.0.0) ════════════════════════════════════
   Ein Assistent für alle Datenarten. Was es je Art zu wissen gibt —
   Spalten, Pflichtfelder, Hinweise — kommt vom Server; hier steht nur
   der Weg: Art wählen, Datei lesen, Spalten zuordnen, Vorschau,
   einlesen.

   Gerechnet wird nichts davon im Browser. Die Vorschau ist eine
   Antwort des Servers auf dieselben Daten, mit denen hinterher
   geschrieben wird — darum stimmt sie.

   Die alten Einzel-Importe (Trainer, Schwimmer) sind damit abgelöst.
   Ihre Endpunkte bleiben registriert, falls noch ein altes Lesezeichen
   darauf zeigt; die Oberfläche führt nicht mehr dorthin. */
var IMP = { arten:null, art:'', csv:'', delim:';', spalten:[], zuordnung:[], dateiname:'' };

function impSchritt(n){
  $('#imp-s1,#imp-s2,#imp-s3,#imp-s4').hide();
  $('#imp-s'+n).show();
  $('.imp-dot').each(function(){
    var s=parseInt($(this).data('s'),10);
    $(this).toggleClass('on',s<=n).toggleClass('jetzt',s===n);
  });
}

function impArtenLaden(){
  if(IMP.arten)return;
  ajax('lsv07i_import_arten').done(function(r){
    if(!r||!r.success){
      $('#imp-art').html('<option value="">Die Datenarten konnten nicht geladen werden</option>');
      return;
    }
    IMP.arten=r.data.arten||{};
    /* Nach Bereich gruppiert — so steht Schwimmen bei Schwimmen und
       Triathlon bei Triathlon, auch wenn es zwanzig Arten sind. */
    var nach={};
    $.each(IMP.arten,function(key,a){ (nach[a.bereich]=nach[a.bereich]||[]).push([key,a]); });
    var h='<option value="">— bitte wählen —</option>';
    $.each(nach,function(bereich,liste){
      h+='<optgroup label="'+esc(bereich)+'">';
      $.each(liste,function(_,p){ h+='<option value="'+esc(p[0])+'">'+esc(p[1].name)+'</option>'; });
      h+='</optgroup>';
    });
    $('#imp-art').html(h);
  });
}

$(document).on('change','#imp-art',function(){
  IMP.art=$(this).val();
  var a=IMP.arten&&IMP.arten[IMP.art];
  if(!a){ $('#imp-art-info,#imp-quelle').hide(); return; }
  var sp=$.map(a.spalten,function(s){
    return '<li>'+esc(s.label)+(s.pflicht?' <strong>(Pflicht)</strong>':'')+'</li>';
  }).join('');
  $('#imp-art-info').html(
    '<div class="i-notice" style="font-size:12.5px">'+esc(a.hinweis)+'</div>'
    +'<div class="i-lbl" style="margin-top:12px">Diese Spalten werden gelesen</div>'
    +'<ul class="imp-spalten">'+sp+'</ul>'
    +'<button type="button" id="imp-muster" class="i-btn i-btn-g i-btn-sm">⬇ Musterdatei herunterladen</button>'
  ).show();
  $('#imp-quelle').show();
});

/* Die Musterdatei kommt als Text vom Server und wird hier zur Datei.
   Ein Download-Link mit Einmalkennung in der Adresse wäre eine zweite
   Art, denselben Inhalt auszuliefern. */
$(document).on('click','#imp-muster',function(){
  if(!IMP.art)return;
  ajax('lsv07i_import_muster',{art:IMP.art}).done(function(r){
    if(!r||!r.success){toast('Die Musterdatei konnte nicht erzeugt werden.','err');return;}
    /* BOM davor, damit Excel die Umlaute richtig liest. */
    var blob=new Blob(["﻿"+r.data.csv],{type:'text/csv;charset=utf-8'});
    var a=document.createElement('a');
    a.href=URL.createObjectURL(blob);
    a.download=r.data.dateiname||'muster.csv';
    document.body.appendChild(a);a.click();
    setTimeout(function(){URL.revokeObjectURL(a.href);a.remove();},100);
  });
});

$(document).on('click','#imp-lesen',function(){
  if(!IMP.art){toast('Bitte zuerst die Datenart wählen.','err');return;}
  var eingefuegt=($('#imp-paste').val()||'').trim();
  var datei=$('#imp-datei')[0]&&$('#imp-datei')[0].files[0];
  if(!datei&&!eingefuegt){feldFehler('Bitte eine Datei wählen oder eine Tabelle einfügen.','#imp-paste');return;}
  if(eingefuegt&&!datei){ impAnalysieren(eingefuegt,''); return; }
  IMP.dateiname=datei.name;
  impDateiLesen(datei,function(text,delim){
    if(text===null){toast('Die Datei konnte nicht gelesen werden.','err');return;}
    impAnalysieren(text,delim);
  });
});

/* Eine Datei zu Text machen.
   Eine Excel-Datei wird über SheetJS zu CSV; bei einer Textdatei wird
   die Kodierung selbst bestimmt — erst UTF-8, dann die alte
   Windows-Tabelle. Überliesse man das der Bibliothek, würde aus
   „Müller" ein „MÃ¼ller". */
function impDateiLesen(datei,cb){
  var leser=new FileReader();
  leser.onload=function(e){
    var bytes=new Uint8Array(e.target.result);
    var istZip=(bytes.length>1&&bytes[0]===0x50&&bytes[1]===0x4b);
    if(istZip){
      ladeXLSX(function(ok){
        if(!ok||typeof XLSX==='undefined'){cb(null);return;}
        try{
          var wb=XLSX.read(bytes,{type:'array'});
          var ws=wb.Sheets[wb.SheetNames[0]];
          cb(XLSX.utils.sheet_to_csv(ws,{FS:';'}),';');
        }catch(err){cb(null);}
      });
      return;
    }
    var text=null;
    if(window.TextDecoder){
      try{ text=new TextDecoder('utf-8',{fatal:true}).decode(bytes); }
      catch(err){ try{ text=new TextDecoder('windows-1252').decode(bytes); }catch(e2){ text=null; } }
    }
    if(text===null){cb(null);return;}
    if(text.charCodeAt(0)===0xFEFF)text=text.slice(1);
    cb(text,'');
  };
  leser.onerror=function(){cb(null);};
  leser.readAsArrayBuffer(datei);
}

function impAnalysieren(text,delim){
  IMP.csv=text;
  var $b=$('#imp-lesen').beschaeftigt('Liest…');
  ajax('lsv07i_import_analyse',{art:IMP.art,csv:text,delimiter:delim||''}).done(function(r){
    if(!r||!r.success){
      toast((r&&r.data&&r.data.message)||'Die Datei konnte nicht gelesen werden.','err');
      return;
    }
    IMP.delim=r.data.delimiter;
    IMP.spalten=r.data.spalten||[];
    IMP.zuordnung=r.data.zuordnung||[];
    impMapZeichnen(r.data.zeilen);
    impSchritt(2);
  }).always(function(){ $b.frei('Weiter zur Spaltenzuordnung'); });
}

function impMapZeichnen(zeilen){
  var a=IMP.arten[IMP.art];
  $('#imp-s2-info').text(zeilen+' Datenzeile'+(zeilen===1?'':'n')+' gefunden. '
    +'Spalten, die auf „— nicht einlesen —" stehen, werden nicht angefasst.');
  var h='<div class="imp-map">';
  $.each(IMP.spalten,function(i,sp){
    var opts='<option value="">— nicht einlesen —</option>';
    $.each(a.spalten,function(_,f){
      opts+='<option value="'+esc(f.feld)+'"'+(IMP.zuordnung[i]===f.feld?' selected':'')+'>'
           +esc(f.label)+(f.pflicht?' *':'')+'</option>';
    });
    h+='<div class="imp-map-z">'
      +'<div class="imp-map-q"><strong>'+esc(sp.name)+'</strong>'
      +(sp.beispiele.length?'<span class="i-muted"> · '+esc(sp.beispiele.join(', '))+'</span>':'')
      +'</div>'
      +'<select class="i-ctl imp-map-sel" data-i="'+i+'">'+opts+'</select>'
      +'</div>';
  });
  h+='</div>';
  $('#imp-map').html(h);
}

$(document).on('change','.imp-map-sel',function(){
  var i=parseInt($(this).data('i'),10);
  var wert=$(this).val();
  /* Ein Feld nur einmal: Zwei Spalten auf dasselbe Feld hiesse, dass
     eine die andere überschreibt, ohne dass es jemand sieht. */
  if(wert!==''){
    $('.imp-map-sel').each(function(){
      if(parseInt($(this).data('i'),10)!==i&&$(this).val()===wert)$(this).val('');
    });
  }
  IMP.zuordnung=[];
  $('.imp-map-sel').each(function(){ IMP.zuordnung[parseInt($(this).data('i'),10)]=$(this).val(); });
});

$(document).on('click','#imp-zurueck1',function(){impSchritt(1);});
$(document).on('click','#imp-zurueck2',function(){impSchritt(2);});
$(document).on('click','#imp-neu',function(){
  IMP.csv='';IMP.spalten=[];IMP.zuordnung=[];
  $('#imp-paste').val('');
  if($('#imp-datei')[0])$('#imp-datei')[0].value='';
  impSchritt(1);
});

function impZuordnungSammeln(){
  var zu=[];
  $('.imp-map-sel').each(function(){ zu[parseInt($(this).data('i'),10)]=$(this).val()||''; });
  return zu;
}

$(document).on('click','#imp-vorschau',function(){
  var $b=$(this).beschaeftigt('Rechnet…');
  ajax('lsv07i_import_vorschau',{art:IMP.art,csv:IMP.csv,delimiter:IMP.delim,
       zuordnung:JSON.stringify(impZuordnungSammeln())}).done(function(r){
    if(!r||!r.success){
      toast((r&&r.data&&r.data.message)||'Die Vorschau ging nicht.','err');
      return;
    }
    $('#imp-vorschau-box').html(impBerichtHtml(r.data,true));
    impSchritt(3);
  }).always(function(){ $b.frei('Vorschau anzeigen'); });
});

$(document).on('click','#imp-schreiben',function(){
  var $b=$(this).beschaeftigt('Liest ein…');
  ajax('lsv07i_import_schreiben',{art:IMP.art,csv:IMP.csv,delimiter:IMP.delim,
       zuordnung:JSON.stringify(impZuordnungSammeln())}).done(function(r){
    if(!r||!r.success){
      toast((r&&r.data&&r.data.message)||'Das Einlesen ging nicht.','err');
      return;
    }
    $('#imp-ergebnis-box').html(impBerichtHtml(r.data,false));
    impSchritt(4);
    schrittWeiter('Eingelesen');
    /* Die Admin-Listen stimmen nicht mehr. */
    S.adminDone=false;S_tri.done=false;S_fit.done=false;
    loadAdmin();
  }).always(function(){ $b.frei('Jetzt einlesen'); });
});

function impBerichtHtml(d,istVorschau){
  var z=d.zaehler||{};
  var h='<div class="imp-zahlen">'
    +'<span class="imp-z imp-z-neu">'+(z.neu||0)+' neu</span>'
    +'<span class="imp-z imp-z-aend">'+(z.aenderung||0)+' geändert</span>'
    +'<span class="imp-z imp-z-gleich">'+(z.unveraendert||0)+' unverändert</span>'
    +'<span class="imp-z imp-z-fehler">'+(z.fehler||0)+' Fehler</span>'
    +'</div>';
  h+='<div class="i-notice'+(istVorschau?'':' i-notice-g')+'" style="font-size:12.5px;margin:10px 0">'
    +(istVorschau
      ? '<strong>Nichts ist gespeichert.</strong> So würde es aussehen. Erst „Jetzt einlesen" schreibt.'
      : '<strong>Eingelesen.</strong> Der Vorgang steht im Protokoll.')
    +'</div>';
  var zeilen=d.zeilen||[];
  if(!zeilen.length)return h+'<div class="i-muted">Keine Zeilen.</div>';
  h+='<div class="i-tbl-wrap"><table class="i-tbl imp-tbl"><thead><tr>'
    +'<th>Zeile</th><th>Was</th><th>Datensatz</th><th>Änderung</th></tr></thead><tbody>';
  $.each(zeilen,function(_,r){
    var txt={neu:'neu',aenderung:'geändert',unveraendert:'unverändert',fehler:'Fehler'}[r.status]||r.status;
    var was='';
    if(r.status==='fehler'){ was=esc(r.fehler); }
    else {
      var teile=[];
      $.each(r.aenderungen||{},function(k,v){ teile.push(esc(k)+': '+esc(v)); });
      $.each(r.hinweise||[],function(_,t){ teile.push('<em>'+esc(t)+'</em>'); });
      was=teile.join('<br>');
    }
    h+='<tr class="imp-r-'+esc(r.status)+'"><td>'+r.zeile+'</td>'
      +'<td><span class="imp-s imp-s-'+esc(r.status)+'">'+txt+'</span></td>'
      +'<td>'+esc(r.name||'')+'</td><td>'+was+'</td></tr>';
  });
  h+='</tbody></table></div>';
  if(d.gekuerzt)h+='<div class="i-muted" style="font-size:12px;margin-top:6px">'
    +'Nur die ersten 300 Zeilen stehen hier. Die Zahlen oben gelten für alle.</div>';
  return h;
}

/* SheetJS erst laden, wenn wirklich eine Excel-Datei im Spiel ist —
   nicht bei jedem Seitenaufruf. Die Bibliothek liegt lokal im Plugin
   (assets/js/vendor), es geht also keine Anfrage an einen fremden
   Server raus. cb(true) bei Erfolg, cb(false) sonst. */
var _xlsxLaden=null;
function ladeXLSX(cb){
  if(typeof XLSX!=='undefined'){cb(true);return;}
  if(_xlsxLaden){_xlsxLaden.push(cb);return;}
  _xlsxLaden=[cb];
  var fertig=function(ok){
    var q=_xlsxLaden;_xlsxLaden=null;
    q.forEach(function(f){f(ok);});
  };
  var sc=document.createElement('script');
  sc.src=LSV07I.xlsx_url;
  sc.onload=function(){fertig(typeof XLSX!=='undefined');};
  sc.onerror=function(){fertig(false);};
  document.head.appendChild(sc);
}

/* pdf.js nach demselben Muster: liegt lokal im Plugin und wird erst geladen,
   wenn tatsächlich eine PDF angezeigt werden soll. Wir zeichnen die Seiten
   selbst auf Canvas, statt sie per <embed>/<iframe> dem Browser zu
   überlassen — dessen Betrachter bringt eine eigene Werkzeugleiste mit, und
   die soll im Vollbild am Becken nicht zu sehen sein. */
var _pdfjsLaden=null;
function ladePDFJS(cb){
  if(window.pdfjsLib){cb(true);return;}
  if(!LSV07I.pdfjs_url){cb(false);return;}
  if(_pdfjsLaden){_pdfjsLaden.push(cb);return;}
  _pdfjsLaden=[cb];
  var fertig=function(ok){
    var q=_pdfjsLaden;_pdfjsLaden=null;
    q.forEach(function(f){f(ok);});
  };
  var sc=document.createElement('script');
  sc.src=LSV07I.pdfjs_url;
  sc.onload=function(){
    if(!window.pdfjsLib){fertig(false);return;}
    // Der Worker liegt ebenfalls lokal.
    window.pdfjsLib.GlobalWorkerOptions.workerSrc=LSV07I.pdfjs_worker_url;
    fertig(true);
  };
  sc.onerror=function(){fertig(false);};
  document.head.appendChild(sc);
}

/* Adresse einer Trainingsplan-PDF. dl=true liefert sie als Download aus,
   sonst inline (so lädt pdf.js sie zum Zeichnen). */
function tpDateiUrl(id,dl){
  return LSV07I.ajax_url+'?action=lsv07i_tp_datei_download&id='+encodeURIComponent(id)
    +'&nonce='+encodeURIComponent(LSV07I.nonce)+(dl?'&dl=1':'');
}

/* Dateigrösse für die Anzeige. */
function tpGroesse(bytes){
  bytes=parseInt(bytes,10)||0;
  if(bytes>=1048576)return (bytes/1048576).toFixed(1).replace('.',',')+' MB';
  if(bytes>=1024)return Math.round(bytes/1024)+' KB';
  return bytes+' B';
}

/* Rohbytes in Text wandeln. Excel speichert CSV unter Windows meist als
   Windows-1252 — als UTF-8 gelesen werden daraus zerstörte Umlaute. Wir
   probieren daher UTF-8 streng und fallen sonst auf Windows-1252 zurück. */
function decodeCsvBytes(buffer){
  var bytes=new Uint8Array(buffer);
  if(typeof TextDecoder==='undefined')return String.fromCharCode.apply(null,bytes);
  try{
    return new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  }catch(e){
    try{return new TextDecoder('windows-1252').decode(bytes);}
    catch(e2){return new TextDecoder('utf-8').decode(bytes);}
  }
}

// Datei als CSV-Text lesen (CSV direkt, Excel via SheetJS)
function readFileAsCsv(file,cb){
  var name=(file.name||'').toLowerCase();
  var reader=new FileReader();
  if(/\.(xlsx|xlsm|xlsb|xls|ods)$/.test(name)){
    reader.onload=function(e){
      var buf=e.target.result;
      ladeXLSX(function(ok){
        if(!ok){toast('Excel-Bibliothek konnte nicht geladen werden. Bitte die Datei als CSV speichern.','err');return;}
        try{
          var wb=XLSX.read(new Uint8Array(buf),{type:'array'});
          cb(XLSX.utils.sheet_to_csv(wb.Sheets[wb.SheetNames[0]],{FS:';'}));
        }catch(err){
          toast('Excel-Datei konnte nicht gelesen werden. Bitte als CSV speichern.','err');
        }
      });
    };
    reader.readAsArrayBuffer(file);
  }else{
    reader.onload=function(e){cb(decodeCsvBytes(e.target.result));};
    reader.readAsArrayBuffer(file);
  }
}

/* ══ TRIATHLON ═══════════════════════════════════════════════════ */
var S_tri={gruppen:[],slots:[],done:false};

function loadTriathlon(){
  if(S_tri.done)return;
  ajax('lsv07i_tri_get_data').done(function(r){
    if(!r||!r.success){
      // Bei Fehler 'done' NICHT setzen — so kann der Nutzer es erneut versuchen
      // (z. B. nach DB-Migration oder Berechtigungs-Fix).
      var msg=(r&&r.data&&r.data.message)||'Triathlon-Daten konnten nicht geladen werden.';
      $('#tri-mann-liste').html('<div class="i-empty" style="padding:20px;color:#b91c1c">⚠ '+esc(msg)+'<br><button class="i-btn i-btn-sm i-btn-g" style="margin-top:10px" onclick="loadTriathlon()">Erneut versuchen</button></div>');
      return;
    }
    S_tri.done=true;
    S_tri.gruppen=r.data.gruppen||[];
    S_tri.slots=r.data.slots||[];
    // Gruppen-Dropdowns befüllen
    fillSel($('#tri-mann-filter'),S_tri.gruppen,'id','name','Alle Gruppen');
    fillSel($('#tri-sess-gruppe'),S_tri.gruppen,'id','name','Alle Gruppen');
    // Admin: Gruppen-Filter in Admin-Bereich
    fillSel($('#tri-adm-gruppe-filter'),S_tri.gruppen,'id','name','Alle Gruppen');
    // Anwesenheits-Slot-Dropdown befüllen
    fillTriAnwSlots();
    renderTriMannschaften('');
    // Admin-Listen
    if(LSV07I.access&&LSV07I.access.is_admin_raw){
      renderTriGruppen();
      renderTriTrainer();
      renderTriSlots();
    }
  });
}

function fillTriAnwSlots(){
  var $s=$('#tri-anw-slot');$s.find('option:not(:first-child)').remove();
  $.each(S_tri.slots,function(i,s){
    $s.append('<option value="'+s.id+'">'+WD[s.wochentag]+' '+String(s.zeit_von||'').slice(0,5)+'-'+String(s.zeit_bis||'').slice(0,5)+' – '+esc(s.gruppe_name)+'</option>');
  });
}

// ── Mannschaftsübersicht ──────────────────────────────────────────
$('#tri-mann-filter').on('change',function(){
  renderTriMannschaften($(this).val());
});

function renderTriMannschaften(filterGruppeId){
  skel($('#tri-mann-liste'),'rows',3);
  ajax('lsv07i_tri_get_sportler',{gruppe_id:filterGruppeId}).done(function(r){
    if(!r.success){$('#tri-mann-liste').html('<span class="i-muted">Fehler.</span>');return;}
    var sportler=r.data;
    if(!sportler.length){$('#tri-mann-liste').html('<span class="i-muted">Keine Sportler gefunden.</span>');return;}
    // Gruppieren nach Gruppe
    var gruppen={};
    $.each(sportler,function(i,s){
      var gruppenNamen=s.gruppen_namen&&s.gruppen_namen.length?s.gruppen_namen:['Ohne Gruppe'];
      $.each(gruppenNamen,function(j,gn){
        if(!gruppen[gn])gruppen[gn]=[];
        if(filterGruppeId||j===0)gruppen[gn].push(s); // nur erste Gruppe wenn kein Filter
      });
    });
    var h='';
    $.each(gruppen,function(gname,members){
      h+='<div style="margin-bottom:16px">'
        +'<div style="font-size:11px;font-weight:700;color:#6b6e85;text-transform:uppercase;letter-spacing:.4px;margin-bottom:8px">'+esc(gname)+'</div>'
        +'<div class="i-twrap"><table class="i-tbl"><thead><tr><th>Name</th><th>Geburtsdatum</th><th>E-Mail</th></tr></thead><tbody>';
      $.each(members,function(i,s){
        h+='<tr>'
          +'<td data-label="Name"><strong>'+esc(s.last_name+', '+s.first_name)+'</strong></td>'
          +'<td data-label="Geburt">'+(s.birth_date&&s.birth_date!=='0000-00-00'?de(s.birth_date):'–')+'</td>'
          +'<td data-label="E-Mail">'+(s.email?'<a href="mailto:'+esc(s.email)+'" style="color:#5b94ff">'+esc(s.email)+'</a>':'–')+'</td>'
          +'</tr>';
      });
      h+='</tbody></table></div></div>';
    });
    $('#tri-mann-liste').html(h);
  });
}

// ── Anwesenheit Triathlon ─────────────────────────────────────────
var triCurAnwId=null;

$('#tri-anw-laden').on('click',function(){
  var slot=$('#tri-anw-slot').val(),datum=$('#tri-anw-datum').val();
  if(!slot||!datum){feldFehler('Bitte Trainingszeit und Datum wählen.','#tri-anw-slot','#tri-anw-datum');return;}
  var $b=$(this).beschaeftigt('Laden…');
  $('#tri-anw-form-card').css('display','none');$('#tri-anw-trainer-card').hide();
  ajax('lsv07i_tri_anw_get_or_create',{slot_id:slot,datum:datum}).done(function(r){
    if(!r.success){toast(r.data&&r.data.message?r.data.message:'Fehler.','err');return;}
    triCurAnwId=r.data.session.id;
    renderTriAnwForm(r.data);
    spTrainerRendern('tri',r.data.trainer||[],r.data.session);
    $('#tri-anw-form-card').css('display','block');
    document.getElementById('tri-anw-form-card').scrollIntoView({behavior:'smooth'});
  }).fail(function(xhr){toast(errMsg(xhr),'err');}).always(function(){$b.frei('Laden');});
});

function renderTriAnwForm(data){
  var session=data.session,sportler=data.sportler,eintraege=data.eintraege;
  var sm={};
  $.each(eintraege,function(i,e){sm[e.sportler_id]=e.status;});

  $('#tri-anw-titel').text((session.gruppe_name||'')+' – '+de(session.training_datum));

  if(session.ausgefallen==1){
    var grund=session.ausfall_grund
      ?'<div style="font-size:12px;color:#b45309;margin-top:4px">Grund: '+esc(session.ausfall_grund)+'</div>':'';
    $('#tri-anw-eintraege').html(
      '<div class="i-notice i-notice-y" style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px">'
      +'<div><strong>Training ausgefallen.</strong>'+grund+'</div>'
      +'<button id="tri-anw-ausfall-rueck" class="i-btn i-btn-g i-btn-sm" data-slot="'+(parseInt(session.slot_id,10)||0)+'" data-datum="'+esc(session.training_datum)+'">Rückgängig</button>'
      +'</div>'
    );
    $('#tri-anw-save').hide();
    return;
  }

  if(!sportler.length){
    $('#tri-anw-eintraege').html('<span class="i-muted">Keine Sportler in dieser Gruppe.</span>');
    $('#tri-anw-save').hide();
    return;
  }

  var h='<div class="anw-grid">';
  $.each(sportler,function(i,s){
    h+=anwTile('tri_sportler',s.id,s.last_name+', '+s.first_name,sm[s.id]||'abwesend');
  });
  h+='</div>';
  $('#tri-anw-eintraege').html(h);
  $('#tri-anw-save').show();
}

$('#tri-anw-save').on('click',function(){
  if(!triCurAnwId)return;
  var $b=$(this).beschaeftigt('Speichern…');
  var reqs=[];
  $('#tri-anw-eintraege .anw-tile').each(function(){
    var $aktiv=$(this).find('.i-ab-v2.aktiv');
    if(!$aktiv.length)return;
    reqs.push(ajax('lsv07i_tri_anw_save_eintrag',{anwesenheit_id:triCurAnwId,sportler_id:$aktiv.data('id'),status:$aktiv.data('st')}));
  });
  if(!reqs.length){toast('Keine Einträge.','err');$b.frei('Alle speichern');return;}
  $.when.apply($,reqs).done(function(){
    toast('Anwesenheit gespeichert.');
    // Trainer-Abrechnung automatisch befüllen (falls Nutzer Tri-Trainer ist)
  }).fail(function(xhr){toast(errMsg(xhr),'err');}).always(function(){$b.frei('Alle speichern');});
});;

$('#tri-anw-ausfall').on('click',function(){
  var slot=$('#tri-anw-slot').val(),datum=$('#tri-anw-datum').val();
  if(!slot||!datum){feldFehler('Bitte Trainingszeit und Datum wählen.','#tri-anw-slot','#tri-anw-datum');return;}
  var g=prompt('Grund (optional):')||'';
  ajax('lsv07i_tri_anw_mark_ausfall',{slot_id:slot,datum:datum,ausgefallen:1,grund:g}).done(function(r){
    if(r.success){toast('Ausgefallen markiert.');$('#tri-anw-laden').trigger('click');}
    else toast(r.data&&r.data.message?r.data.message:'Fehler.','err');
  });
});

$(document).on('click','#tri-anw-ausfall-rueck',function(){
  // Früher stand am Knopf nur data-gruppe; slot war leer → nie aufgehoben.
  var slot=$(this).data('slot'),datum=$(this).data('datum');
  if(!slot){toast('Trainingszeit unbekannt. Bitte die Seite neu laden.','err');return;}
  if(!confirm('Ausfall-Markierung aufheben?'))return;
  ajax('lsv07i_tri_anw_mark_ausfall',{slot_id:slot,datum:datum,ausgefallen:0}).done(function(r){
    if(r.success){toast('Aufgehoben.');$('#tri-anw-laden').trigger('click');}
    else toast(r.data&&r.data.message?r.data.message:'Fehler.','err');
  });
});

// Vergangene Sessions
$('#tri-sess-suchen').on('click',function(){
  skel($('#tri-sess-liste'),'rows',4);
  ajax('lsv07i_tri_anw_get_sessions',{gruppe_id:$('#tri-sess-gruppe').val(),monat:$('#tri-sess-monat').val()}).done(function(r){
    if(!r.success||!r.data.length){$('#tri-sess-liste').html('<span class="i-muted">Keine Sessions.</span>');return;}
    var h='';
    $.each(r.data,function(i,s){
      var af=s.ausgefallen==1?' '+bdg('r','Ausgefallen'):'';
      h+='<div class="i-si tri-sess-row" data-slot="'+(parseInt(s.slot_id,10)||0)+'" data-datum="'+esc(s.training_datum)+'" style="cursor:pointer">'
        +'<div style="font-weight:600;font-size:13px">'+de(s.training_datum)+' – '+esc(s.gruppe_name)+af+'</div>'
        +'</div>';
    });
    $('#tri-sess-liste').html(h);
  });
});

$(document).on('click','.tri-sess-row',function(){
  /* Die Session hängt an einer Trainingszeit (slot_id) — nicht an der
     Gruppe. Früher wurde hier die Gruppen-ID als Trainingszeit
     eingesetzt und so eine falsche oder gar keine Session geladen. */
  var slot=String($(this).data('slot')||''),datum=$(this).data('datum');
  $('[data-panel="i-p-tri-anw"]').trigger('click');
  if(!slot||slot==='0'||!$('#tri-anw-slot option').filter(function(){return this.value===slot;}).length){
    toast('Diese Trainingszeit gibt es nicht mehr oder sie ist dir nicht zugeordnet.','err');return;
  }
  $('#tri-anw-slot').val(slot);$('#tri-anw-datum').val(datum);
  $('#tri-anw-laden').trigger('click');
});

// ── Admin: Tri-Gruppen ────────────────────────────────────────────
function renderTriGruppen(){
  if(!S_tri.gruppen.length){$('#tri-gruppen-liste').html('<span class="i-muted">Keine Gruppen.</span>');return;}
  var h='<div class="i-twrap"><table class="i-tbl"><thead><tr><th>Name</th><th style="text-align:center">Sportler</th><th>Reihenfolge</th><th></th></tr></thead><tbody>';
  $.each(S_tri.gruppen,function(i,g){
    h+='<tr>'
      +'<td data-label="Name"><strong>'+esc(g.name)+'</strong></td>'
      +'<td data-label="Sportler" style="text-align:center">'+bdg('b',g.sportler_anzahl||0)+'</td>'
      +'<td data-label="Reihenfolge">'+g.sort_order+'</td>'
      +'<td data-label=""><button class="i-btn i-btn-g i-btn-sm tri-g-ed" data-id="'+g.id+'">Bearb.</button> <button class="i-btn i-btn-r i-btn-sm tri-g-dl" data-id="'+g.id+'">Löschen</button></td>'
      +'</tr>';
  });
  h+='</tbody></table></div>';
  $('#tri-gruppen-liste').html(h);
}

$('#tri-gruppe-neu').on('click',function(){
  $('#tri-g-id').val('');$('#tri-g-name').val('');$('#tri-g-order').val('0');
  $('#m-tri-gruppe-ttl').text('Neue Gruppe');openModal('m-tri-gruppe');
});
$(document).on('click','.tri-g-ed',function(){
  var id=$(this).data('id'),g=S_tri.gruppen.find(function(x){return x.id==id;});
  if(!g)return;
  $('#tri-g-id').val(g.id);$('#tri-g-name').val(g.name);$('#tri-g-order').val(g.sort_order);
  $('#m-tri-gruppe-ttl').text('Gruppe bearbeiten');openModal('m-tri-gruppe');
});
$('#tri-g-save').on('click',function(){
  var $b=$(this).beschaeftigt('…');
  ajax('lsv07i_tri_save_gruppe',{id:$('#tri-g-id').val(),name:$('#tri-g-name').val(),sort_order:$('#tri-g-order').val()}).done(function(r){
    if(r.success){toast('Gruppe gespeichert.');closeModal('m-tri-gruppe',true);S_tri.done=false;S.adminDone=false;loadTriathlon();loadAdmin();}
    else toast(r.data&&r.data.message?r.data.message:'Fehler.','err');
  }).always(function(){$b.frei('Speichern');});
});
$(document).on('click','.tri-g-dl',function(){
  if(!confirm('Gruppe löschen? Sportlerzuordnungen werden entfernt.'))return;
  ajax('lsv07i_tri_delete_gruppe',{id:$(this).data('id')}).done(function(r){
    if(r.success){toast('Gruppe gelöscht.');S_tri.done=false;S.adminDone=false;loadTriathlon();loadAdmin();}
    else toast(r.data&&r.data.message?r.data.message:'Fehler.','err');
  });
});

// ── Admin: Tri-Sportler ───────────────────────────────────────────
function triGruppenCbs(containerId,selectedIds){
  selectedIds=selectedIds||[];
  var h='';
  if(!S_tri.gruppen.length){h='<span class="i-muted" style="font-size:12px">Keine Gruppen.</span>';}
  else{$.each(S_tri.gruppen,function(i,g){
    var checked=selectedIds.map(String).indexOf(String(g.id))>=0;
    h+='<label style="display:flex;align-items:center;gap:8px;padding:4px 2px;cursor:pointer;font-size:13px">'
      +'<input type="checkbox" class="tri-g-cb" value="'+g.id+'"'+(checked?' checked':'')
      +' style="width:14px;height:14px;accent-color:#5b94ff"> '+esc(g.name)+'</label>';
  });}
  $('#'+containerId).html(h);
}

function loadTriAdmSportler(){
  var gid=$('#tri-adm-gruppe-filter').val();
  ajax('lsv07i_tri_get_sportler',{gruppe_id:gid}).done(function(r){
    if(!r.success){$('#tri-adm-sportler-liste').html('<span class="i-muted">Fehler.</span>');return;}
    var sportler=r.data;
    if(!sportler.length){$('#tri-adm-sportler-liste').html('<span class="i-muted">Keine Sportler.</span>');return;}
    var h='<div class="i-twrap"><table class="i-tbl"><thead><tr><th>Name</th><th>Geburt</th><th>Gruppen</th><th>E-Mail</th><th></th></tr></thead><tbody>';
    $.each(sportler,function(i,s){
      var gruppen=s.gruppen_namen&&s.gruppen_namen.length?s.gruppen_namen.map(function(g){return'<span class="i-bdg i-bdg-b">'+esc(g)+'</span>';}).join(' '):'–';
      h+='<tr>'
        +'<td data-label="Name"><strong>'+esc(s.last_name+', '+s.first_name)+'</strong></td>'
        +'<td data-label="Geburt">'+(s.birth_date&&s.birth_date!=='0000-00-00'?de(s.birth_date):'–')+'</td>'
        +'<td data-label="Gruppen">'+gruppen+'</td>'
        +'<td data-label="E-Mail">'+(s.email?'<a href="mailto:'+esc(s.email)+'" style="color:#5b94ff">'+esc(s.email)+'</a>':'–')+'</td>'
        +'<td data-label=""><button class="i-btn i-btn-g i-btn-sm tri-s-ed" data-id="'+s.id+'">Bearb.</button> <button class="i-btn i-btn-r i-btn-sm tri-s-dl" data-id="'+s.id+'">Löschen</button></td>'
        +'</tr>';
    });
    h+='</tbody></table></div>';
    $('#tri-adm-sportler-liste').html(h);
  });
}

$('#tri-adm-gruppe-filter,#tri-adm-sportler-laden').on('change click',function(){loadTriAdmSportler();});
$('#tri-sportler-neu').on('click',function(){
  $('#tri-s-id').val('');$('#tri-s-first,#tri-s-last,#tri-s-birth,#tri-s-email,#tri-s-notes').val('');
  triGruppenCbs('tri-s-gruppen-cb',[]);
  $('#m-tri-sportler-ttl').text('Neuer Sportler');openModal('m-tri-sportler');
});
$(document).on('click','.tri-s-ed',function(){
  var id=$(this).data('id');
  ajax('lsv07i_tri_get_sportler',{gruppe_id:''}).done(function(r){
    if(!r.success)return;
    var s=r.data.find(function(x){return x.id==id;});
    if(!s)return;
    $('#tri-s-id').val(s.id);$('#tri-s-first').val(s.first_name);$('#tri-s-last').val(s.last_name);
    $('#tri-s-birth').val(s.birth_date&&s.birth_date!=='0000-00-00'?s.birth_date:'');
    $('#tri-s-email').val(s.email);$('#tri-s-notes').val(s.notes||'');
    triGruppenCbs('tri-s-gruppen-cb',s.gruppe_ids||[]);
    $('#m-tri-sportler-ttl').text('Sportler bearbeiten');openModal('m-tri-sportler');
  });
});
$('#tri-s-save').on('click',function(){
  var gids=[];$('#tri-s-gruppen-cb .tri-g-cb:checked').each(function(){gids.push($(this).val());});
  var $b=$(this).beschaeftigt('…');
  ajax('lsv07i_tri_save_sportler',{id:$('#tri-s-id').val(),first_name:$('#tri-s-first').val(),last_name:$('#tri-s-last').val(),birth_date:$('#tri-s-birth').val(),email:$('#tri-s-email').val(),notes:$('#tri-s-notes').val(),'gruppe_ids[]':gids}).done(function(r){
    if(r.success){toast('Sportler gespeichert.');closeModal('m-tri-sportler',true);loadTriAdmSportler();if(S_tri.done){S_tri.done=false;loadTriathlon();}}
    else toast(r.data&&r.data.message?r.data.message:'Fehler.','err');
  }).always(function(){$b.frei('Speichern');});
});
$(document).on('click','.tri-s-dl',function(){
  if(!confirm('Sportler wirklich löschen?'))return;
  ajax('lsv07i_tri_delete_sportler',{id:$(this).data('id')}).done(function(r){
    if(r.success){toast('Gelöscht.');loadTriAdmSportler();if(S_tri.done){S_tri.done=false;loadTriathlon();}}
    else toast(r.data&&r.data.message?r.data.message:'Fehler.','err');
  });
});

// ── Admin: Tri-Trainer ────────────────────────────────────────────
function renderTriTrainer(){
  ajax('lsv07i_tri_get_trainer').done(function(r){
    if(!r.success||!r.data.length){$('#tri-trainer-liste').html('<span class="i-muted">Keine Trainer.</span>');return;}
    var h='<div class="i-twrap"><table class="i-tbl"><thead><tr><th>Name</th><th>E-Mail</th><th>Gruppen</th><th></th></tr></thead><tbody>';
    $.each(r.data,function(i,t){
      var gids=t.gruppe_ids?t.gruppe_ids.split(','):[];
      var gNamen=gids.map(function(gid){var g=S_tri.gruppen.find(function(x){return x.id==gid||String(x.id)===gid;});return g?esc(g.name):'?';}).join(', ')||'–';
      h+='<tr>'
        +'<td data-label="Name"><strong>'+esc(t.name)+'</strong></td>'
        +'<td data-label="E-Mail">'+(t.email?'<a href="mailto:'+esc(t.email)+'" style="color:#5b94ff">'+esc(t.email)+'</a>':'–')+'</td>'
        +'<td data-label="Gruppen">'+gNamen+'</td>'
        +'<td data-label=""><button class="i-btn i-btn-g i-btn-sm tri-t-ed" data-id="'+t.id+'" data-obj="'+encodeURIComponent(JSON.stringify(t))+'">Bearb.</button> <button class="i-btn i-btn-r i-btn-sm tri-t-dl" data-id="'+t.id+'">Löschen</button></td>'
        +'</tr>';
    });
    h+='</tbody></table></div>';
    $('#tri-trainer-liste').html(h);
  });
}

$('#tri-trainer-neu').on('click',function(){
  $('#tri-t-id').val('');$('#tri-t-name,#tri-t-email').val('');$('#tri-t-user').val('');
  triGruppenCbs('tri-t-gruppen-cb',[]);
  $('#m-tri-trainer-ttl').text('Neuer Trainer');openModal('m-tri-trainer');
  loadTriTrainerUsers();
});
$(document).on('click','.tri-t-ed',function(){
  var t=JSON.parse(decodeURIComponent($(this).data('obj')));
  $('#tri-t-id').val(t.id);$('#tri-t-name').val(t.name);$('#tri-t-email').val(t.email);
  $('#tri-t-user').val(t.wp_user_id||'');
  var gids=t.gruppe_ids?t.gruppe_ids.split(','):[];
  triGruppenCbs('tri-t-gruppen-cb',gids);
  $('#m-tri-trainer-ttl').text('Trainer bearbeiten');openModal('m-tri-trainer');
  loadTriTrainerUsers();
});
function loadTriTrainerUsers(){
  if($('#tri-t-user option').length>1)return;
  ajax('lsv07i_admin_get_wp_users').done(function(r){
    if(!r.success)return;
    var $s=$('#tri-t-user');$s.find('option:not(:first-child)').remove();
    $.each(r.data,function(i,u){$s.append('<option value="'+u.id+'">'+esc(u.name+' ('+u.email+')')+'</option>');});
  });
}
$('#tri-t-save').on('click',function(){
  var gids=[];$('#tri-t-gruppen-cb .tri-g-cb:checked').each(function(){gids.push($(this).val());});
  var $b=$(this).beschaeftigt('…');
  ajax('lsv07i_tri_save_trainer',{id:$('#tri-t-id').val(),name:$('#tri-t-name').val(),email:$('#tri-t-email').val(),wp_user_id:$('#tri-t-user').val(),'gruppe_ids[]':gids}).done(function(r){
    if(r.success){toast('Trainer gespeichert.');closeModal('m-tri-trainer',true);renderTriTrainer();}
    else toast(r.data&&r.data.message?r.data.message:'Fehler.','err');
  }).always(function(){$b.frei('Speichern');});
});
$(document).on('click','.tri-t-dl',function(){
  if(!confirm('Trainer löschen?'))return;
  ajax('lsv07i_tri_delete_trainer',{id:$(this).data('id')}).done(function(r){
    if(r.success){toast('Gelöscht.');renderTriTrainer();}
    else toast(r.data&&r.data.message?r.data.message:'Fehler.','err');
  });
});

// ── Admin: Tri-Trainingszeiten ────────────────────────────────────
function renderTriSlots(){
  var h='';
  if(!S_tri.slots||!S_tri.slots.length){$('#tri-sl-liste').html('<span class="i-muted">Keine Trainingszeiten.</span>');return;}
  h='<div class="i-twrap"><table class="i-tbl"><thead><tr><th>Gruppe</th><th>Wochentag</th><th>Von</th><th>Bis</th><th></th></tr></thead><tbody>';
  $.each(S_tri.slots,function(i,s){
    h+='<tr>'
      +'<td data-label="Gruppe"><strong>'+esc(s.gruppe_name)+'</strong></td>'
      +'<td data-label="Tag">'+WD[s.wochentag]+'</td>'
      +'<td data-label="Von">'+String(s.zeit_von||'').slice(0,5)+'</td>'
      +'<td data-label="Bis">'+String(s.zeit_bis||'').slice(0,5)+'</td>'
      +'<td data-label=""><button class="i-btn i-btn-g i-btn-sm tri-sl-ed" data-id="'+s.id+'">Bearb.</button> <button class="i-btn i-btn-r i-btn-sm tri-sl-dl" data-id="'+s.id+'">Löschen</button></td>'
      +'</tr>';
  });
  h+='</tbody></table></div>';
  $('#tri-sl-liste').html(h);
}

$('#tri-slot-neu').on('click',function(){
  $('#tri-sl-id').val('');$('#tri-sl-von,#tri-sl-bis').val('');$('#tri-sl-wt').val('1');
  fillSel($('#tri-sl-gruppe'),S_tri.gruppen,'id','name','Gruppe wählen\u2026');
  $('#m-tri-slot-ttl').text('Neue Trainingszeit');openModal('m-tri-slot');
});

$(document).on('click','.tri-sl-ed',function(){
  var id=$(this).data('id'),s=S_tri.slots.find(function(x){return x.id==id;});
  if(!s)return;
  $('#tri-sl-id').val(s.id);$('#tri-sl-wt').val(s.wochentag);
  $('#tri-sl-von').val(String(s.zeit_von||'').slice(0,5));
  $('#tri-sl-bis').val(String(s.zeit_bis||'').slice(0,5));
  fillSel($('#tri-sl-gruppe'),S_tri.gruppen,'id','name','Gruppe wählen\u2026');
  $('#tri-sl-gruppe').val(s.gruppe_id);
  $('#m-tri-slot-ttl').text('Trainingszeit bearbeiten');openModal('m-tri-slot');
});

$('#tri-sl-save').on('click',function(){
  var gruppe=$('#tri-sl-gruppe').val();
  if(!gruppe){feldFehler('Bitte Gruppe wählen.','#tri-sl-gruppe');return;}
  var $b=$(this).beschaeftigt('\u2026');
  ajax('lsv07i_tri_save_slot',{id:$('#tri-sl-id').val(),gruppe_id:gruppe,wochentag:$('#tri-sl-wt').val(),zeit_von:$('#tri-sl-von').val(),zeit_bis:$('#tri-sl-bis').val()}).done(function(r){
    if(r.success){
      S_tri.slots=r.data.slots||[];
      toast('Trainingszeit gespeichert.');closeModal('m-tri-slot',true);
      renderTriSlots();fillTriAnwSlots();
    }else toast(r.data&&r.data.message?r.data.message:'Fehler.','err');
  }).always(function(){$b.frei('Speichern');});
});

$(document).on('click','.tri-sl-dl',function(){
  if(!confirm('Trainingszeit löschen?'))return;
  ajax('lsv07i_tri_delete_slot',{id:$(this).data('id')}).done(function(r){
    if(r.success){
      S_tri.slots=r.data.slots||[];
      toast('Gel\u00f6scht.');renderTriSlots();fillTriAnwSlots();
    }else toast(r.data&&r.data.message?r.data.message:'Fehler.','err');
  });
});



/* ══ FITNESS ═══════════════════════════════════════════════════ */
var S_fit={gruppen:[],slots:[],done:false};

function loadFitness(){
  if(S_fit.done)return;
  S_fit.done=true;
  ajax('lsv07i_fit_get_data').done(function(r){
    if(!r.success)return;
    S_fit.gruppen=r.data.gruppen||[];
    S_fit.slots=r.data.slots||[];
    // Gruppen-Dropdowns befüllen
    fillSel($('#fit-mann-filter'),S_fit.gruppen,'id','name','Alle Gruppen');
    fillSel($('#fit-sess-gruppe'),S_fit.gruppen,'id','name','Alle Gruppen');
    // Admin: Gruppen-Filter in Admin-Bereich
    fillSel($('#fit-adm-gruppe-filter'),S_fit.gruppen,'id','name','Alle Gruppen');
    // Anwesenheits-Slot-Dropdown befüllen
    fillFitAnwSlots();
    renderFitMannschaften('');
    // Admin-Listen
    if(LSV07I.access&&LSV07I.access.is_admin_raw){
      renderFitGruppen();
      renderFitTrainer();
      renderFitSlots();
    }
  });
}

function fillFitAnwSlots(){
  var $s=$('#fit-anw-slot');$s.find('option:not(:first-child)').remove();
  $.each(S_fit.slots,function(i,s){
    $s.append('<option value="'+s.id+'">'+WD[s.wochentag]+' '+String(s.zeit_von||'').slice(0,5)+'-'+String(s.zeit_bis||'').slice(0,5)+' – '+esc(s.gruppe_name)+'</option>');
  });
}

// ── Mannschaftsübersicht ──────────────────────────────────────────
$('#fit-mann-filter').on('change',function(){
  renderFitMannschaften($(this).val());
});

function renderFitMannschaften(filterGruppeId){
  skel($('#fit-mann-liste'),'rows',3);
  ajax('lsv07i_fit_get_sportler',{gruppe_id:filterGruppeId}).done(function(r){
    if(!r.success){$('#fit-mann-liste').html('<span class="i-muted">Fehler.</span>');return;}
    var sportler=r.data;
    if(!sportler.length){$('#fit-mann-liste').html('<span class="i-muted">Keine Sportler gefunden.</span>');return;}
    // Gruppieren nach Gruppe
    var gruppen={};
    $.each(sportler,function(i,s){
      var gruppenNamen=s.gruppen_namen&&s.gruppen_namen.length?s.gruppen_namen:['Ohne Gruppe'];
      $.each(gruppenNamen,function(j,gn){
        if(!gruppen[gn])gruppen[gn]=[];
        if(filterGruppeId||j===0)gruppen[gn].push(s); // nur erste Gruppe wenn kein Filter
      });
    });
    var h='';
    $.each(gruppen,function(gname,members){
      h+='<div style="margin-bottom:16px">'
        +'<div style="font-size:11px;font-weight:700;color:#6b6e85;text-transform:uppercase;letter-spacing:.4px;margin-bottom:8px">'+esc(gname)+'</div>'
        +'<div class="i-twrap"><table class="i-tbl"><thead><tr><th>Name</th><th>Geburtsdatum</th><th>E-Mail</th></tr></thead><tbody>';
      $.each(members,function(i,s){
        h+='<tr>'
          +'<td data-label="Name"><strong>'+esc(s.last_name+', '+s.first_name)+'</strong></td>'
          +'<td data-label="Geburt">'+(s.birth_date&&s.birth_date!=='0000-00-00'?de(s.birth_date):'–')+'</td>'
          +'<td data-label="E-Mail">'+(s.email?'<a href="mailto:'+esc(s.email)+'" style="color:#5b94ff">'+esc(s.email)+'</a>':'–')+'</td>'
          +'</tr>';
      });
      h+='</tbody></table></div></div>';
    });
    $('#fit-mann-liste').html(h);
  });
}

// ── Anwesenheit Fitness ─────────────────────────────────────────
var fitCurAnwId=null;

$('#fit-anw-laden').on('click',function(){
  var slot=$('#fit-anw-slot').val(),datum=$('#fit-anw-datum').val();
  if(!slot||!datum){feldFehler('Bitte Trainingszeit und Datum wählen.','#fit-anw-slot','#fit-anw-datum');return;}
  var $b=$(this).beschaeftigt('Laden…');
  $('#fit-anw-form-card').css('display','none');$('#fit-anw-trainer-card').hide();
  ajax('lsv07i_fit_anw_get_or_create',{slot_id:slot,datum:datum}).done(function(r){
    if(!r.success){toast(r.data&&r.data.message?r.data.message:'Fehler.','err');return;}
    fitCurAnwId=r.data.session.id;
    renderFitAnwForm(r.data);
    spTrainerRendern('fit',r.data.trainer||[],r.data.session);
    $('#fit-anw-form-card').css('display','block');
    document.getElementById('fit-anw-form-card').scrollIntoView({behavior:'smooth'});
  }).fail(function(xhr){toast(errMsg(xhr),'err');}).always(function(){$b.frei('Laden');});
});

function renderFitAnwForm(data){
  var session=data.session,sportler=data.sportler,eintraege=data.eintraege;
  var sm={};
  $.each(eintraege,function(i,e){sm[e.sportler_id]=e.status;});

  $('#fit-anw-titel').text((session.gruppe_name||'')+' – '+de(session.training_datum));

  if(session.ausgefallen==1){
    var grund=session.ausfall_grund
      ?'<div style="font-size:12px;color:#b45309;margin-top:4px">Grund: '+esc(session.ausfall_grund)+'</div>':'';
    $('#fit-anw-eintraege').html(
      '<div class="i-notice i-notice-y" style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px">'
      +'<div><strong>Training ausgefallen.</strong>'+grund+'</div>'
      +'<button id="fit-anw-ausfall-rueck" class="i-btn i-btn-g i-btn-sm" data-slot="'+(parseInt(session.slot_id,10)||0)+'" data-datum="'+esc(session.training_datum)+'">Rückgängig</button>'
      +'</div>'
    );
    $('#fit-anw-save').hide();
    return;
  }

  if(!sportler.length){
    $('#fit-anw-eintraege').html('<span class="i-muted">Keine Sportler in dieser Gruppe.</span>');
    $('#fit-anw-save').hide();
    return;
  }

  var h='<div class="anw-grid">';
  $.each(sportler,function(i,s){
    h+=anwTile('fit_sportler',s.id,s.last_name+', '+s.first_name,sm[s.id]||'abwesend');
  });
  h+='</div>';
  $('#fit-anw-eintraege').html(h);
  $('#fit-anw-save').show();
}

$('#fit-anw-save').on('click',function(){
  if(!fitCurAnwId)return;
  var $b=$(this).beschaeftigt('Speichern…');
  var reqs=[];
  $('#fit-anw-eintraege .anw-tile').each(function(){
    var $aktiv=$(this).find('.i-ab-v2.aktiv');
    if(!$aktiv.length)return;
    reqs.push(ajax('lsv07i_fit_anw_save_eintrag',{anwesenheit_id:fitCurAnwId,sportler_id:$aktiv.data('id'),status:$aktiv.data('st')}));
  });
  if(!reqs.length){toast('Keine Einträge.','err');$b.frei('Alle speichern');return;}
  $.when.apply($,reqs).done(function(){
    toast('Anwesenheit gespeichert.');
    // Trainer-Abrechnung automatisch befüllen (falls Nutzer Tri-Trainer ist)
  }).fail(function(xhr){toast(errMsg(xhr),'err');}).always(function(){$b.frei('Alle speichern');});
});;

$('#fit-anw-ausfall').on('click',function(){
  var slot=$('#fit-anw-slot').val(),datum=$('#fit-anw-datum').val();
  if(!slot||!datum){feldFehler('Bitte Trainingszeit und Datum wählen.','#fit-anw-slot','#fit-anw-datum');return;}
  var g=prompt('Grund (optional):')||'';
  ajax('lsv07i_fit_anw_mark_ausfall',{slot_id:slot,datum:datum,ausgefallen:1,grund:g}).done(function(r){
    if(r.success){toast('Ausgefallen markiert.');$('#fit-anw-laden').trigger('click');}
    else toast(r.data&&r.data.message?r.data.message:'Fehler.','err');
  });
});

$(document).on('click','#fit-anw-ausfall-rueck',function(){
  // Früher stand am Knopf nur data-gruppe; slot war leer → nie aufgehoben.
  var slot=$(this).data('slot'),datum=$(this).data('datum');
  if(!slot){toast('Trainingszeit unbekannt. Bitte die Seite neu laden.','err');return;}
  if(!confirm('Ausfall-Markierung aufheben?'))return;
  ajax('lsv07i_fit_anw_mark_ausfall',{slot_id:slot,datum:datum,ausgefallen:0}).done(function(r){
    if(r.success){toast('Aufgehoben.');$('#fit-anw-laden').trigger('click');}
    else toast(r.data&&r.data.message?r.data.message:'Fehler.','err');
  });
});

// Vergangene Sessions
$('#fit-sess-suchen').on('click',function(){
  skel($('#fit-sess-liste'),'rows',4);
  ajax('lsv07i_fit_anw_get_sessions',{gruppe_id:$('#fit-sess-gruppe').val(),monat:$('#fit-sess-monat').val()}).done(function(r){
    if(!r.success||!r.data.length){$('#fit-sess-liste').html('<span class="i-muted">Keine Sessions.</span>');return;}
    var h='';
    $.each(r.data,function(i,s){
      var af=s.ausgefallen==1?' '+bdg('r','Ausgefallen'):'';
      h+='<div class="i-si fit-sess-row" data-slot="'+(parseInt(s.slot_id,10)||0)+'" data-datum="'+esc(s.training_datum)+'" style="cursor:pointer">'
        +'<div style="font-weight:600;font-size:13px">'+de(s.training_datum)+' – '+esc(s.gruppe_name)+af+'</div>'
        +'</div>';
    });
    $('#fit-sess-liste').html(h);
  });
});

$(document).on('click','.fit-sess-row',function(){
  /* Die Session hängt an einer Trainingszeit (slot_id) — nicht an der
     Gruppe. Früher wurde hier die Gruppen-ID als Trainingszeit
     eingesetzt und so eine falsche oder gar keine Session geladen. */
  var slot=String($(this).data('slot')||''),datum=$(this).data('datum');
  $('[data-panel="i-p-fit-anw"]').trigger('click');
  if(!slot||slot==='0'||!$('#fit-anw-slot option').filter(function(){return this.value===slot;}).length){
    toast('Diese Trainingszeit gibt es nicht mehr oder sie ist dir nicht zugeordnet.','err');return;
  }
  $('#fit-anw-slot').val(slot);$('#fit-anw-datum').val(datum);
  $('#fit-anw-laden').trigger('click');
});

// ── Admin: Tri-Gruppen ────────────────────────────────────────────
function renderFitGruppen(){
  if(!S_fit.gruppen.length){$('#fit-gruppen-liste').html('<span class="i-muted">Keine Gruppen.</span>');return;}
  var h='<div class="i-twrap"><table class="i-tbl"><thead><tr><th>Name</th><th style="text-align:center">Sportler</th><th>Reihenfolge</th><th></th></tr></thead><tbody>';
  $.each(S_fit.gruppen,function(i,g){
    h+='<tr>'
      +'<td data-label="Name"><strong>'+esc(g.name)+'</strong></td>'
      +'<td data-label="Sportler" style="text-align:center">'+bdg('b',g.sportler_anzahl||0)+'</td>'
      +'<td data-label="Reihenfolge">'+g.sort_order+'</td>'
      +'<td data-label=""><button class="i-btn i-btn-g i-btn-sm fit-g-ed" data-id="'+g.id+'">Bearb.</button> <button class="i-btn i-btn-r i-btn-sm fit-g-dl" data-id="'+g.id+'">Löschen</button></td>'
      +'</tr>';
  });
  h+='</tbody></table></div>';
  $('#fit-gruppen-liste').html(h);
}

$('#fit-gruppe-neu').on('click',function(){
  $('#fit-g-id').val('');$('#fit-g-name').val('');$('#fit-g-order').val('0');
  $('#m-fit-gruppe-ttl').text('Neue Gruppe');openModal('m-fit-gruppe');
});
$(document).on('click','.fit-g-ed',function(){
  var id=$(this).data('id'),g=S_fit.gruppen.find(function(x){return x.id==id;});
  if(!g)return;
  $('#fit-g-id').val(g.id);$('#fit-g-name').val(g.name);$('#fit-g-order').val(g.sort_order);
  $('#m-fit-gruppe-ttl').text('Gruppe bearbeiten');openModal('m-fit-gruppe');
});
$('#fit-g-save').on('click',function(){
  var $b=$(this).beschaeftigt('…');
  ajax('lsv07i_fit_save_gruppe',{id:$('#fit-g-id').val(),name:$('#fit-g-name').val(),sort_order:$('#fit-g-order').val()}).done(function(r){
    if(r.success){toast('Gruppe gespeichert.');closeModal('m-fit-gruppe',true);S_fit.done=false;S.adminDone=false;loadFitness();loadAdmin();}
    else toast(r.data&&r.data.message?r.data.message:'Fehler.','err');
  }).always(function(){$b.frei('Speichern');});
});
$(document).on('click','.fit-g-dl',function(){
  if(!confirm('Gruppe löschen? Sportlerzuordnungen werden entfernt.'))return;
  ajax('lsv07i_fit_delete_gruppe',{id:$(this).data('id')}).done(function(r){
    if(r.success){toast('Gruppe gelöscht.');S_fit.done=false;S.adminDone=false;loadFitness();loadAdmin();}
    else toast(r.data&&r.data.message?r.data.message:'Fehler.','err');
  });
});

// ── Admin: Tri-Sportler ───────────────────────────────────────────
function fitGruppenCbs(containerId,selectedIds){
  selectedIds=selectedIds||[];
  var h='';
  if(!S_fit.gruppen.length){h='<span class="i-muted" style="font-size:12px">Keine Gruppen.</span>';}
  else{$.each(S_fit.gruppen,function(i,g){
    var checked=selectedIds.map(String).indexOf(String(g.id))>=0;
    h+='<label style="display:flex;align-items:center;gap:8px;padding:4px 2px;cursor:pointer;font-size:13px">'
      +'<input type="checkbox" class="fit-g-cb" value="'+g.id+'"'+(checked?' checked':'')
      +' style="width:14px;height:14px;accent-color:#5b94ff"> '+esc(g.name)+'</label>';
  });}
  $('#'+containerId).html(h);
}

function loadFitAdmSportler(){
  var gid=$('#fit-adm-gruppe-filter').val();
  ajax('lsv07i_fit_get_sportler',{gruppe_id:gid}).done(function(r){
    if(!r.success){$('#fit-adm-sportler-liste').html('<span class="i-muted">Fehler.</span>');return;}
    var sportler=r.data;
    if(!sportler.length){$('#fit-adm-sportler-liste').html('<span class="i-muted">Keine Sportler.</span>');return;}
    var h='<div class="i-twrap"><table class="i-tbl"><thead><tr><th>Name</th><th>Geburt</th><th>Gruppen</th><th>E-Mail</th><th></th></tr></thead><tbody>';
    $.each(sportler,function(i,s){
      var gruppen=s.gruppen_namen&&s.gruppen_namen.length?s.gruppen_namen.map(function(g){return'<span class="i-bdg i-bdg-b">'+esc(g)+'</span>';}).join(' '):'–';
      h+='<tr>'
        +'<td data-label="Name"><strong>'+esc(s.last_name+', '+s.first_name)+'</strong></td>'
        +'<td data-label="Geburt">'+(s.birth_date&&s.birth_date!=='0000-00-00'?de(s.birth_date):'–')+'</td>'
        +'<td data-label="Gruppen">'+gruppen+'</td>'
        +'<td data-label="E-Mail">'+(s.email?'<a href="mailto:'+esc(s.email)+'" style="color:#5b94ff">'+esc(s.email)+'</a>':'–')+'</td>'
        +'<td data-label=""><button class="i-btn i-btn-g i-btn-sm fit-s-ed" data-id="'+s.id+'">Bearb.</button> <button class="i-btn i-btn-r i-btn-sm fit-s-dl" data-id="'+s.id+'">Löschen</button></td>'
        +'</tr>';
    });
    h+='</tbody></table></div>';
    $('#fit-adm-sportler-liste').html(h);
  });
}

$('#fit-adm-gruppe-filter,#fit-adm-sportler-laden').on('change click',function(){loadFitAdmSportler();});
$('#fit-sportler-neu').on('click',function(){
  $('#fit-s-id').val('');$('#fit-s-first,#fit-s-last,#fit-s-birth,#fit-s-email,#fit-s-notes').val('');
  fitGruppenCbs('fit-s-gruppen-cb',[]);
  $('#m-fit-sportler-ttl').text('Neuer Sportler');openModal('m-fit-sportler');
});
$(document).on('click','.fit-s-ed',function(){
  var id=$(this).data('id');
  ajax('lsv07i_fit_get_sportler',{gruppe_id:''}).done(function(r){
    if(!r.success)return;
    var s=r.data.find(function(x){return x.id==id;});
    if(!s)return;
    $('#fit-s-id').val(s.id);$('#fit-s-first').val(s.first_name);$('#fit-s-last').val(s.last_name);
    $('#fit-s-birth').val(s.birth_date&&s.birth_date!=='0000-00-00'?s.birth_date:'');
    $('#fit-s-email').val(s.email);$('#fit-s-notes').val(s.notes||'');
    fitGruppenCbs('fit-s-gruppen-cb',s.gruppe_ids||[]);
    $('#m-fit-sportler-ttl').text('Sportler bearbeiten');openModal('m-fit-sportler');
  });
});
$('#fit-s-save').on('click',function(){
  var gids=[];$('#fit-s-gruppen-cb .fit-g-cb:checked').each(function(){gids.push($(this).val());});
  var $b=$(this).beschaeftigt('…');
  ajax('lsv07i_fit_save_sportler',{id:$('#fit-s-id').val(),first_name:$('#fit-s-first').val(),last_name:$('#fit-s-last').val(),birth_date:$('#fit-s-birth').val(),email:$('#fit-s-email').val(),notes:$('#fit-s-notes').val(),'gruppe_ids[]':gids}).done(function(r){
    if(r.success){toast('Sportler gespeichert.');closeModal('m-fit-sportler',true);loadFitAdmSportler();if(S_fit.done){S_fit.done=false;loadFitness();}}
    else toast(r.data&&r.data.message?r.data.message:'Fehler.','err');
  }).always(function(){$b.frei('Speichern');});
});
$(document).on('click','.fit-s-dl',function(){
  if(!confirm('Sportler wirklich löschen?'))return;
  ajax('lsv07i_fit_delete_sportler',{id:$(this).data('id')}).done(function(r){
    if(r.success){toast('Gelöscht.');loadFitAdmSportler();if(S_fit.done){S_fit.done=false;loadFitness();}}
    else toast(r.data&&r.data.message?r.data.message:'Fehler.','err');
  });
});

// ── Admin: Tri-Trainer ────────────────────────────────────────────
function renderFitTrainer(){
  ajax('lsv07i_fit_get_trainer').done(function(r){
    if(!r.success||!r.data.length){$('#fit-trainer-liste').html('<span class="i-muted">Keine Trainer.</span>');return;}
    var h='<div class="i-twrap"><table class="i-tbl"><thead><tr><th>Name</th><th>E-Mail</th><th>Gruppen</th><th></th></tr></thead><tbody>';
    $.each(r.data,function(i,t){
      var gids=t.gruppe_ids?t.gruppe_ids.split(','):[];
      var gNamen=gids.map(function(gid){var g=S_fit.gruppen.find(function(x){return x.id==gid||String(x.id)===gid;});return g?esc(g.name):'?';}).join(', ')||'–';
      h+='<tr>'
        +'<td data-label="Name"><strong>'+esc(t.name)+'</strong></td>'
        +'<td data-label="E-Mail">'+(t.email?'<a href="mailto:'+esc(t.email)+'" style="color:#5b94ff">'+esc(t.email)+'</a>':'–')+'</td>'
        +'<td data-label="Gruppen">'+gNamen+'</td>'
        +'<td data-label=""><button class="i-btn i-btn-g i-btn-sm fit-t-ed" data-id="'+t.id+'" data-obj="'+encodeURIComponent(JSON.stringify(t))+'">Bearb.</button> <button class="i-btn i-btn-r i-btn-sm fit-t-dl" data-id="'+t.id+'">Löschen</button></td>'
        +'</tr>';
    });
    h+='</tbody></table></div>';
    $('#fit-trainer-liste').html(h);
  });
}

$('#fit-trainer-neu').on('click',function(){
  $('#fit-t-id').val('');$('#fit-t-name,#fit-t-email').val('');$('#fit-t-user').val('');
  fitGruppenCbs('fit-t-gruppen-cb',[]);
  $('#m-fit-trainer-ttl').text('Neuer Trainer');openModal('m-fit-trainer');
  loadFitTrainerUsers();
});
$(document).on('click','.fit-t-ed',function(){
  var t=JSON.parse(decodeURIComponent($(this).data('obj')));
  $('#fit-t-id').val(t.id);$('#fit-t-name').val(t.name);$('#fit-t-email').val(t.email);
  $('#fit-t-user').val(t.wp_user_id||'');
  var gids=t.gruppe_ids?t.gruppe_ids.split(','):[];
  fitGruppenCbs('fit-t-gruppen-cb',gids);
  $('#m-fit-trainer-ttl').text('Trainer bearbeiten');openModal('m-fit-trainer');
  loadFitTrainerUsers();
});
function loadFitTrainerUsers(){
  if($('#fit-t-user option').length>1)return;
  ajax('lsv07i_admin_get_wp_users').done(function(r){
    if(!r.success)return;
    var $s=$('#fit-t-user');$s.find('option:not(:first-child)').remove();
    $.each(r.data,function(i,u){$s.append('<option value="'+u.id+'">'+esc(u.name+' ('+u.email+')')+'</option>');});
  });
}
$('#fit-t-save').on('click',function(){
  var gids=[];$('#fit-t-gruppen-cb .fit-g-cb:checked').each(function(){gids.push($(this).val());});
  var $b=$(this).beschaeftigt('…');
  ajax('lsv07i_fit_save_trainer',{id:$('#fit-t-id').val(),name:$('#fit-t-name').val(),email:$('#fit-t-email').val(),wp_user_id:$('#fit-t-user').val(),'gruppe_ids[]':gids}).done(function(r){
    if(r.success){toast('Trainer gespeichert.');closeModal('m-fit-trainer',true);renderFitTrainer();}
    else toast(r.data&&r.data.message?r.data.message:'Fehler.','err');
  }).always(function(){$b.frei('Speichern');});
});
$(document).on('click','.fit-t-dl',function(){
  if(!confirm('Trainer löschen?'))return;
  ajax('lsv07i_fit_delete_trainer',{id:$(this).data('id')}).done(function(r){
    if(r.success){toast('Gelöscht.');renderFitTrainer();}
    else toast(r.data&&r.data.message?r.data.message:'Fehler.','err');
  });
});

// ── Admin: Tri-Trainingszeiten ────────────────────────────────────
function renderFitSlots(){
  var h='';
  if(!S_fit.slots||!S_fit.slots.length){$('#fit-sl-liste').html('<span class="i-muted">Keine Trainingszeiten.</span>');return;}
  h='<div class="i-twrap"><table class="i-tbl"><thead><tr><th>Gruppe</th><th>Wochentag</th><th>Von</th><th>Bis</th><th></th></tr></thead><tbody>';
  $.each(S_fit.slots,function(i,s){
    h+='<tr>'
      +'<td data-label="Gruppe"><strong>'+esc(s.gruppe_name)+'</strong></td>'
      +'<td data-label="Tag">'+WD[s.wochentag]+'</td>'
      +'<td data-label="Von">'+String(s.zeit_von||'').slice(0,5)+'</td>'
      +'<td data-label="Bis">'+String(s.zeit_bis||'').slice(0,5)+'</td>'
      +'<td data-label=""><button class="i-btn i-btn-g i-btn-sm fit-sl-ed" data-id="'+s.id+'">Bearb.</button> <button class="i-btn i-btn-r i-btn-sm fit-sl-dl" data-id="'+s.id+'">Löschen</button></td>'
      +'</tr>';
  });
  h+='</tbody></table></div>';
  $('#fit-sl-liste').html(h);
}

$('#fit-slot-neu').on('click',function(){
  $('#fit-sl-id').val('');$('#fit-sl-von,#fit-sl-bis').val('');$('#fit-sl-wt').val('1');
  fillSel($('#fit-sl-gruppe'),S_fit.gruppen,'id','name','Gruppe wählen\u2026');
  $('#m-fit-slot-ttl').text('Neue Trainingszeit');openModal('m-fit-slot');
});

$(document).on('click','.fit-sl-ed',function(){
  var id=$(this).data('id'),s=S_fit.slots.find(function(x){return x.id==id;});
  if(!s)return;
  $('#fit-sl-id').val(s.id);$('#fit-sl-wt').val(s.wochentag);
  $('#fit-sl-von').val(String(s.zeit_von||'').slice(0,5));
  $('#fit-sl-bis').val(String(s.zeit_bis||'').slice(0,5));
  fillSel($('#fit-sl-gruppe'),S_fit.gruppen,'id','name','Gruppe wählen\u2026');
  $('#fit-sl-gruppe').val(s.gruppe_id);
  $('#m-fit-slot-ttl').text('Trainingszeit bearbeiten');openModal('m-fit-slot');
});

$('#fit-sl-save').on('click',function(){
  var gruppe=$('#fit-sl-gruppe').val();
  if(!gruppe){feldFehler('Bitte Gruppe wählen.','#fit-sl-gruppe');return;}
  var $b=$(this).beschaeftigt('\u2026');
  ajax('lsv07i_fit_save_slot',{id:$('#fit-sl-id').val(),gruppe_id:gruppe,wochentag:$('#fit-sl-wt').val(),zeit_von:$('#fit-sl-von').val(),zeit_bis:$('#fit-sl-bis').val()}).done(function(r){
    if(r.success){
      S_fit.slots=r.data.slots||[];
      toast('Trainingszeit gespeichert.');closeModal('m-fit-slot',true);
      renderFitSlots();fillFitAnwSlots();
    }else toast(r.data&&r.data.message?r.data.message:'Fehler.','err');
  }).always(function(){$b.frei('Speichern');});
});

$(document).on('click','.fit-sl-dl',function(){
  if(!confirm('Trainingszeit löschen?'))return;
  ajax('lsv07i_fit_delete_slot',{id:$(this).data('id')}).done(function(r){
    if(r.success){
      S_fit.slots=r.data.slots||[];
      toast('Gel\u00f6scht.');renderFitSlots();fillFitAnwSlots();
    }else toast(r.data&&r.data.message?r.data.message:'Fehler.','err');
  });
});


/* ── CSV-Import: Datei → Spalten zuordnen → Vorschau → Import ──────
   S_pcsv hält den Zustand über die drei Schritte hinweg. Der CSV-Text
   bleibt im Browser und wird bei jedem Schritt mitgeschickt, damit der
   Server nichts zwischenspeichern muss. */
var S_pcsv={csv:'',dateiname:'',delimiter:';',spalten:[],felder:{},mapping:[],zeilen:0,rows:[]};

function pcsvSchritt(n){
  $('#pcsv-s1,#pcsv-s2,#pcsv-s3').hide();
  $('#pcsv-s'+n).show();
  $('.pcsv-dot').each(function(){
    var i=parseInt($(this).data('step'),10);
    $(this).toggleClass('on',i===n).toggleClass('done',i<n);
  });
}

function pcsvReset(){
  S_pcsv={csv:'',dateiname:'',delimiter:';',spalten:[],felder:{},mapping:[],zeilen:0,rows:[]};
  $('#pers-csv-file').val('');
  $('#pers-csv-text').val('');
  $('#pcsv-map').empty();
  $('#pcsv-vorschau-box').empty();
  pcsvSchritt(1);
}

// Schritt 1 → 2: Inhalt an den Server geben und Spalten erkennen lassen
function pcsvAnalysieren(csv,delimiter){
  if(!csv||!csv.trim()){toast('Die Datei enthält keine Daten.','err');return;}
  S_pcsv.csv=csv;
  var daten={csv:csv};
  if(delimiter)daten.delimiter=delimiter;
  ajax('lsv07i_pers_csv_analyse',daten).done(function(r){
    if(!r.success){toast((r.data&&r.data.message)||'Datei konnte nicht gelesen werden.','err');return;}
    S_pcsv.delimiter=r.data.delimiter;
    S_pcsv.spalten=r.data.spalten||[];
    S_pcsv.felder=r.data.felder||{};
    S_pcsv.mapping=r.data.mapping||[];
    S_pcsv.zeilen=r.data.zeilen||0;
    renderPcsvMapping();
    pcsvSchritt(2);
  }).fail(function(xhr){toast(errMsg(xhr),'err');});
}

// Dropdown mit allen Zielfeldern, nach Gruppen sortiert
function pcsvFeldSelect(index,gewaehlt){
  var gruppen={},reihenfolge=[];
  $.each(S_pcsv.felder,function(key,f){
    if(!gruppen[f.gruppe]){gruppen[f.gruppe]=[];reihenfolge.push(f.gruppe);}
    gruppen[f.gruppe].push({key:key,label:f.label,mehrfach:!!f.mehrfach});
  });
  var h='<select class="i-ctl pcsv-feld" data-index="'+index+'">'
       +'<option value=""'+(gewaehlt?'':' selected')+'>– nicht importieren –</option>';
  reihenfolge.forEach(function(g){
    h+='<optgroup label="'+esc(g)+'">';
    gruppen[g].forEach(function(f){
      h+='<option value="'+esc(f.key)+'"'+(f.key===gewaehlt?' selected':'')+'>'+esc(f.label)+'</option>';
    });
    h+='</optgroup>';
  });
  return h+'</select>';
}

function renderPcsvMapping(){
  var h='<div class="i-notice" style="margin-bottom:12px">'
    +'<strong>'+S_pcsv.spalten.length+' Spalten</strong> und <strong>'+S_pcsv.zeilen+' Datenzeilen</strong> erkannt'
    +(S_pcsv.dateiname?' in <em>'+esc(S_pcsv.dateiname)+'</em>':'')
    +'. Bitte prüfe die Zuordnung — der Vorschlag stammt aus den Spaltenüberschriften.</div>';

  h+='<div class="i-twrap"><table class="i-tbl pcsv-tbl"><thead><tr>'
    +'<th style="width:26%">Spalte in der Datei</th>'
    +'<th style="width:34%">Beispielwerte</th>'
    +'<th style="width:40%">wird importiert als</th>'
    +'</tr></thead><tbody>';
  S_pcsv.spalten.forEach(function(sp){
    var bsp=sp.beispiele.length
      ? sp.beispiele.map(function(b){return '<code class="pcsv-bsp">'+esc(b.length>40?b.slice(0,40)+'…':b)+'</code>';}).join(' ')
      : '<span class="i-muted">(leer)</span>';
    h+='<tr>'
      +'<td data-label="Spalte"><strong>'+esc(sp.name)+'</strong></td>'
      +'<td data-label="Beispiele">'+bsp+'</td>'
      +'<td data-label="Zielfeld">'+pcsvFeldSelect(sp.index,S_pcsv.mapping[sp.index]||'')+'</td>'
      +'</tr>';
  });
  h+='</tbody></table></div>';
  $('#pcsv-map').html(h);
  pcsvMappingPruefen();
}

// Pflichtfelder und Doppelbelegungen direkt im Formular rückmelden
function pcsvMappingPruefen(){
  var gewaehlt={},doppelt={};
  $('.pcsv-feld').each(function(){
    var v=$(this).val();
    if(!v)return;
    var mehrfach=S_pcsv.felder[v]&&S_pcsv.felder[v].mehrfach;
    if(gewaehlt[v]&&!mehrfach)doppelt[v]=true;
    gewaehlt[v]=true;
  });
  $('.pcsv-feld').each(function(){
    var v=$(this).val();
    $(this).toggleClass('pcsv-doppelt',!!(v&&doppelt[v]));
  });

  var meldungen=[];
  var hatName=gewaehlt['name_voll'];
  if(!gewaehlt['vorname']&&!hatName)meldungen.push('Es fehlt eine Spalte für den <strong>Vornamen</strong>.');
  if(!gewaehlt['nachname']&&!hatName)meldungen.push('Es fehlt eine Spalte für den <strong>Nachnamen</strong>.');
  $.each(doppelt,function(k){
    meldungen.push('Das Feld <strong>'+esc(S_pcsv.felder[k].label)+'</strong> ist mehrfach zugeordnet.');
  });

  if(meldungen.length){
    $('#pcsv-map-hinweis').html('<div class="i-notice i-notice-r">'+meldungen.join('<br>')+'</div>').show();
    $('#pcsv-vorschau').prop('disabled',true);
  }else{
    $('#pcsv-map-hinweis').hide().empty();
    $('#pcsv-vorschau').prop('disabled',false);
  }
}

function pcsvMappingLesen(){
  var map=[];
  for(var i=0;i<S_pcsv.spalten.length;i++)map[i]='';
  $('.pcsv-feld').each(function(){
    map[parseInt($(this).data('index'),10)]=$(this).val()||'';
  });
  S_pcsv.mapping=map;
  return map;
}

function pcsvOptionen(){
  return {
    abgleich:$('#pcsv-abgleich').val(),
    leere_ueberspringen:$('#pcsv-leere').is(':checked')?'1':'0',
    zuordnung_modus:$('#pcsv-zuordnung').val(),
    nur_update:$('#pcsv-nur-update').is(':checked')?'1':''
  };
}

function pcsvRequest(phase){
  return $.extend({
    phase:phase,
    csv:S_pcsv.csv,
    delimiter:S_pcsv.delimiter,
    mapping:JSON.stringify(S_pcsv.mapping)
  },pcsvOptionen());
}

// ── Schritt 1: Datei oder eingefügter Text ──────────────────────────
$(document).on('change','#pers-csv-file',function(){
  var f=this.files[0];
  if(!f)return;
  S_pcsv.dateiname=f.name;
  readFileAsCsv(f,function(csv){pcsvAnalysieren(csv,'');});
});

$(document).on('click','#pcsv-text-weiter',function(){
  S_pcsv.dateiname='';
  pcsvAnalysieren($('#pers-csv-text').val(),'');
});

$(document).on('click','#pcsv-abbrechen',function(){pcsvReset();});

// ── Schritt 2: Zuordnung ────────────────────────────────────────────
$(document).on('change','.pcsv-feld',pcsvMappingPruefen);

$(document).on('change','#pcsv-delim',function(){
  // Anderes Trennzeichen → Datei neu zerlegen, Zuordnung neu vorschlagen
  pcsvAnalysieren(S_pcsv.csv,$(this).val());
});

$(document).on('click','#pcsv-zurueck-1',function(){pcsvSchritt(1);});

$(document).on('click','#pcsv-vorschau',function(){
  pcsvMappingLesen();
  var $b=$(this).beschaeftigt('…');
  ajax('lsv07i_pers_csv_import',pcsvRequest('preview')).done(function(r){
    if(!r.success){toast((r.data&&r.data.message)||'Vorschau fehlgeschlagen.','err');return;}
    S_pcsv.rows=r.data.rows||[];
    renderPcsvVorschau();
    pcsvSchritt(3);
  }).fail(function(xhr){toast(errMsg(xhr),'err');}).always(function(){
    $b.frei('Vorschau anzeigen');
  });
});

// ── Schritt 3: Vorschau + Import ────────────────────────────────────
function renderPcsvVorschau(){
  var rows=S_pcsv.rows;
  if(!rows.length){
    $('#pcsv-vorschau-box').html('<div class="i-notice i-notice-a">Keine Datenzeilen erkannt.</div>');
    $('#pcsv-commit').hide();
    return;
  }
  var ok=0,fehler=0,neu=0,update=0;
  $.each(rows,function(i,r){
    if(r._fehler){fehler++;}
    else{ok++;if(r._match_id)update++;else neu++;}
  });

  var h='<div class="i-notice" style="margin-bottom:10px">'
    +'<strong>'+rows.length+' Zeilen</strong> · '
    +'<span style="color:#16a34a">'+neu+' neu</span> · '
    +'<span style="color:#d97706">'+update+' Aktualisierung'+(update===1?'':'en')+'</span>'
    +(fehler>0?' · <span style="color:#dc2626">'+fehler+' mit Fehlern (werden übersprungen)</span>':'')
    +'</div>';

  h+='<div class="i-twrap" style="max-height:420px;overflow:auto"><table class="i-tbl" style="font-size:12px"><thead><tr>'
    +'<th>Zeile</th><th>Status</th><th>Name</th><th>Geburtsdatum</th><th>Kontakt</th>'
    +'<th>Sparten / Rollen</th><th>Mannschaften</th><th>WP-Konto</th><th>Abgleich</th>'
    +'</tr></thead><tbody>';
  $.each(rows,function(i,r){
    var stat=r._fehler?bdg('r','Fehler'):(r._match_id?bdg('a','Update'):bdg('g','Neu'));
    var sr=$.map(r.sparten_rollen||[],function(x){
      return '<span class="i-bdg i-bdg-b">'+esc(x.sparte+': '+x.rolle)+'</span>';
    }).join(' ');
    var mn=$.map(r.mannschaften||[],function(m){
      if(m.fehler)return '<span style="color:#dc2626">'+esc(m.name)+' ⚠</span>';
      return '<span class="i-bdg i-bdg-b">'+esc(m.name)+'</span>';
    }).join(' ');
    var kontakt=[r.email,r.telefon].filter(Boolean).map(esc).join('<br>');
    h+='<tr class="'+(r._fehler?'pcsv-r-fehler':(r._match_id?'pcsv-r-update':''))+'">'
      +'<td data-label="Zeile">'+r._nr+'</td>'
      +'<td data-label="Status">'+stat+'</td>'
      +'<td data-label="Name"><strong>'+esc((r.vorname+' '+r.nachname).trim()||'—')+'</strong>'
        +(r._fehler?'<div style="color:#dc2626;font-size:10.5px;margin-top:2px">'+esc(r._fehler)+'</div>':'')+'</td>'
      +'<td data-label="Geburtsdatum">'+(r.geburtsdatum?de(r.geburtsdatum):'<span class="i-muted">–</span>')+'</td>'
      +'<td data-label="Kontakt">'+(kontakt||'<span class="i-muted">–</span>')+'</td>'
      +'<td data-label="Sparten">'+(sr||'<span class="i-muted">–</span>')+'</td>'
      +'<td data-label="Mannschaften">'+(mn||'<span class="i-muted">–</span>')+'</td>'
      +'<td data-label="WP-Konto">'+(r.wp_user_name?esc(r.wp_user_name):'<span class="i-muted">–</span>')+'</td>'
      +'<td data-label="Abgleich">'+(r._match_str?esc(r._match_str):'<span class="i-muted">neu</span>')+'</td>'
      +'</tr>';
  });
  h+='</tbody></table></div>';
  $('#pcsv-vorschau-box').html(h);

  if(ok>0){
    $('#pcsv-commit').show().text(ok+' Zeile'+(ok===1?'':'n')+' importieren').prop('disabled',false);
  }else{
    $('#pcsv-commit').hide();
  }
}

$(document).on('click','#pcsv-zurueck-2',function(){pcsvSchritt(2);});

$(document).on('click','#pcsv-commit',function(){
  var $b=$(this).beschaeftigt('Importiere…');
  ajax('lsv07i_pers_csv_import',pcsvRequest('commit')).done(function(r){
    if(!r.success){toast((r.data&&r.data.message)||'Import fehlgeschlagen.','err');return;}
    toast(r.data.message);
    var h='<div class="i-notice"><strong>'+esc(r.data.message)+'</strong>';
    if(r.data.fehler&&r.data.fehler.length){
      h+='<ul style="margin:8px 0 0;padding-left:18px;font-size:12px">'
        +r.data.fehler.map(function(f){return '<li>'+esc(f)+'</li>';}).join('')+'</ul>';
    }
    h+='</div><button id="pcsv-neu" class="i-btn i-btn-g" style="margin-top:12px">Weitere Datei importieren</button>';
    $('#pcsv-vorschau-box').html(h);
    $('#pcsv-commit,#pcsv-zurueck-2').hide();
    // Personen-Tab neu laden, damit die frisch importierten Zeilen erscheinen
    if(typeof loadAdmPersonen==='function')loadAdmPersonen();
  }).fail(function(xhr){toast(errMsg(xhr),'err');}).always(function(){
    $b.prop('disabled',false);
  });
});

$(document).on('click','#pcsv-neu',function(){
  $('#pcsv-commit,#pcsv-zurueck-2').show();
  pcsvReset();
});

/* ══ RECHTE-VERWALTUNG (granular) ════════════════════════════════
   Iter 2: Admin-UI für die User × Recht-Matrix.
   Endpunkte: lsv07i_rechte_userlist/user_get/user_save/apply_tpl/meta */
var S_rechte={meta:null,suchTimer:null};

function loadRechte(){
  // User-Liste IMMER sofort laden — die Daten sind unabhängig von den Metadaten.
  loadRechteUserliste();
  // Metadaten parallel im Hintergrund holen, falls noch nicht da.
  // Werden für Bearbeiten-Modal und Template-Liste gebraucht.
  if(!S_rechte.meta){
    ajax('lsv07i_rechte_meta').done(function(r){
      if(r&&r.success){
        S_rechte.meta=r.data;
        renderRechteTemplateListe();
      }
    });
  } else {
    renderRechteTemplateListe();
  }
}

function loadRechteUserliste(){
  skel($('#rechte-liste'),'rows',6);
  var search=($('#rechte-suche').val()||'').trim();
  ajax('lsv07i_rechte_userlist',{search:search}).done(function(r){
    // WordPress liefert "0" wenn die Action nicht registriert ist
    if(r==='0'||r===0||!r){
      $('#rechte-liste').html('<div class="i-notice i-notice-r"><strong>Endpunkt nicht erreichbar.</strong> Plugin neu aktivieren oder Browser-Cache leeren (Strg+Shift+R).</div>');
      return;
    }
    if(typeof r!=='object'){
      $('#rechte-liste').html('<div class="i-notice i-notice-r"><strong>Unerwartete Antwort:</strong> <code>'+esc(String(r).slice(0,200))+'</code></div>');
      return;
    }
    if(!r.success){
      var msg=r.data&&r.data.message?r.data.message:'unbekannter Fehler';
      $('#rechte-liste').html('<div class="i-notice i-notice-r">Fehler beim Laden: '+esc(msg)+'</div>');
      return;
    }
    renderRechteUserliste(r.data);
  }).fail(function(xhr){
    var details=xhr.status+' '+(xhr.statusText||'');
    var hint='';
    // WP-spezifischer Hinweis: 400 + "0" bedeutet fast immer "Action nicht registriert"
    if(xhr.status===400 && (xhr.responseText==='0' || xhr.responseText===0)){
      hint='<br><br><strong>Mögliche Ursachen:</strong>'
        +'<ul style="margin:6px 0 0 18px;padding:0">'
        +'<li>Plugin wurde nach dem Update noch nicht neu aktiviert (Admin → Plugins → LSV07 Intern deaktivieren und wieder aktivieren).</li>'
        +'<li>Browser-Cache ist alt. Bitte Strg+Shift+R drücken.</li>'
        +'<li>Ein anderes Plugin oder ein Fatal Error verhindert die Registrierung der Endpunkte. Bitte in das PHP-Error-Log schauen (wp-content/debug.log).</li>'
        +'</ul>';
    }
    if(xhr.responseText)details+=' — '+xhr.responseText.slice(0,200);
    $('#rechte-liste').html('<div class="i-notice i-notice-r">AJAX-Fehler: '+esc(details)+hint+'</div>');
  });
}

function renderRechteUserliste(users){
  if(!users||!users.length){
    $('#rechte-liste').html('<span class="i-muted">Keine Benutzer gefunden.</span>');
    return;
  }
  var h='<div class="i-twrap"><table class="i-tbl">'
       +'<thead><tr><th>Name</th><th>E-Mail</th><th>WP-Rolle</th>'
       +'<th style="text-align:right">Rechte</th><th></th></tr></thead><tbody>';
  $.each(users,function(i,u){
    var rolle=(u.roles&&u.roles.length)?u.roles[0]:'<span class="i-muted">–</span>';
    var n=u.count;
    var bdg=n>0
      ?'<span class="i-bdg i-bdg-b">'+n+'</span>'
      :'<span class="i-bdg" style="background:rgba(255,255,255,0.10);color:#6b6e85">0 (Legacy)</span>';
    h+='<tr><td data-label="Name"><strong>'+esc(u.name)+'</strong></td>'
      +'<td data-label="E-Mail">'+esc(u.email||'')+'</td>'
      +'<td data-label="WP-Rolle"><code style="font-size:11px">'+esc(rolle)+'</code></td>'
      +'<td data-label="Rechte" style="text-align:right">'+bdg+'</td>'
      +'<td style="text-align:right"><button class="i-btn i-btn-sm rechte-edit" data-uid="'+u.id+'">Bearbeiten</button></td></tr>';
  });
  h+='</tbody></table></div>';
  $('#rechte-liste').html(h);
  tableCollapse($('#rechte-liste'),20);
}

// Suche mit Debounce
$(document).on('input','#rechte-suche',function(){
  clearTimeout(S_rechte.suchTimer);
  S_rechte.suchTimer=setTimeout(loadRechteUserliste,250);
});

// Bearbeiten-Klick
$(document).on('click','.rechte-edit',function(){
  var uid=$(this).data('uid');
  openRechteModal(uid);
});

function openRechteModal(uid){
  $('#rechte-uid').val(uid);
  $('#rechte-userinfo').text('Lade…');
  $('#rechte-matrix').html('<div class="i-laedt i-muted" style="padding:12px;text-align:center">Lade Rechte…</div>');
  $('#rechte-tpl').empty().append('<option value="">— Kein Template —</option>');
  openModal('m-rechte');

  // Beide Calls parallel: Meta (falls noch nicht da) + User-Rechte
  var pMeta=S_rechte.meta
    ?$.Deferred().resolve({success:true,data:S_rechte.meta}).promise()
    :ajax('lsv07i_rechte_meta');
  var pUser=ajax('lsv07i_rechte_user_get',{user_id:uid});

  $.when(pMeta,pUser).done(function(rMeta,rUser){
    // jQuery .when liefert Deferred-Args als [data, status, jqXHR]
    var meta=$.isArray(rMeta)?rMeta[0]:rMeta;
    var user=$.isArray(rUser)?rUser[0]:rUser;
    if(meta&&meta.success&&meta.data){S_rechte.meta=meta.data;}
    if(!user||!user.success){toast('Fehler beim Laden der Rechte.','err');return;}

    // Templates ins Dropdown
    var $sel=$('#rechte-tpl').empty();
    $sel.append('<option value="">— Kein Template —</option>');
    if(S_rechte.meta&&S_rechte.meta.templates){
      $.each(S_rechte.meta.templates,function(id,tpl){
        $sel.append('<option value="'+esc(id)+'">'+esc(tpl.name)+' ('+tpl.rights.length+' Rechte)</option>');
      });
    }

    var u=user.data;
    var name=esc(u.name)+' &lt;'+esc(u.email||'')+'&gt;';
    var rolle=(u.roles&&u.roles.length)?u.roles.join(', '):'keine';
    var hint=u.has_explicit
      ?'<strong>'+u.rights.length+'</strong> explizite Rechte zugewiesen'
      :'<em>Keine expliziten Rechte — es gilt das alte Rollensystem (WP-Rolle: '+esc(rolle)+').</em>';
    $('#rechte-userinfo').html(name+'<br>'+hint);
    /* Beide Ansichten werden gezeichnet, zu sehen ist die Modulansicht.
       Die Stufen kommen vom Server — gerechnet wird dort. */
    renderRechteModule('rechte-',u.stufen,u.rights);
    renderRechteMatrix(u.rights);
    $('.rechte-ans').removeClass('on').filter('[data-ansicht="module"]').addClass('on');
    $('#rechte-module').show();
    $('#rechte-matrix').hide();
  }).fail(function(xhr){
    toast('Fehler: '+errMsg(xhr),'err');
  });
}

/* ══ RECHTE NACH MODULEN (ab 9.0.0) ══════════════════════════════════
   Je Modul eine Zeile mit drei Stufen: nichts, lesen, bearbeiten. Was
   es innerhalb eines Moduls zusätzlich gibt — alles löschen,
   importieren, verschicken, freigeben — steht darunter einzeln.

   Der Zustand steht in der Oberfläche selbst (welcher Knopf „on" ist,
   welches Kästchen gesetzt): Beim Speichern wird er eingesammelt und
   geschickt. Gerechnet wird daraus auf dem Server; was hier steht, ist
   ein Wunsch.

   `prefix` trennt die beiden Stellen, an denen diese Ansicht vorkommt:
   die Rechte eines Kontos und die einer Vorlage. */
function renderRechteModule(prefix, stufen, activeRights){
  var $box=$('#'+prefix+'module');
  if(!S_rechte.meta||!S_rechte.meta.module){
    $box.html('<div class="i-notice i-notice-r">Die Modulliste wurde nicht geladen.</div>');
    return;
  }
  var active={};
  if(Array.isArray(activeRights))$.each(activeRights,function(i,r){active[r]=true;});
  stufen=stufen||{};

  var h='';
  $.each(S_rechte.meta.module,function(bereich,module){
    h+='<div class="i-acc open" style="margin-bottom:6px;background:rgba(255,255,255,0.06)">'
      +'<button class="i-acc-hd" type="button">'
      +'<span class="i-acc-ttl">'+esc(bereich)+'</span>'
      +'<span class="i-acc-arr">▾</span></button>'
      +'<div class="i-acc-bd">';
    $.each(module,function(key,m){
      var st=(stufen[key]&&stufen[key].stufe)||'nichts';
      var abw=!!(stufen[key]&&stufen[key].abweichend);
      h+='<div class="r-modul" data-modul="'+esc(key)+'">'
        +'<div class="r-modul-kopf">'
        +'<span class="r-modul-name">'+esc(m.name)
        +(abw?' <span class="r-abw" title="Die gesetzten Einzelrechte passen nicht genau zu dieser Stufe. Speichern richtet sie nach der Stufe aus.">abweichend</span>':'')
        +'</span>';
      if(m.nur_fein){
        /* Ein Modul ohne Stufe: Es besteht nur aus einzelnen
           Handlungen, und die stehen unten als Kästchen. */
        h+='<span class="i-muted" style="font-size:11.5px">einzelne Rechte</span>';
      }else{
        h+='<span class="r-stufen">'
          +'<button type="button" class="r-stufe'+(st==='nichts'?' on':'')+'" data-stufe="nichts">nichts</button>';
        if(m.lesen&&m.lesen.length){
          h+='<button type="button" class="r-stufe'+(st==='lesen'?' on':'')+'" data-stufe="lesen">lesen</button>';
        }
        if(m.bearbeiten&&m.bearbeiten.length){
          h+='<button type="button" class="r-stufe'+(st==='bearbeiten'?' on':'')+'" data-stufe="bearbeiten">bearbeiten</button>';
        }
        h+='</span>';
      }
      h+='</div>';
      var feinCodes=[];
      $.each(m.fein,function(c){feinCodes.push(c);});
      if(feinCodes.length){
        h+='<div class="r-fein'+(st==='nichts'&&!m.nur_fein?' r-fein-aus':'')+'">';
        $.each(m.fein,function(code,label){
          h+='<label class="r-fein-z">'
            +'<input type="checkbox" class="r-fein-cb" data-code="'+esc(code)+'"'
            +(active[code]?' checked':'')
            +(st==='nichts'&&!m.nur_fein?' disabled':'')+'> '
            +'<span>'+esc(label)+'</span></label>';
        });
        h+='</div>';
      }
      h+='</div>';
    });
    h+='</div></div>';
  });
  $box.html(h);
}

/* Eine Stufe wählen. „nichts" nimmt auch die feinen Rechte des Moduls
   weg — und zwar sichtbar, nicht erst beim Speichern: Ein gesetztes
   Kästchen in einem abgeschalteten Modul wäre eine Lüge über die
   Rechtelage, die danach gespeichert wird. */
$(document).on('click','.r-stufe',function(){
  var $m=$(this).closest('.r-modul');
  $m.find('.r-stufe').removeClass('on');
  $(this).addClass('on');
  var aus=($(this).data('stufe')==='nichts');
  $m.find('.r-fein').toggleClass('r-fein-aus',aus);
  $m.find('.r-fein-cb').prop('disabled',aus);
  if(aus)$m.find('.r-fein-cb').prop('checked',false);
  /* Die Stufe wurde von Hand gesetzt — der Hinweis „abweichend"
     beschreibt den Stand VOR dieser Entscheidung und gilt nicht mehr. */
  $m.find('.r-abw').remove();
});

/* Zwischen den Ansichten wechseln — und dabei mitnehmen, was gerade
   eingestellt ist. Umgerechnet wird auf dem Server: Die Regel, was eine
   Stufe bedeutet, steht dort, und eine zweite Fassung hier würde
   irgendwann etwas anderes sagen als das Speichern.

   Geht die Umrechnung nicht durch, bleibt die Ansicht, wo sie war.
   Lieber keine Umschaltung als eine Ansicht, die etwas anderes zeigt
   als den eingestellten Stand. */
function rechteAnsichtWechseln(prefix, ansichtKlasse, ansicht, $knopf){
  var $mod=$('#'+prefix+'module'), $mat=$('#'+prefix+'matrix');
  var neu=(ansicht==='module');
  var daten=neu
    ? {rights:JSON.stringify(rechteMatrixSammeln(prefix))}
    : (function(){var s=rechteStufenSammeln(prefix);
        return {stufen:JSON.stringify(s.stufen),fein:JSON.stringify(s.fein)};})();
  ajax('lsv07i_rechte_vorschau',daten).done(function(r){
    if(!r||!r.success){
      toast((r&&r.data&&r.data.message)||'Umrechnen ging nicht.','err');
      return;
    }
    if(neu) renderRechteModule(prefix,r.data.stufen,r.data.rights);
    else    renderRechteMatrixIn(prefix,r.data.rights);
    $('.'+ansichtKlasse).removeClass('on');
    $knopf.addClass('on');
    $mod.toggle(neu);
    $mat.toggle(!neu);
  }).fail(function(xhr){ toast(errMsg(xhr),'err'); });
}
$(document).on('click','.rechte-ans',function(){
  if($(this).hasClass('on'))return;
  rechteAnsichtWechseln('rechte-','rechte-ans',$(this).data('ansicht'),$(this));
});
$(document).on('click','.rechte-tpl-ans',function(){
  if($(this).hasClass('on'))return;
  rechteAnsichtWechseln('rechte-tpl-','rechte-tpl-ans',$(this).data('ansicht'),$(this));
});

/* Vom Import-Reiter zu den Bestzeiten. Über den normalen Weg
   (Bereich zeigen, Gruppe stellen, Reiter klicken), damit dort alles
   geladen wird wie bei einem Klick von Hand. */
$(document).on('click','#adm-import-bz-los',function(){
  if(!swReiterOeffnen('i-p-bz'))
    toast('Die Bestzeiten sind für dieses Konto nicht freigegeben.','err');
});

/** Die angehakten Einzelrechte einer Ansicht. */
function rechteMatrixSammeln(prefix){
  var out=[];
  var sel=(prefix==='rechte-tpl-')?'.rechte-tpl-cb':'.rechte-cb';
  $('#'+prefix+'matrix '+sel+':checked').each(function(){out.push($(this).data('code'));});
  return out;
}

/** Die Einzelrechte-Ansicht an der passenden Stelle zeichnen. */
function renderRechteMatrixIn(prefix,rights){
  if(prefix==='rechte-tpl-') renderTplMatrix(rights);
  else                       renderRechteMatrix(rights);
}

/** Stufen und feine Rechte aus der Ansicht einsammeln. */
function rechteStufenSammeln(prefix){
  var stufen={},fein=[];
  $('#'+prefix+'module .r-modul').each(function(){
    var key=$(this).data('modul');
    var $an=$(this).find('.r-stufe.on').first();
    /* Ein Modul ohne Stufen-Knöpfe (nur feine Rechte) bekommt keine
       Stufe geschickt — es hat keine. */
    if($an.length)stufen[key]=$an.data('stufe');
    $(this).find('.r-fein-cb:checked').each(function(){fein.push($(this).data('code'));});
  });
  return {stufen:stufen,fein:fein};
}

function renderRechteMatrix(activeRights){
  if(!S_rechte.meta||!S_rechte.meta.bereiche){
    $('#rechte-matrix').html('<div class="i-notice i-notice-r">Metadaten nicht geladen.</div>');
    return;
  }
  var active={};
  if(Array.isArray(activeRights)){
    $.each(activeRights,function(i,r){active[r]=true;});
  }

  var h='';
  $.each(S_rechte.meta.bereiche,function(bereich,gruppen){
    var totalCount=0,activeCount=0;
    $.each(gruppen,function(g,rs){$.each(rs,function(c){totalCount++;if(active[c])activeCount++;});});
    var bid='rb-'+esc(bereich.toLowerCase().replace(/[^a-z0-9]/g,''));
    h+='<div class="i-acc'+(activeCount>0?' open':'')+'" style="margin-bottom:6px;background:rgba(255,255,255,0.06)">'
      +'<button class="i-acc-hd" type="button">'
      +'<span class="i-acc-ttl">'+esc(bereich)+'</span>'
      +'<span class="i-acc-meta" id="'+bid+'-cnt">'+activeCount+' / '+totalCount+'</span>'
      +'<span class="i-acc-arr">▾</span></button>'
      +'<div class="i-acc-bd">';
    // "Alle in diesem Bereich"-Toggle
    h+='<div style="margin-bottom:8px;padding-bottom:8px;border-bottom:1px solid var(--c-line-soft)">'
      +'<label style="display:inline-flex;align-items:center;gap:6px;font-size:12.5px;cursor:pointer;color:var(--c-blue);font-weight:600">'
      +'<input type="checkbox" class="rechte-all" data-bereich="'+esc(bereich)+'"'
      +(activeCount===totalCount?' checked':'')+'> '
      +'Alle Rechte in „'+esc(bereich)+'"</label></div>';
    $.each(gruppen,function(gruppe,rechte){
      h+='<div style="margin-bottom:10px">'
        +'<div style="font-size:11.5px;font-weight:600;color:var(--c-text-3);text-transform:uppercase;letter-spacing:.04em;margin-bottom:4px">'+esc(gruppe)+'</div>'
        +'<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:4px 12px">';
      $.each(rechte,function(code,label){
        h+='<label style="display:flex;align-items:center;gap:8px;font-size:13px;padding:4px 6px;border-radius:6px;cursor:pointer">'
          +'<input type="checkbox" class="rechte-cb" data-code="'+esc(code)+'" data-bereich="'+esc(bereich)+'"'+(active[code]?' checked':'')+'> '
          +'<span style="flex:1">'+esc(label)+'</span>'
          +'<code style="font-size:10px;color:var(--c-text-3);font-weight:400">'+esc(code)+'</code></label>';
      });
      h+='</div></div>';
    });
    h+='</div></div>';
  });
  $('#rechte-matrix').html(h);
}

// "Alle in Bereich"-Toggle
$(document).on('change','.rechte-all',function(){
  var $cb=$(this);
  var bereich=$cb.data('bereich');
  var on=$cb.prop('checked');
  $('#rechte-matrix .rechte-cb[data-bereich="'+bereich+'"]').prop('checked',on);
  updateRechteCounts();
});

// Einzel-Toggle aktualisiert Counter
$(document).on('change','.rechte-cb',function(){
  updateRechteCounts();
});

function updateRechteCounts(){
  if(!S_rechte.meta)return;
  $.each(S_rechte.meta.bereiche,function(bereich){
    var bid='rb-'+bereich.toLowerCase().replace(/[^a-z0-9]/g,'');
    var $items=$('#rechte-matrix .rechte-cb[data-bereich="'+bereich+'"]');
    var total=$items.length;
    var on=$items.filter(':checked').length;
    $('#'+bid+'-cnt').text(on+' / '+total);
    // "Alle"-Checkbox synchron halten
    var $all=$('#rechte-matrix .rechte-all[data-bereich="'+bereich+'"]');
    $all.prop('checked',on===total&&total>0);
    $all.prop('indeterminate',on>0&&on<total);
  });
}

// Vorlage anwenden
$(document).on('click','#rechte-tpl-apply',function(){
  var tpl=$('#rechte-tpl').val();
  if(!tpl){feldFehler('Bitte eine Vorlage wählen.','#rechte-tpl');return;}
  var uid=$('#rechte-uid').val();
  if(!confirm('Vorlage „'+$('#rechte-tpl option:selected').text()+'" anwenden?\n\nAlle bisherigen Rechte werden überschrieben.'))return;
  ajax('lsv07i_rechte_apply_tpl',{user_id:uid,template:tpl}).done(function(r){
    if(!r.success){toast(r.data&&r.data.message?r.data.message:'Fehler.','err');return;}
    toast(r.data.message);
    // Beide Ansichten auf den neuen Stand — die Stufen kommen vom Server.
    renderRechteModule('rechte-',r.data.stufen,r.data.rights);
    renderRechteMatrix(r.data.rights);
  });
});

/* Speichern. Geschickt wird, was die SICHTBARE Ansicht enthält — die
   andere wurde beim Umschalten mitgezogen, beide sagen also dasselbe.
   Aus den Stufen die Rechte zu rechnen ist Sache des Servers. */
$(document).on('click','#rechte-save',function(){
  var uid=$('#rechte-uid').val();
  var $b=$(this).beschaeftigt('Speichert…');
  var daten={user_id:uid};
  if($('#rechte-module').is(':visible')){
    var s=rechteStufenSammeln('rechte-');
    daten.stufen=JSON.stringify(s.stufen);
    daten.fein=JSON.stringify(s.fein);
  }else{
    daten.rights=JSON.stringify(rechteMatrixSammeln('rechte-'));
  }
  ajax('lsv07i_rechte_user_save',daten).done(function(r){
    if(!r.success){toast(r.data&&r.data.message?r.data.message:'Fehler.','err');return;}
    toast(r.data.message);
    closeModal('m-rechte');
    loadRechteUserliste();
  }).always(function(){
    $b.frei('Speichern');
  });
});

/* „Als Vorlage speichern": die Rechtelage, die gerade eingestellt ist,
   als Vorlage ablegen — so entsteht „alles, was ein Trainer hat", ohne
   sie zweimal zusammenzuklicken. */
$(document).on('click','#rechte-als-vorlage',function(){
  var name=($('#rechte-userinfo').text()||'').split('<')[0].trim();
  $('#rechte-tpl-id').val('');
  $('#rechte-tpl-name').val(name?('Wie '+name):'');
  $('#rechte-tpl-desc').val('');
  $('#m-rechte-tpl-ttl').text('Neue Vorlage aus dieser Rechtelage');
  if($('#rechte-module').is(':visible')){
    var s=rechteStufenSammeln('rechte-');
    ajax('lsv07i_rechte_vorschau',{stufen:JSON.stringify(s.stufen),fein:JSON.stringify(s.fein)})
      .done(function(r){
        if(!r||!r.success){toast('Umrechnen ging nicht.','err');return;}
        renderRechteModule('rechte-tpl-',r.data.stufen,r.data.rights);
        renderTplMatrix(r.data.rights);
        $('.rechte-tpl-ans').removeClass('on').filter('[data-ansicht="module"]').addClass('on');
        $('#rechte-tpl-module').show();$('#rechte-tpl-matrix').hide();
        openModal('m-rechte-tpl');
      });
  }else{
    var rights=rechteMatrixSammeln('rechte-');
    ajax('lsv07i_rechte_vorschau',{rights:JSON.stringify(rights)}).done(function(r){
      if(!r||!r.success){toast('Umrechnen ging nicht.','err');return;}
      renderRechteModule('rechte-tpl-',r.data.stufen,r.data.rights);
      renderTplMatrix(r.data.rights);
      $('.rechte-tpl-ans').removeClass('on').filter('[data-ansicht="module"]').addClass('on');
      $('#rechte-tpl-module').show();$('#rechte-tpl-matrix').hide();
      openModal('m-rechte-tpl');
    });
  }
});

// ─── TEMPLATE-VERWALTUNG ──────────────────────────────────────────────
// Liste der Templates rendern (built-in + custom)
function renderRechteTemplateListe(){
  var $box=$('#rechte-tpl-liste');
  if(!$box.length)return;
  if(!S_rechte.meta||!S_rechte.meta.templates){
    $box.html('<span class="i-laedt i-muted">Lade…</span>');
    return;
  }
  var tpls=S_rechte.meta.templates;
  var built=[],custom=[];
  $.each(tpls,function(id,t){
    if(t.built_in){built.push({id:id,t:t});}
    else{custom.push({id:id,t:t});}
  });

  var h='<div class="i-twrap"><table class="i-tbl">'
    +'<thead><tr><th>Name</th><th>Typ</th><th style="text-align:right">Rechte</th><th></th></tr></thead><tbody>';

  $.each(built,function(i,o){
    // System-Templates können gelöscht (= ausgeblendet) werden, aber nicht bearbeitet.
    // Ausnahme: admin_full ist geschützt, sonst kommt niemand mehr ins System.
    var delBtn=o.id==='admin_full'
      ?''
      :'<button class="i-btn i-btn-sm i-btn-r rechte-tpl-del" data-tid="'+esc(o.id)+'" data-name="'+esc(o.t.name)+'" data-builtin="1">Löschen</button>';
    h+='<tr>'
      +'<td data-label="Name"><strong>'+esc(o.t.name)+'</strong>'
      +(o.t.beschreibung?'<div style="font-size:11px;color:var(--c-text-3)">'+esc(o.t.beschreibung)+'</div>':'')
      +'</td>'
      +'<td data-label="Typ"><span class="i-bdg" style="background:rgba(255,255,255,0.10);color:#6b6e85">System</span></td>'
      +'<td data-label="Rechte" style="text-align:right">'+o.t.rights.length+'</td>'
      +'<td style="text-align:right;white-space:nowrap">'+delBtn+'</td>'
      +'</tr>';
  });
  $.each(custom,function(i,o){
    h+='<tr>'
      +'<td data-label="Name"><strong>'+esc(o.t.name)+'</strong>'
      +(o.t.beschreibung?'<div style="font-size:11px;color:var(--c-text-3)">'+esc(o.t.beschreibung)+'</div>':'')
      +'</td>'
      +'<td data-label="Typ"><span class="i-bdg i-bdg-b">Eigen</span></td>'
      +'<td data-label="Rechte" style="text-align:right">'+o.t.rights.length+'</td>'
      +'<td style="text-align:right;white-space:nowrap">'
      +'<button class="i-btn i-btn-sm rechte-tpl-edit" data-tid="'+esc(o.id)+'">Bearbeiten</button> '
      +'<button class="i-btn i-btn-sm i-btn-r rechte-tpl-del" data-tid="'+esc(o.id)+'" data-name="'+esc(o.t.name)+'">Löschen</button>'
      +'</td>'
      +'</tr>';
  });
  h+='</tbody></table></div>';
  $box.html(h);
}

// "+ Neues Template" öffnet das Modal im Anlege-Modus
$(document).on('click','#rechte-tpl-neu',function(){
  $('#rechte-tpl-id').val('');
  $('#rechte-tpl-name').val('');
  $('#rechte-tpl-desc').val('');
  $('#m-rechte-tpl-ttl').text('Neue Vorlage anlegen');
  if(!S_rechte.meta||!S_rechte.meta.bereiche){
    $('#rechte-tpl-matrix').html('<div class="i-muted" style="padding:12px">Metadaten nicht geladen — bitte einen Moment warten und erneut versuchen.</div>');
  } else {
    tplAnsichtenZeichnen([]);
  }
  openModal('m-rechte-tpl');
});

/* Beide Ansichten einer Vorlage zeichnen und die Modulansicht zeigen.
   Die Stufen kommen vom Server: Welche Stufe eine Rechteliste ergibt,
   entscheidet eine Stelle, und die liegt dort. */
function tplAnsichtenZeichnen(rights){
  renderTplMatrix(rights||[]);
  $('.rechte-tpl-ans').removeClass('on').filter('[data-ansicht="module"]').addClass('on');
  $('#rechte-tpl-module').show();$('#rechte-tpl-matrix').hide();
  ajax('lsv07i_rechte_vorschau',{rights:JSON.stringify(rights||[])}).done(function(r){
    if(!r||!r.success){
      $('#rechte-tpl-module').html('<div class="i-notice i-notice-r">Die Module konnten nicht geladen werden.</div>');
      return;
    }
    renderRechteModule('rechte-tpl-',r.data.stufen,r.data.rights);
  });
}

// "Bearbeiten" eines Custom-Templates
$(document).on('click','.rechte-tpl-edit',function(){
  var tid=$(this).data('tid');
  if(!S_rechte.meta||!S_rechte.meta.templates||!S_rechte.meta.templates[tid]){
    toast('Template nicht gefunden.','err');return;
  }
  var t=S_rechte.meta.templates[tid];
  // Custom-Templates haben db_id; aus tid 'custom_<n>' extrahieren als Fallback
  var dbId=t.db_id||(tid.indexOf('custom_')===0?parseInt(tid.substring(7),10):0);
  $('#rechte-tpl-id').val(dbId||'');
  $('#rechte-tpl-name').val(t.name||'');
  $('#rechte-tpl-desc').val(t.beschreibung||'');
  $('#m-rechte-tpl-ttl').text('Vorlage bearbeiten');
  tplAnsichtenZeichnen(t.rights||[]);
  openModal('m-rechte-tpl');
});

// "Löschen"
$(document).on('click','.rechte-tpl-del',function(){
  var tid=$(this).data('tid'),name=$(this).data('name');
  var isBuiltin=String($(this).data('builtin')||'')==='1';
  var msg=isBuiltin
    ? 'System-Template "'+name+'" wirklich entfernen?\n\nDas Template wird aus der UI ausgeblendet. Es kann später vom Entwickler wieder aktiviert werden.\n\nBenutzer, die das Template bereits angewendet haben, behalten ihre Rechte.'
    : 'Template "'+name+'" wirklich löschen?\n\nBenutzer, die das Template angewendet haben, behalten ihre aktuell gesetzten Rechte. Nur das Template selbst verschwindet.';
  if(!confirm(msg))return;
  ajax('lsv07i_rechte_tpl_delete',{template:tid}).done(function(r){
    if(!r||!r.success){
      toast((r&&r.data&&r.data.message)||'Fehler.','err');return;
    }
    toast(r.data.message||'Gelöscht.');
    // Meta neu laden, dann Liste rerendern
    S_rechte.meta=null;
    ajax('lsv07i_rechte_meta').done(function(r2){
      if(r2&&r2.success){S_rechte.meta=r2.data;renderRechteTemplateListe();}
    });
  });
});

// Matrix für Template-Modal rendern. Selbe Logik wie für User, aber ohne Bereich-Counter-Sync
function renderTplMatrix(activeRights){
  if(!S_rechte.meta||!S_rechte.meta.bereiche){
    $('#rechte-tpl-matrix').html('<div class="i-notice i-notice-r">Metadaten nicht geladen.</div>');
    return;
  }
  var active={};
  if(Array.isArray(activeRights)){
    $.each(activeRights,function(i,r){active[r]=true;});
  }
  var h='';
  $.each(S_rechte.meta.bereiche,function(bereich,gruppen){
    var totalCount=0,activeCount=0;
    $.each(gruppen,function(g,rs){$.each(rs,function(c){totalCount++;if(active[c])activeCount++;});});
    h+='<div class="i-acc'+(activeCount>0?' open':'')+'" style="margin-bottom:6px;background:rgba(255,255,255,0.06)">'
      +'<button class="i-acc-hd" type="button">'
      +'<span class="i-acc-ttl">'+esc(bereich)+'</span>'
      +'<span class="i-acc-meta">'+activeCount+' / '+totalCount+'</span>'
      +'<span class="i-acc-arr">▾</span></button>'
      +'<div class="i-acc-bd">'
      +'<div style="margin-bottom:8px;padding-bottom:8px;border-bottom:1px solid var(--c-line-soft)">'
      +'<label style="display:inline-flex;align-items:center;gap:6px;font-size:12.5px;cursor:pointer;color:var(--c-blue);font-weight:600">'
      +'<input type="checkbox" class="rechte-tpl-all" data-bereich="'+esc(bereich)+'"'
      +(activeCount===totalCount?' checked':'')+'> '
      +'Alle Rechte in „'+esc(bereich)+'"</label></div>';
    $.each(gruppen,function(gruppe,rechte){
      h+='<div style="margin-bottom:10px">'
        +'<div style="font-size:11.5px;font-weight:600;color:var(--c-text-3);text-transform:uppercase;letter-spacing:.04em;margin-bottom:4px">'+esc(gruppe)+'</div>'
        +'<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:4px 12px">';
      $.each(rechte,function(code,label){
        h+='<label style="display:flex;align-items:center;gap:8px;font-size:13px;padding:4px 6px;border-radius:6px;cursor:pointer">'
          +'<input type="checkbox" class="rechte-tpl-cb" data-code="'+esc(code)+'" data-bereich="'+esc(bereich)+'"'+(active[code]?' checked':'')+'> '
          +'<span style="flex:1">'+esc(label)+'</span></label>';
      });
      h+='</div></div>';
    });
    h+='</div></div>';
  });
  $('#rechte-tpl-matrix').html(h);
}

// "Alle in Bereich"-Toggle für Template
$(document).on('change','.rechte-tpl-all',function(){
  var b=$(this).data('bereich');
  var on=$(this).prop('checked');
  $('#rechte-tpl-matrix .rechte-tpl-cb[data-bereich="'+b+'"]').prop('checked',on);
});

// Speichern
$(document).on('click','#rechte-tpl-save',function(){
  var id=parseInt($('#rechte-tpl-id').val()||'0',10);
  var name=($('#rechte-tpl-name').val()||'').trim();
  var desc=($('#rechte-tpl-desc').val()||'').trim();
  if(!name){feldFehler('Bitte einen Namen eingeben.','#rechte-tpl-name');return;}
  /* Geschickt wird, was die sichtbare Ansicht enthält — wie beim
     Speichern eines Kontos. Beim Umschalten wurde die andere Ansicht
     mitgezogen, beide sagen also dasselbe. */
  var daten={id:id,name:name,beschreibung:desc};
  var leer;
  if($('#rechte-tpl-module').is(':visible')){
    var s=rechteStufenSammeln('rechte-tpl-');
    daten.stufen=JSON.stringify(s.stufen);
    daten.fein=JSON.stringify(s.fein);
    leer=!s.fein.length;
    $.each(s.stufen,function(k,v){ if(v!=='nichts') leer=false; });
  }else{
    var rights=rechteMatrixSammeln('rechte-tpl-');
    daten.rights=JSON.stringify(rights);
    leer=!rights.length;
  }
  if(leer){
    if(!confirm('Diese Vorlage enthält keine Rechte. Trotzdem speichern?'))return;
  }
  var $b=$(this).beschaeftigt('Speichert…');
  ajax('lsv07i_rechte_tpl_save',daten).done(function(r){
    // WordPress liefert "0" wenn Action nicht registriert
    if(r==='0'||r===0||!r){
      toast('Endpunkt nicht erreichbar. Plugin neu aktivieren oder Cache leeren.','err');
      return;
    }
    if(typeof r!=='object'){
      toast('Unerwartete Antwort: '+String(r).slice(0,100),'err');
      return;
    }
    if(!r.success){
      var msg=(r.data&&r.data.message)?r.data.message:'Speichern fehlgeschlagen.';
      toast(msg,'err');
      return;
    }
    toast(r.data.message||'Gespeichert.');
    closeModal('m-rechte-tpl');
    // Meta neu laden, dann Liste rerendern
    S_rechte.meta=null;
    ajax('lsv07i_rechte_meta').done(function(r2){
      if(r2&&r2.success){S_rechte.meta=r2.data;renderRechteTemplateListe();}
    });
  }).fail(function(xhr){
    console.error('[LSV07i] tpl_save FAIL:', xhr.status, xhr.responseText);
    toast('Server-Fehler ('+xhr.status+'): '+(xhr.responseText||xhr.statusText||'?').slice(0,200),'err');
  }).always(function(){
    $b.frei('Speichern');
  });
});

/* ══ SCHWIMMER-DATEIEN ═════════════════════════════════════════════
   Upload, Liste, Download und Löschen für Dateien pro Schwimmer.
   Berechtigung wird serverseitig geprüft (schwimmen.datei.*).        */

function loadSwDateien(sid){
  var $list=$('#msw-datei-liste');
  $list.html('<span class="i-laedt i-muted" style="font-size:12px">Lade…</span>');
  ajax('lsv07i_sw_datei_list',{schwimmer_id:sid}).done(function(r){
    if(!r||r==='0'||r===0){
      $list.html('<div class="i-notice i-notice-r" style="font-size:12px">Endpunkt nicht erreichbar.</div>');return;
    }
    if(!r.success){
      var msg=r.data&&r.data.message?r.data.message:'Fehler.';
      $list.html('<div class="i-notice i-notice-r" style="font-size:12px">'+esc(msg)+'</div>');return;
    }
    // Neues Format: {files, can}. Fallback auf altes Format.
    var files=(r.data&&r.data.files)?r.data.files:(Array.isArray(r.data)?r.data:[]);
    renderSwDateien(files);
  }).fail(function(xhr){
    $list.html('<div class="i-notice i-notice-r" style="font-size:12px">AJAX-Fehler: '+esc(errMsg(xhr))+'</div>');
  });
}

function renderSwDateien(files){
  if(!files.length){
    $('#msw-datei-liste').html('<span class="i-muted" style="font-size:12px">Noch keine Dateien.</span>');
    return;
  }
  var h='<div style="display:flex;flex-direction:column;gap:6px">';
  $.each(files,function(i,f){
    var size=Math.round(f.groesse/1024);
    var sizeStr=size>1024?(Math.round(size/1024*10)/10)+' MB':size+' kB';
    var dat=f.hochgeladen_am?de(String(f.hochgeladen_am).slice(0,10)):'';
    var icon=f.mime_type==='application/pdf'?'📄':'🖼';
    var dlUrl=LSV07I.ajax_url+'?action=lsv07i_sw_datei_download&id='+f.id+'&nonce='+encodeURIComponent(LSV07I.nonce);
    var kom=f.kommentar?'<div style="font-size:11.5px;color:var(--c-text-3);margin-top:2px">'+esc(f.kommentar)+'</div>':'';
    h+='<div style="display:flex;align-items:flex-start;gap:8px;padding:8px 10px;background:rgba(255,255,255,0.06);border:1px solid var(--c-line);border-radius:8px">'
      +'<span style="font-size:18px;flex-shrink:0">'+icon+'</span>'
      +'<div style="flex:1;min-width:0">'
      +'<a href="'+dlUrl+'" target="_blank" style="font-size:13px;font-weight:600;color:var(--c-blue);word-break:break-all">'+esc(f.dateiname)+'</a>'
      +'<div style="font-size:11px;color:var(--c-text-3);margin-top:1px">'+sizeStr+' · '+esc(dat)+' · '+esc(f.hochgeladen_von_name||'?')+'</div>'
      +kom
      +'</div>'
      +'<button type="button" class="i-btn i-btn-r i-btn-sm msw-datei-del" data-id="'+f.id+'" title="Löschen">✕</button>'
      +'</div>';
  });
  h+='</div>';
  $('#msw-datei-liste').html(h);
}

// Upload-Form öffnen
$(document).on('click','#msw-datei-add',function(){
  $('#msw-datei-form').show();
  $('#msw-datei-input').val('');
  $('#msw-datei-kommentar').val('');
});
$(document).on('click','#msw-datei-cancel',function(){
  $('#msw-datei-form').hide();
});

// Upload durchführen
$(document).on('click','#msw-datei-upload',function(){
  var sid=$('#msw-id').val();
  if(!sid){toast('Schwimmer muss erst gespeichert werden.','err');return;}
  var fileInput=document.getElementById('msw-datei-input');
  if(!fileInput.files||!fileInput.files.length){feldFehler('Bitte eine Datei wählen.',fileInput);return;}
  var file=fileInput.files[0];
  if(file.size>5*1024*1024){toast('Datei zu groß (max. 5 MB).','err');return;}

  var fd=new FormData();
  fd.append('action','lsv07i_sw_datei_upload');
  fd.append('nonce',LSV07I.nonce);
  fd.append('schwimmer_id',sid);
  fd.append('datei',file);
  fd.append('kommentar',$('#msw-datei-kommentar').val()||'');

  var $btn=$(this).beschaeftigt('Lädt hoch…');
  startLoader();
  $.ajax({
    url:LSV07I.ajax_url,
    type:'POST',
    data:fd,
    processData:false,
    contentType:false,
    timeout:30000
  }).done(function(r){
    if(!r||r==='0'){toast('Endpunkt nicht erreichbar.','err');return;}
    if(!r.success){
      var msg=r.data&&r.data.message?r.data.message:'Upload fehlgeschlagen.';
      toast(msg,'err');return;
    }
    toast(r.data.message||'Hochgeladen.');
    $('#msw-datei-form').hide();
    loadSwDateien(sid);
  }).fail(function(xhr){
    toast('Upload-Fehler: '+errMsg(xhr),'err');
  }).always(function(){
    $btn.frei('Hochladen');
    stopLoader();
  });
});

// Datei löschen
$(document).on('click','.msw-datei-del',function(){
  var id=$(this).data('id');
  if(!confirm('Diese Datei wirklich löschen?'))return;
  var sid=$('#msw-id').val();
  ajax('lsv07i_sw_datei_delete',{id:id}).done(function(r){
    if(!r.success){toast(r.data&&r.data.message?r.data.message:'Fehler.','err');return;}
    toast(r.data.message||'Gelöscht.');
    loadSwDateien(sid);
  });
});

/* ══ STAMMDATEN-ÜBERSICHT ════════════════════════════════════════ */
var S_sd={items:null,suchTimer:null};

function loadAdmStammdaten(){
  $('#sd-liste').html('<span class="i-laedt i-muted">Lade…</span>');
  ajax('lsv07i_stammdaten_list').done(function(r){
    if(!r||!r.success){
      $('#sd-liste').html('<div class="i-notice i-notice-r">'+esc((r&&r.data&&r.data.message)||'Fehler.')+'</div>');
      return;
    }
    // Der Endpunkt liefert eine Liste; kommt etwas anderes an, hier
    // auffangen statt später beim Filtern abzustürzen.
    var liste=r.data;
    if(liste && !Array.isArray(liste)) liste=liste.rows||liste.items||[];
    S_sd.items=Array.isArray(liste)?liste:[];
    renderStammdaten();
  }).fail(function(xhr){
    $('#sd-liste').html('<div class="i-notice i-notice-r">AJAX-Fehler: '+esc(errMsg(xhr))+'</div>');
  });
}

function renderStammdaten(){
  if(!Array.isArray(S_sd.items))return;
  var sparte=$('#sd-sparte').val(),typ=$('#sd-typ').val(),
      such=($('#sd-suche').val()||'').toLowerCase().trim();
  var items=S_sd.items.filter(function(i){
    if(sparte&&i.sparte!==sparte)return false;
    if(typ&&i.typ!==typ)return false;
    if(such&&i.name.toLowerCase().indexOf(such)<0&&(i.detail||'').toLowerCase().indexOf(such)<0)return false;
    return true;
  });
  if(!items.length){
    $('#sd-liste').html('<span class="i-muted">Keine Einträge gefunden.</span>');
    return;
  }
  var sparteLabel={schwimmen:'Schwimmen',triathlon:'Triathlon',fitness:'Fitness'};
  var typLabel={trainer:'Trainer',sportler:'Sportler',mannschaft:'Mannschaft'};
  var sparteBdg={schwimmen:'b',triathlon:'g',fitness:'a'};
  var h='<div style="margin-bottom:10px;font-size:12px;color:var(--c-text-3)">'+items.length+' von '+S_sd.items.length+' Einträgen</div>'
    +'<div class="i-twrap"><table class="i-tbl">'
    +'<thead><tr><th>Name</th><th>Sparte</th><th>Typ</th><th>Detail</th><th></th></tr></thead><tbody>';
  $.each(items,function(i,it){
    h+='<tr>'
      +'<td data-label="Name"><strong>'+esc(it.name)+'</strong></td>'
      +'<td data-label="Sparte">'+bdg(sparteBdg[it.sparte]||'b',sparteLabel[it.sparte]||it.sparte)+'</td>'
      +'<td data-label="Typ">'+esc(typLabel[it.typ]||it.typ)+'</td>'
      +'<td data-label="Detail">'+esc(it.detail||'')+'</td>'
      +'<td style="text-align:right"><button class="i-btn i-btn-sm sd-edit" data-panel="'+esc(it.panel)+'" data-id="'+it.id+'">Öffnen →</button></td>'
      +'</tr>';
  });
  h+='</tbody></table></div>';
  $('#sd-liste').html(h);
}

// Filter-Events
$(document).on('change','#sd-sparte, #sd-typ',renderStammdaten);
$(document).on('input','#sd-suche',function(){
  clearTimeout(S_sd.suchTimer);
  S_sd.suchTimer=setTimeout(renderStammdaten,150);
});

// "Öffnen" wechselt zum passenden Detail-Tab
$(document).on('click','.sd-edit',function(){
  var panel=$(this).data('panel');
  /* Wenn es einen Reiter dafür gibt, über den normalen Reiterweg gehen:
     Nur so wird auch die Gruppenkachel mit umgestellt (9.0.0). Von Hand
     ein Panel einzublenden liesse die Kachelreihe auf der alten Gruppe
     stehen und den eben aktivierten Reiter verborgen. */
  var $tab=$('#i-sec-a .i-tab[data-panel="'+panel+'"]').first();
  if($tab.length){ $tab.trigger('click'); return; }
  // Panels ohne eigenen Reiter (Detailansichten): direkt einblenden.
  $('#i-sec-a .i-tab').removeClass('on');
  $('#i-sec-a .i-panel').hide();
  $('#'+panel).show();
});

/* ══ LOG-ANSICHT ═════════════════════════════════════════════════ */
$('#log-laden').on('click',function(){
  var $b=$(this).beschaeftigt('Lädt…');
  skel($('#log-liste'),'rows',8);
  ajax('lsv07i_log_query',{
    search:$('#log-search').val()||'',
    bereich:$('#log-bereich').val()||'',
    von:$('#log-von').val()||'',
    bis:$('#log-bis').val()||'',
    limit:100
  }).done(function(r){
    if(!r||!r.success){
      $('#log-liste').html('<div class="i-notice i-notice-r">'+esc((r&&r.data&&r.data.message)||'Fehler.')+'</div>');
      return;
    }
    var rows=r.data.rows||[],total=r.data.total||0;
    if(!rows.length){
      $('#log-liste').html('<span class="i-muted">Keine Einträge mit diesen Filtern.</span>');
      return;
    }
    var h='<div style="margin-bottom:10px;font-size:12px;color:var(--c-text-3)">'+rows.length+' von '+total+' Einträgen (max. 100 pro Abfrage)</div>'
      +'<div class="i-twrap"><table class="i-tbl">'
      +'<thead><tr><th>Zeit</th><th>Benutzer</th><th>Aktion</th><th>Bereich</th><th>Ziel</th><th>Details</th></tr></thead><tbody>';
    $.each(rows,function(i,e){
      var zeit=e.zeitpunkt?String(e.zeitpunkt).replace('T',' ').slice(0,19):'';
      var aktBdg=e.erfolg==1?'g':'r';
      var ziel=e.ziel_name||e.ziel_id||'';
      h+='<tr>'
        +'<td data-label="Zeit" style="font-size:11.5px;color:var(--c-text-3);white-space:nowrap">'+esc(zeit)+'</td>'
        +'<td data-label="Benutzer"><strong>'+esc(e.user_name||'(System)')+'</strong></td>'
        +'<td data-label="Aktion">'+bdg(aktBdg,esc(e.aktion))+'</td>'
        +'<td data-label="Bereich">'+esc(e.bereich||'')+'</td>'
        +'<td data-label="Ziel">'+esc(ziel)+'</td>'
        +'<td data-label="Details" style="font-size:12px;color:var(--c-text-2)">'+esc(e.details||'')+'</td>'
        +'</tr>';
    });
    h+='</tbody></table></div>';
    $('#log-liste').html(h);
  }).fail(function(xhr){
    $('#log-liste').html('<div class="i-notice i-notice-r">AJAX-Fehler: '+esc(errMsg(xhr))+'</div>');
  }).always(function(){
    $b.frei('Aktualisieren');
  });
});

/* ══ SAISON-VERWALTUNG ═══════════════════════════════════════════ */
var S_saison={items:null,aktivId:0};

function loadSaisons(){
  $('#saison-liste').html('<span class="i-laedt i-muted">Lade…</span>');
  ajax('lsv07i_saison_list').done(function(r){
    if(!r||!r.success){
      $('#saison-liste').html('<div class="i-notice i-notice-r">'+esc((r&&r.data&&r.data.message)||'Fehler.')+'</div>');
      return;
    }
    S_saison.items=r.data.saisons||[];
    S_saison.aktivId=parseInt(r.data.aktiv_id||0,10);
    renderSaisons();
  }).fail(function(xhr){
    $('#saison-liste').html('<div class="i-notice i-notice-r">AJAX: '+esc(errMsg(xhr))+'</div>');
  });
}

function renderSaisons(){
  if(!S_saison.items)return;
  if(!S_saison.items.length){
    $('#saison-liste').html('<span class="i-muted">Noch keine Saison angelegt. Klicke oben auf „+ Neue Saison".</span>');
    return;
  }
  var h='<div class="i-twrap"><table class="i-tbl">'
    +'<thead><tr><th>Name</th><th>Zeitraum</th><th>Status</th><th></th></tr></thead><tbody>';
  $.each(S_saison.items,function(i,s){
    var aktiv=parseInt(s.aktiv,10)===1;
    var ende=s.ende_datum?de(s.ende_datum):'<span style="color:var(--c-text-3)">offen</span>';
    var statusBdg=aktiv
      ?'<span class="i-bdg i-bdg-g">● Aktiv</span>'
      :'<span class="i-bdg" style="background:rgba(255,255,255,0.10);color:#6b6e85">Inaktiv</span>';
    h+='<tr>'
      +'<td data-label="Name"><strong>'+esc(s.name)+'</strong></td>'
      +'<td data-label="Zeitraum">'+de(s.start_datum)+' – '+ende+'</td>'
      +'<td data-label="Status">'+statusBdg+'</td>'
      +'<td style="text-align:right;white-space:nowrap">'
      +(aktiv
        ?''
        :'<button class="i-btn i-btn-sm i-btn-p saison-akt" data-id="'+s.id+'" data-name="'+esc(s.name)+'">Aktivieren</button> ')
      +'<button class="i-btn i-btn-sm saison-edit" data-id="'+s.id+'">Bearbeiten</button> '
      +(aktiv
        ?''
        :'<button class="i-btn i-btn-sm i-btn-r saison-del" data-id="'+s.id+'" data-name="'+esc(s.name)+'">Löschen</button>')
      +'</td>'
      +'</tr>';
  });
  h+='</tbody></table></div>';
  $('#saison-liste').html(h);
}

// "+ Neue Saison" — Modal im Anlege-Modus öffnen
$(document).on('click','#saison-neu',function(){
  $('#saison-id').val('');
  $('#saison-name').val('');
  $('#saison-start').val('');
  $('#saison-ende').val('');
  $('#m-saison-ttl').text('Neue Saison anlegen');
  openModal('m-saison');
});

// Bearbeiten
$(document).on('click','.saison-edit',function(){
  var id=$(this).data('id');
  var s=null;
  $.each(S_saison.items||[],function(i,it){if(parseInt(it.id,10)===parseInt(id,10))s=it;});
  if(!s){toast('Saison nicht gefunden.','err');return;}
  $('#saison-id').val(s.id);
  $('#saison-name').val(s.name);
  $('#saison-start').val(s.start_datum);
  $('#saison-ende').val(s.ende_datum||'');
  $('#m-saison-ttl').text('Saison bearbeiten');
  openModal('m-saison');
});

// Speichern (anlegen oder aktualisieren)
$(document).on('click','#saison-save',function(){
  var id=parseInt($('#saison-id').val()||'0',10);
  var name=($('#saison-name').val()||'').trim();
  var start=$('#saison-start').val();
  var ende=$('#saison-ende').val();
  if(!name){feldFehler('Bitte einen Namen eingeben.','#saison-name');return;}
  if(!start){feldFehler('Bitte ein Start-Datum eingeben.','#saison-start');return;}
  var $b=$(this).beschaeftigt('Speichert…');
  ajax('lsv07i_saison_save',{id:id,name:name,start_datum:start,ende_datum:ende||''}).done(function(r){
    if(!r||!r.success){toast((r&&r.data&&r.data.message)||'Fehler.','err');return;}
    toast(r.data.message||'Gespeichert.');
    closeModal('m-saison');
    loadSaisons();
  }).fail(function(xhr){toast('Server-Fehler: '+errMsg(xhr),'err');})
    .always(function(){$b.frei('Speichern');});
});

// Aktivieren
$(document).on('click','.saison-akt',function(){
  var id=$(this).data('id'),name=$(this).data('name');
  if(!confirm('Saison „'+name+'" jetzt aktivieren?\n\nDie bisher aktive Saison wird inaktiv gesetzt. Alle neu angelegten Trainingszeiten werden ab sofort dieser Saison zugeordnet.\n\nAlte Trainingszeiten bleiben erhalten — die historischen Anwesenheits- und Abrechnungsdaten greifen weiterhin darauf zu.'))return;
  ajax('lsv07i_saison_activate',{id:id}).done(function(r){
    if(!r||!r.success){toast((r&&r.data&&r.data.message)||'Fehler.','err');return;}
    toast(r.data.message||'Aktiviert.');
    loadSaisons();
  });
});

// Löschen
$(document).on('click','.saison-del',function(){
  var id=$(this).data('id'),name=$(this).data('name');
  if(!confirm('Saison „'+name+'" wirklich löschen?\n\nDie zugehörigen Trainingszeiten bleiben in der DB, werden aber als „Unbekannte Saison" angezeigt. Die Anwesenheit/Abrechnung ist davon NICHT betroffen.'))return;
  ajax('lsv07i_saison_delete',{id:id}).done(function(r){
    if(!r||!r.success){toast((r&&r.data&&r.data.message)||'Fehler.','err');return;}
    toast(r.data.message||'Gelöscht.');
    loadSaisons();
  });
});

// ═══════════════════════════════════════════════════════════════════
// REFLEXIONSBÖGEN (Trainer-Dashboard)
// ═══════════════════════════════════════════════════════════════════
var Refl={
  mann:0,          // aktuell gewählte Mannschaft-ID
  saisonId:0,
  fragen:[],       // aktuelle Stammfragen
  uebersicht:[],   // Bögen der Mannschaft
  publicLink:'',   // gemeinsamer öffentlicher Link
};

// Mannschaft gewählt → laden
$(document).on('change','#refl-mann',function(){
  Refl.mann=parseInt($(this).val(),10)||0;
  if($('#refl-sub-auswertung').is(':visible')){loadReflAuswertung();}
  if(!Refl.mann){
    $('#refl-subnav,#refl-sub-uebersicht,#refl-sub-fragen,#refl-sub-auswertung').hide();
    $('#refl-empty').show();
    $('#refl-saison-info').text('');
    return;
  }
  $('#refl-empty').hide();
  $('#refl-subnav').css('display','flex');
  reflShowSub('uebersicht');
  reflLadeUebersicht();
  reflLadeFragen();
});

// Sub-Tabs
$(document).on('click','.refl-subtab',function(){
  reflShowSub($(this).data('rsub'));
  if($(this).data('rsub')==='auswertung'){loadReflAuswertung();}
});
function reflShowSub(name){
  $('.refl-subtab').removeClass('on');
  $('.refl-subtab[data-rsub="'+name+'"]').addClass('on');
  $('.refl-sub').hide();
  $('#refl-sub-'+name).show();
}

// ── Übersicht laden ────────────────────────────────────────────────
function reflLadeUebersicht(){
  if(!Refl.mann)return;
  skel($('#refl-liste'),'rows',5);
  ajax('lsv07i_refl_uebersicht',{mannschaft_id:Refl.mann}).done(function(r){
    if(!r||!r.success){$('#refl-liste').html('<span class="i-muted">'+esc((r&&r.data&&r.data.message)||'Fehler.')+'</span>');return;}
    Refl.uebersicht=r.data.uebersicht||[];
    Refl.publicLink=r.data.public_link||Refl.publicLink||"";
    Refl.saisonId=r.data.saison_id||0;
    if(!Refl.saisonId){
      $('#refl-saison-info').html('<span style="color:#b91c1c">Keine aktive Saison gesetzt. Bögen können erst erstellt werden, wenn eine Saison aktiv ist.</span>');
    } else {
      $('#refl-saison-info').text('Aktive Saison – ein Bogen pro Schwimmer.');
    }
    reflRenderUebersicht();
  });
}

function reflRenderUebersicht(){
  var list=Refl.uebersicht;
  // Aktive (offen/abgegeben) vs. archivierte Bögen trennen
  var aktiv=[], archiv=[];
  $.each(list,function(i,b){
    if(b.status==='archiviert')archiv.push(b); else aktiv.push(b);
  });
  var abgegeben=0;
  $.each(aktiv,function(i,b){if(b.status==='abgegeben')abgegeben++;});
  $('#refl-stat').text(aktiv.length
    ?(aktiv.length+' aktive Bögen · '+abgegeben+' abgegeben · '+(aktiv.length-abgegeben)+' offen'
      +(archiv.length?(' · '+archiv.length+' archiviert'):''))
    :(archiv.length?(archiv.length+' archiviert'):'Noch keine Bögen erstellt.'));

  if(!list.length){
    $('#refl-liste').html('<div class="abr-empty">Noch keine Bögen für diese Saison. Lege zuerst Stammfragen an und klicke dann auf „Bögen für Saison erstellen".</div>');
    return;
  }

  var h='';
  if(aktiv.length){
    h+='<div style="margin-bottom:10px"><button id="refl-alle-links" class="i-btn i-btn-g i-btn-sm">Alle Zugangsschlüssel &amp; Links anzeigen</button></div>';
    $.each(aktiv,function(i,b){ h+=reflRowHtml(b,false); });
  } else {
    h+='<div class="abr-empty">Keine aktiven Bögen. '+(archiv.length?'Archivierte Bögen siehe unten.':'')+'</div>';
  }

  // Archiv-Bereich (ausklappbar)
  if(archiv.length){
    h+='<div class="refl-archiv">'
      +'<button class="refl-archiv-toggle" id="refl-archiv-toggle">'
      +'<span class="refl-archiv-caret">▶</span> Archiv ('+archiv.length+')</button>'
      +'<div class="refl-archiv-body" id="refl-archiv-body" style="display:none">';
    $.each(archiv,function(i,b){ h+=reflRowHtml(b,true); });
    h+='</div></div>';
  }
  $('#refl-liste').html(h);
}

// Erzeugt eine Bogen-Zeile. archiviert=true blendet andere Aktionen ein.
function reflRowHtml(b,archiviert){
  var statusBdg;
  if(b.status==='archiviert')statusBdg='<span class="refl-status refl-status-arch">Archiviert</span>';
  else if(b.status==='abgegeben')statusBdg='<span class="refl-status refl-status-done">✓ Abgegeben</span>';
  else statusBdg='<span class="refl-status refl-status-open">Offen</span>';

  var datum='';
  if(b.status==='archiviert'&&b.archiviert_am)datum=' · archiviert '+reflDate(b.archiviert_am);
  else if(b.abgegeben_am)datum=' · '+reflDate(b.abgegeben_am);

  var acts='';
  if(archiviert){
    // Archivierte Bögen: ansehen (falls abgegeben), zurückholen, löschen
    if(b.abgegeben_am){
      acts+='<button class="i-btn i-btn-g i-btn-sm refl-ansehen" data-id="'+b.id+'">Ansehen</button> ';
    }
    acts+='<button class="i-btn i-btn-sm refl-unarch" data-id="'+b.id+'" title="Aus dem Archiv zurückholen">Zurückholen</button> '
        +'<button class="i-btn i-btn-r i-btn-sm refl-del" data-id="'+b.id+'" data-name="'+esc(b.swimmer_name)+'">Löschen</button>';
  } else {
    if(b.status==='abgegeben'){
      acts+='<button class="i-btn i-btn-g i-btn-sm refl-ansehen" data-id="'+b.id+'">Ansehen</button> '
          +'<button class="i-btn i-btn-sm refl-frei" data-id="'+b.id+'" title="Wieder für Korrekturen öffnen">Freischalten</button> ';
    }
    acts+='<button class="i-btn i-btn-sm refl-arch" data-id="'+b.id+'" title="Archivieren">Archivieren</button> '
        +'<button class="i-btn i-btn-r i-btn-sm refl-del" data-id="'+b.id+'" data-name="'+esc(b.swimmer_name)+'">Löschen</button>';
  }
  return '<div class="refl-row">'
    +'<div class="refl-row-main">'
    +'<div class="refl-row-name">'+esc(b.swimmer_name)+'</div>'
    +'<div class="refl-row-meta">'+statusBdg+datum+'</div>'
    +'</div>'
    +'<div class="refl-row-acts">'+acts+'</div>'
    +'</div>';
}

function reflDate(s){
  if(!s)return '';
  var d=new Date(s.replace(' ','T'));
  if(isNaN(d))return s;
  return ('0'+d.getDate()).slice(-2)+'.'+('0'+(d.getMonth()+1)).slice(-2)+'.'+d.getFullYear();
}

// ── Bögen erstellen ────────────────────────────────────────────────
$(document).on('click','#refl-erstellen',function(){
  if(!Refl.mann)return;
  if(!Refl.saisonId){toast('Keine aktive Saison gesetzt.','err');return;}
  if(!Refl.fragen.length){
    toast('Bitte zuerst Stammfragen anlegen.','err');
    reflShowSub('fragen');
    return;
  }
  if(!confirm('Für alle Schwimmer dieser Mannschaft einen Bogen erstellen?\n\nSchwimmer, die in dieser Saison schon einen Bogen haben, werden übersprungen.\n\nWICHTIG: Die Zugangsschlüssel werden NUR EINMAL angezeigt und können danach aus Sicherheitsgründen nicht erneut abgerufen werden.'))return;
  var $b=$(this).beschaeftigt('Erstellt…');
  ajax('lsv07i_refl_boegen_erstellen',{mannschaft_id:Refl.mann}).done(function(r){
    if(!r||!r.success){toast((r&&r.data&&r.data.message)||'Fehler.','err');return;}
    Refl.uebersicht=r.data.uebersicht||[];
    Refl.publicLink=r.data.public_link||Refl.publicLink||"";
    reflRenderUebersicht();
    var msg=r.data.erstellt+' Bögen erstellt';
    if(r.data.uebersprungen>0)msg+=', '+r.data.uebersprungen+' bereits vorhanden';
    toast(msg+'.');
    // Einmalige Schlüssel-Anzeige (Klartext kommt nur jetzt vom Server)
    if(r.data.erstellt>0 && r.data.schluessel && r.data.schluessel.length){
      reflZeigeNeueSchluessel(r.data.schluessel, r.data.ohne_geburtsdatum||[]);
    }
  }).always(function(){$b.frei('Bögen für Saison erstellen');});
});

// ── Einmalige Anzeige der frisch erzeugten Schlüssel ───────────────
function reflZeigeNeueSchluessel(schluessel,ohneGeb){
  var link=Refl.publicLink||'';
  var h='<div class="refl-error" style="background:rgba(217,119,6,0.20);border-color:#b45309;color:#b45309">'
       +'<strong>Wichtig:</strong> Diese Zugangsschlüssel werden <u>nur jetzt</u> angezeigt. '
       +'Notiere oder verteile sie sofort — sie können danach nicht mehr abgerufen werden. '
       +'Verlorene Schlüssel müssen neu erstellt werden.</div>';
  // Warnung: Schwimmer ohne Geburtsdatum können sich nicht einloggen
  if(ohneGeb && ohneGeb.length){
    h+='<div class="refl-error" style="margin-top:8px">'
      +'<strong>Achtung:</strong> Für folgende Schwimmer ist <u>kein Geburtsdatum</u> hinterlegt. '
      +'Sie können sich erst einloggen, wenn das Geburtsdatum in den Stammdaten ergänzt wurde: '
      +'<strong>'+ohneGeb.map(function(n){return esc(n);}).join(', ')+'</strong>.</div>';
  }
  h+='<p class="i-lbl-hint">Es gibt <strong>einen gemeinsamen Link</strong> für alle Schwimmer. '
    +'Jeder gibt dort seinen persönlichen Schlüssel <strong>und sein Geburtsdatum</strong> ein. '
    +'Der Link enthält keinen Namen.</p>';
  h+='<div class="refl-link-card" style="border-color:#5b94ff;background:rgba(91,148,255,0.08)">'
    +'<div class="refl-link-name">Gemeinsamer Link (für alle)</div>'
    +'<div class="refl-link-url"><input type="text" readonly value="'+esc(link)+'" onclick="this.select()"></div>'
    +'<button class="i-btn i-btn-p i-btn-sm refl-copy-link" data-link="'+esc(link)+'">Link kopieren</button>'
    +'</div>';
  h+='<div style="margin:14px 0 4px;display:flex;justify-content:space-between;align-items:center">'
    +'<strong style="font-size:13px;color:#6b6e85;text-transform:uppercase;letter-spacing:.04em">Schlüssel pro Schwimmer</strong>'
    +'<button class="i-btn i-btn-g i-btn-sm refl-copy-alle" id="refl-copy-alle">Alle kopieren</button>'
    +'</div>';
  var alleText='Reflexionsbogen-Link: '+link+'\n(Beim Öffnen Schlüssel UND Geburtsdatum eingeben)\n\n';
  $.each(schluessel,function(i,s){
    var gebWarn=s.kein_geburtsdatum?' <span class="refl-key-warn" title="Kein Geburtsdatum hinterlegt — Login nicht möglich">⚠ kein Geb.-Datum</span>':'';
    h+='<div class="refl-key-row">'
      +'<span class="refl-key-name">'+esc(s.swimmer_name)+gebWarn+'</span>'
      +'<span class="refl-key-code">'+esc(s.schluessel)+'</span>'
      +'<button class="i-btn i-btn-g i-btn-sm refl-copy-key" data-name="'+esc(s.swimmer_name)+'" data-key="'+esc(s.schluessel)+'" data-link="'+esc(link)+'">Kopieren</button>'
      +'</div>';
    alleText+=s.swimmer_name+': '+s.schluessel+'\n';
  });
  $('#m-refl-links-body').html(h);
  $('#refl-copy-alle').data('text',alleText);
  openModal('m-refl-links');
}

$(document).on('click','#refl-copy-alle',function(){
  reflCopy($(this).data('text'),'Alle Schlüssel kopiert.');
});

// ── Später: nur noch der gemeinsame Link (Schlüssel sind weg) ──────
$(document).on('click','#refl-alle-links',reflZeigeLinks);
function reflZeigeLinks(){
  var link=Refl.publicLink||'';
  var h='<p class="i-lbl-hint">Es gibt <strong>einen gemeinsamen Link</strong> für alle Schwimmer. '
       +'Jeder Schwimmer gibt auf der Seite seinen persönlichen Zugangsschlüssel ein.</p>';
  h+='<div class="refl-link-card" style="border-color:#5b94ff;background:rgba(91,148,255,0.08)">'
    +'<div class="refl-link-name">Gemeinsamer Link (für alle)</div>'
    +'<div class="refl-link-url"><input type="text" readonly value="'+esc(link)+'" onclick="this.select()"></div>'
    +'<button class="i-btn i-btn-p i-btn-sm refl-copy-link" data-link="'+esc(link)+'">Link kopieren</button>'
    +'</div>';
  h+='<div class="refl-error" style="margin-top:14px;background:rgba(255,255,255,0.06);border-color:#e2e8f0;color:#6b6e85">'
    +'Die persönlichen Zugangsschlüssel wurden aus Sicherheitsgründen nur einmal direkt nach dem Erstellen angezeigt '
    +'und sind nicht erneut abrufbar. Hat ein Schwimmer seinen Schlüssel verloren, lösche seinen Bogen und erstelle ihn neu.</div>';
  $('#m-refl-links-body').html(h);
  openModal('m-refl-links');
}

// Nur den gemeinsamen Link kopieren
$(document).on('click','.refl-copy-link',function(){
  reflCopy($(this).data('link'),'Link kopiert.');
});

// Schlüssel + Link für einen Schwimmer kopieren
$(document).on('click','.refl-copy-key',function(){
  var link=$(this).data('link'), key=$(this).data('key');
  var txt='Reflexionsbogen: '+link+'\nDein Zugangsschlüssel: '+key;
  reflCopy(txt,'Link + Schlüssel kopiert.');
});

function reflCopy(txt,okMsg){
  if(navigator.clipboard&&navigator.clipboard.writeText){
    navigator.clipboard.writeText(txt).then(function(){toast(okMsg);});
  } else {
    var ta=document.createElement('textarea');ta.value=txt;document.body.appendChild(ta);ta.select();
    try{document.execCommand('copy');toast(okMsg);}catch(e){toast('Kopieren nicht möglich.','err');}
    document.body.removeChild(ta);
  }
}

// ── Bogen ansehen ──────────────────────────────────────────────────
$(document).on('click','.refl-ansehen',function(){
  var id=$(this).data('id');
  ajax('lsv07i_refl_bogen_ansehen',{bogen_id:id}).done(function(r){
    if(!r||!r.success){toast((r&&r.data&&r.data.message)||'Fehler.','err');return;}
    var b=r.data.bogen||{}, antw=r.data.antworten||[];
    $('#m-refl-bogen-title').text('Bogen: '+(b.swimmer_name||''));
    var h='';
    var fragen=antw.filter(function(a){return a.typ==='frage';});
    var zeiten=antw.filter(function(a){return a.typ==='zeit';});
    if(fragen.length){
      h+='<h4 style="margin:0 0 10px">Fragen</h4>';
      $.each(fragen,function(i,a){
        h+='<div class="refl-view-q"><div class="refl-view-q-frage">'+esc(a.frage_text||'')+'</div>'
          +'<div class="refl-view-q-antwort">'+(a.antwort_text?esc(a.antwort_text).replace(/\n/g,'<br>'):'<span class="i-muted">— keine Antwort —</span>')+'</div></div>';
      });
    }
    if(zeiten.length){
      h+='<h4 style="margin:18px 0 10px">Bestzeiten &amp; Wunschzeiten</h4>';
      h+='<div class="refl-view-times"><div class="refl-view-times-head"><span>Strecke</span><span>Aktuell</span><span>Wunsch</span></div>';
      var sn=(window.LSV07I&&LSV07I.strecken)||{};
      $.each(zeiten,function(i,a){
        h+='<div class="refl-view-times-row"><span>'+esc(sn[a.strecke]||a.strecke)+'</span>'
          +'<span>'+esc(a.zeit_aktuell||'–')+'</span>'
          +'<span class="refl-wunsch-val">'+(a.wunschzeit?esc(a.wunschzeit):'<span class="i-muted">–</span>')+'</span></div>';
      });
      h+='</div>';
    }
    if(!fragen.length&&!zeiten.length)h='<p class="i-muted">Keine Antworten erfasst.</p>';
    $('#m-refl-bogen-body').html(h);
    openModal('m-refl-bogen');
  });
});

// ── Freischalten ───────────────────────────────────────────────────
$(document).on('click','.refl-frei',function(){
  var id=$(this).data('id');
  if(!confirm('Bogen wieder freischalten? Der Schwimmer kann dann erneut bearbeiten und absenden.'))return;
  ajax('lsv07i_refl_freischalten',{bogen_id:id}).done(function(r){
    if(!r||!r.success){toast((r&&r.data&&r.data.message)||'Fehler.','err');return;}
    toast('Freigeschaltet.');
    schrittWeiter('Freigeschaltet');
    reflLadeUebersicht();
  });
});

// ── Löschen ────────────────────────────────────────────────────────
$(document).on('click','.refl-del',function(){
  var id=$(this).data('id'), name=$(this).data('name');
  if(!confirm('Bogen von „'+name+'" löschen? Alle Antworten gehen verloren.'))return;
  ajax('lsv07i_refl_bogen_loeschen',{bogen_id:id}).done(function(r){
    if(!r||!r.success){toast((r&&r.data&&r.data.message)||'Fehler.','err');return;}
    toast('Gelöscht.');
    reflLadeUebersicht();
  });
});

// ── Archivieren ────────────────────────────────────────────────────
$(document).on('click','.refl-arch',function(){
  var id=$(this).data('id');
  ajax('lsv07i_refl_bogen_archivieren',{bogen_id:id,on:1}).done(function(r){
    if(!r||!r.success){toast((r&&r.data&&r.data.message)||'Fehler.','err');return;}
    toast('Archiviert.');
    reflLadeUebersicht();
  });
});

// ── Aus Archiv zurückholen ─────────────────────────────────────────
$(document).on('click','.refl-unarch',function(){
  var id=$(this).data('id');
  ajax('lsv07i_refl_bogen_archivieren',{bogen_id:id,on:0}).done(function(r){
    if(!r||!r.success){toast((r&&r.data&&r.data.message)||'Fehler.','err');return;}
    toast('Zurückgeholt.');
    reflLadeUebersicht();
  });
});

// ── Archiv-Bereich auf-/zuklappen ──────────────────────────────────
$(document).on('click','#refl-archiv-toggle',function(){
  var $body=$('#refl-archiv-body');
  var $caret=$(this).find('.refl-archiv-caret');
  if($body.is(':visible')){$body.slideUp(150);$caret.text('▶');}
  else{$body.slideDown(150);$caret.text('▼');}
});

// ── Stammfragen ────────────────────────────────────────────────────
function reflLadeFragen(){
  if(!Refl.mann)return;
  ajax('lsv07i_refl_fragen_get',{mannschaft_id:Refl.mann}).done(function(r){
    if(!r||!r.success)return;
    Refl.fragen=r.data.fragen||[];
    reflRenderFragen();
  });
}

function reflRenderFragen(){
  var h='';
  if(!Refl.fragen.length){
    h='<div class="abr-empty" style="margin-bottom:8px">Noch keine Fragen. Füge mit dem Button unten welche hinzu.</div>';
  } else {
    $.each(Refl.fragen,function(i,f){
      h+='<div class="refl-frage-item">'
        +'<span class="refl-frage-num">'+(i+1)+'.</span>'
        +'<input type="text" class="i-ctl refl-frage-input" value="'+esc(f.frage||'')+'" placeholder="Frage eingeben…">'
        +'<button class="i-btn i-btn-r i-btn-sm refl-frage-del" title="Entfernen">×</button>'
        +'</div>';
    });
  }
  $('#refl-fragen-liste').html(h);
}

$(document).on('click','#refl-frage-add',function(){
  Refl.fragen.push({frage:'',id:0});
  reflRenderFragen();
  // Fokus auf das neue Feld
  $('#refl-fragen-liste .refl-frage-input').last().focus();
});

$(document).on('click','.refl-frage-del',function(){
  var idx=$(this).closest('.refl-frage-item').index();
  // aktuelle Inputs einlesen bevor wir neu rendern
  reflSammleFragen();
  Refl.fragen.splice(idx,1);
  reflRenderFragen();
});

function reflSammleFragen(){
  var arr=[];
  $('#refl-fragen-liste .refl-frage-input').each(function(){
    arr.push({frage:$(this).val(),id:0});
  });
  Refl.fragen=arr;
}

$(document).on('click','#refl-fragen-save',function(){
  reflSammleFragen();
  var clean=Refl.fragen.filter(function(f){return (f.frage||'').trim()!=='';});
  if(!clean.length){toast('Bitte mindestens eine Frage eingeben.','err');return;}
  var $b=$(this).beschaeftigt('Speichert…');
  ajax('lsv07i_refl_fragen_save',{mannschaft_id:Refl.mann,fragen:JSON.stringify(clean)}).done(function(r){
    if(!r||!r.success){toast((r&&r.data&&r.data.message)||'Fehler.','err');return;}
    Refl.fragen=r.data.fragen||[];
    reflRenderFragen();
    toast('Fragen gespeichert.');
  }).always(function(){$b.frei('Fragen speichern');});
});

/* ══ TICKETS ════════════════════════════════════════════════════════
   Eigenständiger Bereich. Eingeloggte Nutzer sehen standardmäßig nur
   ihre eigenen Tickets; Bearbeiter (TICKETS_READ_ALL) sehen alle.
   ════════════════════════════════════════════════════════════════════ */
var TK = {
  rows: [],
  sieht_alle: false,
  current: null,    // aktuell geöffnetes Ticket-Detail
  pendingAnhaenge: [],   // beim Erstellen: noch nicht gebundene Anhang-IDs
  pendingDetail:   [],   // beim Antworten: noch nicht gebundene Anhang-IDs
};

function tkFmtDT(s){
  if(!s)return '';
  // MySQL-Format "YYYY-MM-DD HH:MM:SS" → "DD.MM.YYYY, HH:MM"
  var m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
  if(!m)return s;
  return m[3]+'.'+m[2]+'.'+m[1]+', '+m[4]+':'+m[5];
}

function tkStatusBdg(status, label){
  var farben = {
    'offen':       'background:rgba(91,148,255,0.20);color:#2a5fd0',
    'in_arbeit':   'background:rgba(217,119,6,0.20);color:#b45309',
    'wartet':      'background:rgba(165,90,255,0.22);color:#7c3aed',
    'erledigt':    'background:rgba(22,163,74,0.22);color:#15803d',
    'geschlossen': 'background:rgba(255,255,255,0.12);color:#3d4060',
  };
  return '<span class="i-bdg" style="'+(farben[status]||'background:rgba(255,255,255,0.1)')+'">'+esc(label||status)+'</span>';
}

function tkPrioBdg(p, label){
  var farben = {
    'niedrig':  'background:rgba(255,255,255,0.06);color:#6b6e85',
    'normal':   'background:rgba(91,148,255,0.20);color:#2a5fd0',
    'hoch':     'background:rgba(217,119,6,0.22);color:#b45309',
    'dringend': 'background:rgba(220,38,38,0.22);color:#b91c1c',
  };
  return '<span class="i-bdg" style="'+(farben[p]||'background:rgba(255,255,255,0.1)')+'">'+esc(label||p)+'</span>';
}

function loadTickets(){
  var status = $('#tk-status-filter').val() || '';
  $('#tk-liste').html('<div class="i-laedt i-spin">Wird geladen…</div>');
  ajax('lsv07i_tickets_list',{status:status}).done(function(r){
    if(!r||!r.success){
      $('#tk-liste').html('<div class="i-notice i-notice-r">'+esc((r&&r.data&&r.data.message)||'Fehler.')+'</div>');
      return;
    }
    TK.rows = r.data.tickets || [];
    TK.sieht_alle = !!r.data.sieht_alle;
    renderTickets();
  }).fail(function(xhr){
    /* Der Grund, nicht „Verbindungsfehler": Ein 403 ist keine
       Verbindung, die fehlt, und wer das liest, sucht am falschen Ort. */
    $('#tk-liste').html('<div class="i-notice i-notice-r">'+esc(errMsg(xhr))+'</div>');
  });
}

function renderTickets(){
  var info = TK.sieht_alle
    ? 'Du siehst alle Tickets (Bearbeiter-Rechte).'
    : 'Du siehst hier nur Tickets, die du selbst erstellt hast.';
  $('#tk-info').text(info);

  if(!TK.rows.length){
    $('#tk-liste').html('<div class="i-muted" style="padding:20px;text-align:center">Keine Tickets vorhanden. Erstelle dein erstes Ticket mit „+ Neues Ticket".</div>');
    return;
  }

  /* Nummer UND Titel stehen zusammen in der ersten Spalte.
     Auf dem Handy zeigt eine Tabellenzeile nur ihre erste Zelle (der Rest
     klappt auf Tippen auf). Stand dort allein die Nummer, war die Liste
     "#7, #8" und damit unbrauchbar — man sah nicht, worum es geht. Bei
     Tickets öffnet ein Tipp zudem die Detailansicht, sodass nicht einmal
     das Aufklappen half.
     Jede weitere Zelle trägt data-label: daraus baut das Mobil-Layout die
     Beschriftung links neben dem Wert. Ohne das standen die Werte
     rechtsbündig ohne jede Erklärung da. */
  var h = '<div class="i-twrap"><table class="i-tbl tk-tbl">'
        + '<thead><tr><th>Ticket</th><th>Kategorie</th><th>Status</th><th>Priorität</th>'
        + (TK.sieht_alle ? '<th>Ersteller</th>' : '')
        + '<th>Letzte Änderung</th><th></th></tr></thead><tbody>';

  $.each(TK.rows, function(i, t){
    h += '<tr class="tk-row" data-id="'+t.id+'" style="cursor:pointer">'
      + '<td data-label="Ticket">'
      +   '<span style="font-family:ui-monospace,monospace;color:#6b6e85">#'+esc(t.nummer)+'</span> '
      +   '<strong>'+esc(t.titel)+'</strong>'
      +   (t.anzahl_kommentare > 0 ? ' <span class="i-muted" style="font-size:11px">💬 '+t.anzahl_kommentare+'</span>' : '')
      + '</td>'
      + '<td data-label="Kategorie">'+esc(t.kategorie_label)+'</td>'
      + '<td data-label="Status">'+tkStatusBdg(t.status, t.status_label)+'</td>'
      + '<td data-label="Priorität">'+tkPrioBdg(t.prioritaet, t.prioritaet_label)+'</td>'
      + (TK.sieht_alle ? '<td data-label="Ersteller">'+esc(t.ersteller_name)+'</td>' : '')
      + '<td data-label="Letzte Änderung" style="white-space:nowrap;font-size:11px">'+tkFmtDT(t.aktualisiert_am)+'</td>'
      + '<td data-label=""><button class="i-btn i-btn-sm i-btn-g">Öffnen</button></td>'
      + '</tr>';
  });
  h += '</tbody></table></div>';
  $('#tk-liste').html(h);
}

// Filter ändert
$(document).on('change','#tk-status-filter',function(){loadTickets();});

// Klick auf Ticket-Zeile → Detail öffnen
$(document).on('click','.tk-row',function(){
  var id = $(this).data('id');
  openTicketDetail(id);
});

// ── Neues Ticket ──────────────────────────────────────────────────
$(document).on('click','#tk-neu-btn',function(){
  $('#tk-neu-titel').val('');
  $('#tk-neu-kategorie').val('frage');
  $('#tk-neu-prioritaet').val('normal');
  $('#tk-neu-text').val('');
  $('#tk-neu-anhaenge').empty();
  TK.pendingAnhaenge = [];
  openModal('m-tk-neu');
});

// Anhang hochladen — beim Erstellen
$(document).on('change','#tk-neu-file',function(){
  var files = this.files;
  if(!files || !files.length) return;
  for(var i=0; i<files.length; i++) tkUploadDatei(files[i], 'neu');
  $(this).val('');
});

// Anhang hochladen — im Detail
$(document).on('change','#tk-detail-file',function(){
  var files = this.files;
  if(!files || !files.length) return;
  for(var i=0; i<files.length; i++) tkUploadDatei(files[i], 'detail');
  $(this).val('');
});

function tkUploadDatei(file, ziel){
  var fd = new FormData();
  fd.append('action','lsv07i_tickets_upload');
  fd.append('nonce', LSV07I.nonce);
  fd.append('datei', file);
  var $target = (ziel==='neu') ? $('#tk-neu-anhaenge') : $('#tk-detail-anhaenge-pending');
  var placeholderId = 'tk-up-'+Math.random().toString(36).slice(2,9);
  $target.append('<div id="'+placeholderId+'" class="tk-anhang-pending"><span class="i-muted">📎 '+esc(file.name)+' wird hochgeladen…</span></div>');
  $.ajax({url:LSV07I.ajax_url, type:'POST', data:fd, processData:false, contentType:false, timeout:30000}).done(function(r){
    if(!r || !r.success){
      toast((r && r.data && r.data.message)||'Upload fehlgeschlagen.','err');
      $('#'+placeholderId).remove();
      return;
    }
    var a = r.data;
    if(ziel==='neu') TK.pendingAnhaenge.push(a.id);
    else             TK.pendingDetail.push(a.id);
    $('#'+placeholderId).html(
      '<span class="tk-anhang-chip">'
      +(a.ist_bild?'🖼️':'📄')+' '+esc(a.dateiname)+' '
      +'<a href="#" class="tk-anhang-remove" data-id="'+a.id+'" data-ziel="'+ziel+'" style="color:#b91c1c;text-decoration:none">×</a>'
      +'</span>'
    );
  }).fail(function(xhr){
    toast('Upload-Fehler: '+errMsg(xhr),'err');
    $('#'+placeholderId).remove();
  });
}

$(document).on('click','.tk-anhang-remove',function(e){
  e.preventDefault();
  var id = parseInt($(this).data('id'),10);
  var ziel = $(this).data('ziel');
  if(ziel==='neu')    TK.pendingAnhaenge = TK.pendingAnhaenge.filter(function(x){return x!==id;});
  else                TK.pendingDetail   = TK.pendingDetail.filter(function(x){return x!==id;});
  $(this).closest('.tk-anhang-pending').remove();
});

// Ticket erstellen
$(document).on('click','#tk-neu-save',function(){
  var titel = $('#tk-neu-titel').val().trim();
  if(!titel){ feldFehler('Titel ist Pflicht.','#tk-neu-titel'); return; }
  var data = {
    titel: titel,
    kategorie: $('#tk-neu-kategorie').val(),
    prioritaet: $('#tk-neu-prioritaet').val(),
    beschreibung: $('#tk-neu-text').val(),
  };
  if(TK.pendingAnhaenge.length){
    $.each(TK.pendingAnhaenge, function(i,id){ data['anhang_ids['+i+']']=id; });
  }
  var $b = $(this).beschaeftigt('…');
  ajax('lsv07i_tickets_create', data).done(function(r){
    if(!r.success){ toast(r.data&&r.data.message||'Fehler.','err'); return; }
    toast('Ticket #'+r.data.nummer+' erstellt.');
    schrittWeiter('Ticket #'+r.data.nummer+' erstellt');
    closeModal('m-tk-neu');
    TK.pendingAnhaenge = [];
    loadTickets();
    // direkt das neue Ticket öffnen
    openTicketDetail(r.data.id);
  }).fail(function(xhr){ toast(errMsg(xhr),'err'); })
    .always(function(){ $b.frei('Ticket erstellen'); });
});

// ── Ticket-Detail öffnen ──────────────────────────────────────────
function openTicketDetail(id){
  TK.pendingDetail = [];
  $('#tk-detail-anhaenge-pending').empty();
  $('#tk-detail-text').val('');
  $('#tk-detail-meta').html('<div class="i-laedt i-spin">Wird geladen…</div>');
  $('#tk-detail-verlauf').empty();
  $('#m-tk-detail-title').text('Ticket');
  $('#tk-detail-loeschen').hide();
  openModal('m-tk-detail');

  ajax('lsv07i_tickets_get',{id:id}).done(function(r){
    if(!r.success){
      $('#tk-detail-meta').html('<div class="i-notice i-notice-r">'+esc(r.data.message||'Fehler.')+'</div>');
      return;
    }
    TK.current = r.data;
    renderTicketDetail();
  });
}

function renderTicketDetail(){
  var d = TK.current;
  if(!d) return;
  var t = d.ticket, r = d.rechte || {};
  if(!t){ toast('Ticket konnte nicht geladen werden.','err'); return; }
  $('#m-tk-detail-title').text('#'+t.nummer+' — '+t.titel);

  // Meta-Block (Status, Kategorie, Priorität, Ersteller, Zuweisung)
  var stati = d.stati || {};
  var statusSelect = r.kann_status
    ? ('<select id="tk-detail-status-sel" class="i-ctl i-ctl-sm" style="width:auto">'
        + Object.keys(stati).map(function(k){
            return '<option value="'+k+'"'+(t.status===k?' selected':'')+'>'+esc(stati[k])+'</option>';
          }).join('')
       +'</select>')
    : tkStatusBdg(t.status, t.status_label);

  var zuweisenBlock = '';
  if(r.kann_zuweisen){
    var opts = '<option value="0">— niemand —</option>';
    (d.users_for_assign||[]).forEach(function(u){
      opts += '<option value="'+u.id+'"'+(t.zugewiesen_an===u.id?' selected':'')+'>'+esc(u.label)+'</option>';
    });
    zuweisenBlock = '<div><strong>Zugewiesen an:</strong> <select id="tk-detail-zuweisen-sel" class="i-ctl i-ctl-sm" style="width:auto">'+opts+'</select></div>';
  } else if(t.zugewiesen_an_name){
    zuweisenBlock = '<div><strong>Zugewiesen an:</strong> '+esc(t.zugewiesen_an_name)+'</div>';
  }

  $('#tk-detail-meta').html(
    '<div class="tk-meta-grid">'
    + '<div><strong>Status:</strong> '+statusSelect+'</div>'
    + '<div><strong>Kategorie:</strong> '+esc(t.kategorie_label)+'</div>'
    + '<div><strong>Priorität:</strong> '+tkPrioBdg(t.prioritaet, t.prioritaet_label)+'</div>'
    + '<div><strong>Erstellt von:</strong> '+esc(t.ersteller_name)+' am '+tkFmtDT(t.erstellt_am)+'</div>'
    + zuweisenBlock
    + '</div>'
  );

  // Verlauf rendern
  renderTicketVerlauf(d.kommentare || []);

  // Eingabe-Bereich nur wenn berechtigt
  if(r.kann_kommentar){
    $('#tk-detail-input-wrap').show();
  } else {
    $('#tk-detail-input-wrap').hide();
  }

  // Lösch-Button
  if(r.kann_loeschen){
    $('#tk-detail-loeschen').show().data('id', t.id);
  } else {
    $('#tk-detail-loeschen').hide();
  }
}

function renderTicketVerlauf(komms){
  if(!komms.length){
    $('#tk-detail-verlauf').html('<div class="i-muted" style="padding:10px;text-align:center">Keine Nachrichten.</div>');
    return;
  }
  var h = '';
  komms.forEach(function(k){
    if(k.ist_system_event){
      h += '<div class="tk-event"><span class="tk-event-text">'+esc(k.text)+'</span> · <span class="tk-event-meta">'+esc(k.autor_name)+', '+tkFmtDT(k.erstellt_am)+'</span></div>';
      return;
    }
    var anhaengeHtml = '';
    (k.anhaenge||[]).forEach(function(a){
      if(a.ist_bild){
        anhaengeHtml += '<div class="tk-anh-bild"><a href="'+esc(a.dl_url)+'" target="_blank" rel="noopener"><img src="'+esc(a.dl_url)+'" alt="'+esc(a.dateiname)+'" loading="lazy"></a></div>';
      } else {
        anhaengeHtml += '<div class="tk-anh-datei"><a href="'+esc(a.dl_url)+'" target="_blank" rel="noopener">📄 '+esc(a.dateiname)+'</a> <span class="i-muted">('+tkFmtBytes(a.groesse)+')</span></div>';
      }
    });
    h += '<div class="tk-msg">'
      + '<div class="tk-msg-hd"><strong>'+esc(k.autor_name)+'</strong> <span class="i-muted">'+tkFmtDT(k.erstellt_am)+'</span></div>'
      /* Als TEXT ausgeben. Vorher ging der gespeicherte Ticket-Text als HTML
         in die Seite — jeder Nutzer konnte damit Markup bei den Bearbeitern
         einschleusen. */
      + '<div class="tk-msg-bd">'+esc(k.text).replace(/\n/g,'<br>')+'</div>'
      + (anhaengeHtml ? '<div class="tk-msg-anhaenge">'+anhaengeHtml+'</div>' : '')
      + '</div>';
  });
  $('#tk-detail-verlauf').html(h);
  // Auto-scroll ans Ende
  var el = document.getElementById('tk-detail-verlauf');
  if(el) el.scrollTop = el.scrollHeight;
}

function tkFmtBytes(b){
  if(!b) return '0 B';
  if(b<1024) return b+' B';
  if(b<1024*1024) return (b/1024).toFixed(1)+' KB';
  return (b/1024/1024).toFixed(1)+' MB';
}

// Status ändern
$(document).on('change','#tk-detail-status-sel',function(){
  if(!TK.current) return;
  var status = $(this).val();
  ajax('lsv07i_tickets_status',{ticket_id:TK.current.ticket.id, status:status}).done(function(r){
    if(!r.success){ toast(r.data&&r.data.message||'Fehler.','err'); return; }
    toast('Status geändert.');
    openTicketDetail(TK.current.ticket.id);  // neu laden, damit System-Event erscheint
    loadTickets();
  });
});

// Zuweisung ändern
$(document).on('change','#tk-detail-zuweisen-sel',function(){
  if(!TK.current) return;
  var uid = parseInt($(this).val(),10)||0;
  ajax('lsv07i_tickets_assign',{ticket_id:TK.current.ticket.id, zugewiesen_an:uid}).done(function(r){
    if(!r.success){ toast(r.data&&r.data.message||'Fehler.','err'); return; }
    toast('Zuweisung geändert.');
    openTicketDetail(TK.current.ticket.id);
    loadTickets();
  });
});

// Kommentar senden
$(document).on('click','#tk-detail-senden',function(){
  if(!TK.current) return;
  var text = $('#tk-detail-text').val().trim();
  if(!text && !TK.pendingDetail.length){
    toast('Bitte Text oder Anhang.','err'); return;
  }
  var data = { ticket_id: TK.current.ticket.id, text: $('#tk-detail-text').val() };
  if(TK.pendingDetail.length){
    $.each(TK.pendingDetail, function(i,id){ data['anhang_ids['+i+']']=id; });
  }
  var $b = $(this).beschaeftigt('…');
  ajax('lsv07i_tickets_comment', data).done(function(r){
    if(!r.success){ toast(r.data&&r.data.message||'Fehler.','err'); return; }
    $('#tk-detail-text').val('');
    $('#tk-detail-anhaenge-pending').empty();
    TK.pendingDetail = [];
    openTicketDetail(TK.current.ticket.id);
    loadTickets();
  }).fail(function(xhr){ toast(errMsg(xhr),'err'); })
    .always(function(){ $b.frei('Senden'); });
});

// Strg+Enter im Textfeld sendet
$(document).on('keydown','#tk-detail-text',function(e){
  if((e.ctrlKey||e.metaKey) && e.key==='Enter'){
    $('#tk-detail-senden').trigger('click');
  }
});

// Ticket löschen
$(document).on('click','#tk-detail-loeschen',function(){
  if(!TK.current) return;
  if(!confirm('Dieses Ticket wirklich löschen? Verlauf und Anhänge gehen unwiderruflich verloren.')) return;
  ajax('lsv07i_tickets_delete',{ticket_id:TK.current.ticket.id}).done(function(r){
    if(!r.success){ toast(r.data&&r.data.message||'Fehler.','err'); return; }
    toast('Ticket gelöscht.');
    closeModal('m-tk-detail');
    TK.current = null;
    loadTickets();
  });
});

/* ══ KOSTEN NACH MANNSCHAFT (Jahresübersicht-Zusatz) ═══════════════ */
function renderKostenMannschaft(d){
  var ms=d.mannschaften||[];
  var h='<div class="i-card" id="kw-kosten-mann" style="margin-top:16px"><div class="i-card-hd">Kosten nach Mannschaft '+d.jahr+' <span class="i-hint">(Training + Vorbereitung, nur genehmigte Abrechnungen)</span></div><div class="i-card-bd">';
  if(!ms.length){
    h+='<span class="i-muted">Keine genehmigten Abrechnungen für '+d.jahr+'.</span>';
  }else{
    var qs=['Q1','Q2','Q3','Q4'],sum=0;
    h+='<div style="overflow-x:auto"><table class="i-tbl" style="min-width:560px"><thead><tr><th style="text-align:left">Mannschaft</th>';
    $.each(qs,function(_,q){h+='<th style="text-align:right">'+q+'</th>';});
    h+='<th style="text-align:right">Gesamt</th></tr></thead><tbody>';
    $.each(ms,function(_,m){
      sum+=m.gesamt;
      h+='<tr><td data-label="Mannschaft" style="font-weight:500">'+esc(m.mannschaft)+'</td>';
      $.each(qs,function(_,q){
        var v=m.quartale[q];
        h+='<td data-label="'+q+'" style="text-align:right">'+(v?eur(v):'<span style="color:#8b8ea0">–</span>')+'</td>';
      });
      h+='<td data-label="Gesamt" style="text-align:right;font-weight:700">'+eur(m.gesamt)+'</td></tr>';
    });
    h+='<tr style="font-weight:700;background:rgba(91,148,255,0.12)"><td data-label="">Summe</td><td colspan="4"></td><td data-label="Gesamt" style="text-align:right">'+eur(sum)+'</td></tr>';
    h+='</tbody></table></div>';
    var so=d.sonstige||{};
    h+='<div class="i-hint" style="margin-top:10px">Nicht mannschaftsbezogen (genehmigt): Wettkampf-Pauschalen '+eur(so.wettkampf||0)+' · Fahrtkosten '+eur(so.kilometer||0)+'</div>';
  }
  h+='</div></div>';
  $('#kw-kosten-mann').remove();
  $('#kw-jahr-content').append(h);
}

/* ══ ATTEST-VERWALTUNG (Admin-Tab) ══════════════════════════════════ */
var S_attTplLoaded=false;
function loadAtteste(){
  if(!S_attTplLoaded){
    ajax('lsv07i_attest_template_get').done(function(r){
      if(r.success){$('#att-betreff').val(r.data.betreff);$('#att-text').val(r.data.text);S_attTplLoaded=true;}
    });
  }
  var $l=$('#att-liste');skel($l,'block');
  ajax('lsv07i_attest_liste').done(function(r){
    if(!r.success){$l.html('<div class="i-lbl-hint">Fehler beim Laden.</div>');return;}
    var rows=r.data||[];
    if(!rows.length){$l.html('<div class="i-notice i-notice-g">Aktuell läuft kein Attest in den nächsten 30 Tagen ab. 🎉</div>');return;}
    var h='<div class="att-wrap"><table class="i-tbl att-tbl"><thead><tr><th style="text-align:left">Name</th><th style="text-align:left">Mannschaft</th><th>Ablauf</th><th style="text-align:left">E-Mail (anpassbar)</th><th></th></tr></thead><tbody>';
    $.each(rows,function(_,s){
      var tage=parseInt(s.tage,10);
      var ablauf=tage<0?bdg('r','abgelaufen ('+de(s.attest_expires)+')'):tage===0?bdg('r','läuft heute ab'):bdg(tage<=7?'r':'a','in '+tage+' Tag'+(tage>1?'en':'')+' ('+de(s.attest_expires)+')');
      h+='<tr>'
        +'<td data-label="Name" style="font-weight:500">'+esc(s.first_name+' '+s.last_name)+'</td>'
        +'<td data-label="Mannschaft">'+esc(s.mannschaft||'–')+'</td>'
        +'<td data-label="Ablauf" style="text-align:center">'+ablauf+'</td>'
        +'<td data-label="E-Mail"><input type="email" class="i-ctl i-ctl-sm att-mail" data-id="'+s.id+'" value="'+esc(s.email||'')+'" placeholder="keine E-Mail hinterlegt"'+(parseInt(s.email_von_kontakt,10)===1?' title="Von Kontaktperson übernommen'+(s.kontakt_name?': '+esc(s.kontakt_name):'')+' – kann geändert werden"':'')+' data-no-save></td>'
        +'<td data-label="Aktion"><button class="i-btn i-btn-p i-btn-sm att-send" data-id="'+s.id+'"'+(s.email?'':' disabled title="Erst E-Mail-Adresse eintragen"')+'>Mail senden</button></td>'
        +'</tr>';
    });
    h+='</tbody></table></div>';
    $l.html(h);
  }).fail(function(xhr){$l.html('<span class="i-muted">'+esc(errMsg(xhr))+'</span>');});
}
$('#att-tpl-save').on('click',function(){
  var $b=$(this).prop('disabled',true);
  ajax('lsv07i_attest_template_save',{betreff:$('#att-betreff').val(),text:$('#att-text').val()})
    .done(function(r){r.success?toast('Vorlage gespeichert.'):toast(r.data&&r.data.message||'Fehler.','err');})
    .fail(function(xhr){toast(errMsg(xhr),'err');})
    .always(function(){$b.prop('disabled',false);});
});
// E-Mail direkt in der Liste anpassen (speichert beim Verlassen des Felds)
$(document).on('change','.att-mail',function(){
  var $f=$(this),id=$f.data('id'),mail=$f.val().trim();
  ajax('lsv07i_attest_email_update',{swimmer_id:id,email:mail}).done(function(r){
    if(r.success){
      toast('E-Mail aktualisiert.');
      $f.closest('tr').find('.att-send').prop('disabled',!mail).attr('title',mail?'':'Erst E-Mail-Adresse eintragen');
    }else{toast(r.data&&r.data.message||'Fehler.','err');}
  }).fail(function(xhr){toast(errMsg(xhr),'err');});
});
$(document).on('click','.att-send',function(){
  var $b=$(this),id=$b.data('id');
  $b.beschaeftigt('Sende…');
  ajax('lsv07i_attest_mail_send',{swimmer_id:id}).done(function(r){
    if(r.success){toast(r.data.message||'Mail gesendet.');$b.text('Gesendet ✓');setTimeout(function(){$b.frei('Mail senden');},2500);}
    else{toast(r.data&&r.data.message||'Fehler.','err');$b.frei('Mail senden');}
  }).fail(function(xhr){toast(errMsg(xhr),'err');$b.frei('Mail senden');});
});

/* ══ SAISONBERICHT (PDF): Anwesenheit + Bestzeiten einer Mannschaft ═ */
function saisonberichtPdf(d){
  if(!window.jspdf||!window.jspdf.jsPDF){toast('PDF-Bibliothek nicht geladen. Bitte Seite neu laden.','err');return;}
  pdfLogo(function(logo){ saisonberichtPdfMitLogo(d,logo); });
}
function saisonberichtPdfMitLogo(d,logo){
  var doc=new window.jspdf.jsPDF({unit:'mm',format:'a4'});
  var W=210,M=14,y=18;
  // Kopf ohne Farbfläche, mit Seitenlogo (wie alle PDFs)
  function head(txt,sub){
    y=pdfKopf(doc,logo,txt,sub,M);
    doc.setTextColor(30,30,30);
  }
  function pageBreak(need){
    if(y+need>283){doc.addPage();y=16;}
  }
  var zeitraum=(d.von?pdfDe(d.von):'Beginn')+' – '+(d.bis?pdfDe(d.bis):'heute');
  head('Saisonbericht: '+d.mannschaft,'Zeitraum '+zeitraum+' · Trainings im Zeitraum: '+d.sessions_gesamt+' · erstellt am '+pdfDe(new Date().toISOString().slice(0,10)));

  // Abschnitt 1: Anwesenheit
  doc.setFontSize(12);doc.setFont(undefined,'bold');doc.text('Anwesenheit',M,y);y+=6;
  doc.setFontSize(9);doc.setFont(undefined,'normal');
  var cols=[M,86,112,140,166];
  doc.setFont(undefined,'bold');
  doc.text('Name',cols[0],y);doc.text('Anwesend',cols[1],y,{align:'right'});doc.text('Entschuldigt',cols[2],y,{align:'right'});doc.text('Abwesend',cols[3],y,{align:'right'});doc.text('Quote',cols[4],y,{align:'right'});
  doc.setFont(undefined,'normal');y+=2;doc.setDrawColor(160);doc.line(M,y,W-M,y);y+=5;
  $.each(d.schwimmer,function(_,s){
    pageBreak(6);
    var a=parseInt(s.anwesend,10)||0,e=parseInt(s.entschuldigt,10)||0,ab=parseInt(s.abwesend,10)||0;
    var ges=a+e+ab,q=ges>0?Math.round(a/ges*100):0;
    doc.text(String(s.name||'').slice(0,42),cols[0],y);
    doc.text(String(a),cols[1],y,{align:'right'});
    doc.text(String(e),cols[2],y,{align:'right'});
    doc.text(String(ab),cols[3],y,{align:'right'});
    doc.text(q+' %',cols[4],y,{align:'right'});
    y+=5.4;
  });
  if(!d.schwimmer.length){doc.text('Keine Anwesenheitsdaten im Zeitraum.',M,y);y+=6;}

  // Abschnitt 2: Bestzeiten
  y+=6;pageBreak(20);
  doc.setFontSize(12);doc.setFont(undefined,'bold');doc.text('Bestzeiten',M,y);y+=6;
  doc.setFontSize(9);doc.setFont(undefined,'normal');
  if(!d.bz_enthalten){
    doc.text('(Keine Berechtigung für Bestzeiten – Abschnitt ausgelassen.)',M,y);y+=6;
  }else if(!d.bestzeiten.length){
    doc.text('Keine Bestzeiten für diese Mannschaft erfasst.',M,y);y+=6;
  }else{
    var b1=M,b2=110,b3=168;
    doc.setFont(undefined,'bold');
    doc.text('Schwimmer',b1,y);doc.text('Strecke',b2,y);doc.text('Zeit',b3,y,{align:'right'});
    doc.setFont(undefined,'normal');y+=2;doc.line(M,y,W-M,y);y+=5;
    $.each(d.bestzeiten,function(_,b){
      pageBreak(6);
      doc.text(String(b.swimmer_name||'').slice(0,48),b1,y);
      doc.text(String(b.strecke||''),b2,y);
      doc.text(String(b.zeit_raw||''),b3,y,{align:'right'});
      y+=5.4;
    });
  }
  doc.setFontSize(8);doc.setTextColor(120);
  doc.text('LSV07 Intern · Saisonbericht',M,290);
  doc.save('Saisonbericht_'+d.mannschaft.replace(/[^A-Za-z0-9äöüÄÖÜß_-]+/g,'_')+'.pdf');
  toast('Saisonbericht erstellt.');
}

/* ══ AKTE: Name, Geburtsdatum, Mannschaft, Anwesenheit, Bestzeiten,
   Kommentar für einen wählbaren Zeitraum — nur eigene Mannschaften ═ */
var AKTE={personen:[],von:'',bis:'',mannLoaded:false};

function loadAkteMannschaften(){
  if(AKTE.mannLoaded)return;
  ajax('lsv07i_akte_mannschaften').done(function(r){
    if(!r.success)return;
    AKTE.mannLoaded=true;
    fillSel($('#akte-f-mann'),r.data.mannschaften||[],'id','name','Alle meine Mannschaften');
  });
}

$('#akte-laden').on('click',function(){
  var von=$('#akte-f-von').val(),bis=$('#akte-f-bis').val();
  if(!von||!bis){feldFehler('Bitte Zeitraum (von/bis) angeben.','#akte-f-von','#akte-f-bis');return;}
  if(von>bis){feldFehler('"Von" darf nicht nach "Bis" liegen.','#akte-f-von','#akte-f-bis');return;}
  var $b=$(this).beschaeftigt('Lädt…');
  $('#akte-pdf').prop('disabled',true);
  skel($('#akte-liste'),'block');
  ajax('lsv07i_akte_daten',{mannschaft_id:$('#akte-f-mann').val(),von:von,bis:bis}).done(function(r){
    if(!r.success){$('#akte-liste').html('<span class="i-muted">'+esc(r.data&&r.data.message||'Fehler.')+'</span>');return;}
    AKTE.personen=r.data.personen||[];AKTE.von=r.data.von;AKTE.bis=r.data.bis;
    renderAkteListe(AKTE.personen);
    $('#akte-pdf').prop('disabled',!AKTE.personen.length);
  }).fail(function(xhr){$('#akte-liste').html('<span class="i-muted">'+esc(errMsg(xhr))+'</span>');})
    .always(function(){$b.frei('Anzeigen');});
});

function renderAkteListe(personen){
  if(!personen.length){$('#akte-liste').html('<div class="i-hint">Keine Personen im gewählten Zeitraum/Mannschaft gefunden.</div>');return;}
  var h='';
  $.each(personen,function(_,p){
    h+='<div class="i-card" style="margin-bottom:12px">'
      +'<div class="i-card-hd">'+esc(p.name)+'<span class="i-muted" style="font-size:12px;font-weight:400">'+(p.geburtsdatum?' · geb. '+pdfDe(p.geburtsdatum):'')+(p.dsv_id?' · DSV-ID '+esc(p.dsv_id):'')+'</span></div>'
      +'<div class="i-card-bd">';
    h+='<div style="display:flex;flex-wrap:wrap;gap:6px 18px;align-items:center;margin-bottom:10px;font-size:13px">';
    h+='<span>Attest: '+(p.attest_expires?attestBdg(p.attest_status)+' <span class="i-muted">(bis '+pdfDe(p.attest_expires)+')</span>':'<span class="i-muted">kein Attest hinterlegt</span>')+'</span>';
    if(p.kontakt){
      h+='<span>Kontakt: <strong>'+esc(p.kontakt.name)+'</strong>'+(p.kontakt.telefon?' · '+esc(p.kontakt.telefon):'')+(p.kontakt.email?' · '+esc(p.kontakt.email):'')+'</span>';
    }
    h+='</div>';
    if(p.mannschaften&&p.mannschaften.length){
      h+='<div class="i-twrap"><table class="i-tbl"><thead><tr><th>Mannschaft</th><th>Anwesend</th><th>Entschuldigt</th><th>Abwesend</th><th>Quote</th></tr></thead><tbody>';
      $.each(p.mannschaften,function(_,m){
        var a=parseInt(m.anwesend,10)||0,e=parseInt(m.entschuldigt,10)||0,ab=parseInt(m.abwesend,10)||0;
        var ges=a+e+ab,q=ges>0?Math.round(a/ges*100):0;
        h+='<tr><td data-label="Mannschaft">'+esc(m.name)+'</td><td data-label="Anwesend">'+a+'</td><td data-label="Entschuldigt">'+e+'</td><td data-label="Abwesend">'+ab+'</td><td data-label="Quote">'+q+' %</td></tr>';
      });
      h+='</tbody></table></div>';
    }else{
      h+='<div class="i-muted" style="font-size:12px">Keine Anwesenheitsdaten im Zeitraum.</div>';
    }
    h+='<div class="i-muted" style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.4px;margin:12px 0 6px">Wettkampf-Teilnahmen</div>';
    if(p.wettkaempfe&&p.wettkaempfe.length){
      $.each(p.wettkaempfe,function(_,w){
        var strecken=$.map(w.strecken||[],function(s){return s.strecke+(s.meldezeit?' ('+(meldZeitAnz(s.meldezeit)||s.meldezeit)+')':'');}).join(', ');
        h+='<div style="font-size:13px;margin-bottom:4px"><strong>'+esc(w.name)+'</strong> <span class="i-muted">'+pdfDe(w.datum_von)+(w.datum_bis!==w.datum_von?' – '+pdfDe(w.datum_bis):'')+(w.ort?' · '+esc(w.ort):'')+'</span><br><span class="i-muted">'+esc(strecken)+'</span></div>';
      });
    }else{
      h+='<div class="i-muted" style="font-size:12px">Keine Wettkampf-Teilnahmen im Zeitraum.</div>';
    }
    h+='<div class="i-muted" style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.4px;margin:12px 0 6px">Bestzeiten</div>';
    if(p.bestzeiten&&p.bestzeiten.length){
      h+='<div style="display:flex;flex-wrap:wrap;gap:6px 16px">';
      $.each(p.bestzeiten,function(_,b){
        h+='<span style="font-size:13px"><strong>'+esc(b.strecke)+'</strong> '+esc(b.zeit_raw)+'</span>';
      });
      h+='</div>';
    }else{
      h+='<div class="i-muted" style="font-size:12px">Keine Bestzeiten hinterlegt.</div>';
    }
    if(p.kommentar){
      h+='<div class="i-muted" style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.4px;margin:12px 0 4px">Kommentar</div>'
        +'<div style="font-size:13px;white-space:pre-wrap;line-height:1.5">'+esc(p.kommentar)+'</div>';
    }
    h+='</div></div>';
  });
  $('#akte-liste').html(h);
}

/* ══ ABZEICHEN ═════════════════════════════════════════════════════════
   Katalog je Mannschaft, Vergabe an deren Schwimmer, Übersicht als PDF.
   Sehen dürfen alle Trainer der Mannschaft; anlegen und vergeben nur mit
   dem Recht „Abzeichen verwalten" (prüft der Server). */
var ABZ={mann:0,daten:null};
function abzBildUrl(id){
  return LSV07I.ajax_url+'?action=lsv07i_abz_bild&id='+encodeURIComponent(id)+'&nonce='+encodeURIComponent(LSV07I.nonce);
}
function abzBildHtml(a,klasse){
  return '<span class="i-abz-bild '+(klasse||'')+'">'
    +(a&&a.hat_bild?'<img src="'+esc(abzBildUrl(a.id))+'" alt="" loading="lazy">':'<span class="i-abz-ohne" aria-hidden="true">★</span>')
    +'</span>';
}
function abzMannLaden(){
  ajax('lsv07i_abz_mannschaften').done(function(r){
    if(!r||!r.success){$('#abz-matrix').html('<span class="i-muted">'+esc((r&&r.data&&r.data.message)||'Fehler.')+'</span>');return;}
    var $s=$('#abz-mann'), alt=String($s.val()||ABZ.mann||'');
    $s.find('option:not(:first-child)').remove();
    $.each(r.data.mannschaften||[],function(_,m){
      $s.append('<option value="'+(parseInt(m.id,10)||0)+'">'+esc(m.name)+(m.anzahl?' ('+m.anzahl+')':'')+'</option>');
    });
    var liste=r.data.mannschaften||[];
    if(alt&&$s.find('option[value="'+alt+'"]').length)$s.val(alt);
    else if(liste.length===1)$s.val(String(liste[0].id));
    if($s.val())abzLaden();
    else{ $('#abz-katalog').empty(); $('#abz-neu').hide(); $('#abz-hochladen-zeile').hide(); $('#abz-pdf').prop('disabled',true);
      $('#abz-matrix').html('<div class="i-spin">'+(liste.length?'Mannschaft wählen.':'Keine Mannschaft zugeordnet.')+'</div>'); }
  });
}
$(document).on('change','#abz-mann',function(){ abzLaden(); });
function abzLaden(){
  var mid=parseInt($('#abz-mann').val(),10)||0;
  ABZ.mann=mid; ABZ.daten=null;
  $('#abz-pdf').prop('disabled',true);
  if(!mid){ abzMannLaden(); return; }
  skel($('#abz-matrix'),'rows',5);
  ajax('lsv07i_abz_daten',{mannschaft_id:mid}).done(function(r){
    if(!r||!r.success){$('#abz-matrix').html('<span class="i-muted">'+esc((r&&r.data&&r.data.message)||'Fehler.')+'</span>');return;}
    if(ABZ.mann!==mid)return;   // inzwischen andere Mannschaft gewählt
    ABZ.daten=r.data;
    abzZeichnen();
  }).fail(function(xhr){$('#abz-matrix').html('<span class="i-muted">'+esc(errMsg(xhr))+'</span>');});
}
function abzHat(aid,sid){
  var v=null;
  $.each(ABZ.daten.vergaben,function(_,x){ if(x.abzeichen_id===aid&&x.swimmer_id===sid){v=x;return false;} });
  return v;
}
function abzZeichnen(){
  var d=ABZ.daten; if(!d)return;
  var darf=!!d.darf_verwalten;
  $('#abz-neu').toggle(darf);
  $('#abz-hochladen-zeile').toggle(darf);
  $('#abz-pdf').prop('disabled',!d.abzeichen.length);
  var zaehl={};
  $.each(d.vergaben,function(_,v){ zaehl[v.abzeichen_id]=(zaehl[v.abzeichen_id]||0)+1; });
  var k='';
  if(!d.abzeichen.length){
    k='<div class="i-muted" style="font-size:12px">'+(darf?'Noch keine Abzeichen — mit „+ Neues Abzeichen" anlegen.':'Für diese Mannschaft gibt es noch keine Abzeichen.')+'</div>';
  } else {
    $.each(d.abzeichen,function(_,a){
      k+='<div class="i-abz-item">'+abzBildHtml(a)
        +'<span class="i-abz-name">'+esc(a.name)+'<span class="i-muted"> · '+(zaehl[a.id]||0)+'</span></span>'
        +(darf?'<button type="button" class="i-btn i-btn-g i-btn-sm abz-bearbeiten" data-id="'+a.id+'" aria-label="Abzeichen „'+esc(a.name)+'" bearbeiten">Bearbeiten</button>':'')
        +'</div>';
    });
  }
  $('#abz-katalog').html(k);
  if(!d.abzeichen.length){ $('#abz-matrix').html('<div class="i-spin">Noch keine Abzeichen.</div>'); return; }
  if(!d.schwimmer.length){ $('#abz-matrix').html('<div class="i-spin">Diese Mannschaft hat keine aktiven Schwimmer.</div>'); return; }
  var h='<div class="i-twrap i-abz-wrap"><table class="i-tbl i-abz-tbl"><thead><tr><th class="i-abz-sw">Schwimmer</th>';
  $.each(d.abzeichen,function(_,a){
    h+='<th class="i-abz-kopf" title="'+esc(a.name)+'">'+abzBildHtml(a,'i-abz-bild-klein')+'<span>'+esc(a.name)+'</span></th>';
  });
  h+='</tr></thead><tbody>';
  $.each(d.schwimmer,function(_,s){
    h+='<tr><td class="i-abz-sw"><strong>'+esc(s.sortname||s.name)+'</strong>'+(s.jahrgang?' <span class="i-muted">'+esc(s.jahrgang)+'</span>':'')+'</td>';
    $.each(d.abzeichen,function(_,a){
      var v=abzHat(a.id,s.id);
      /* Name und Bild des Abzeichens stehen auch IN der Zelle: Auf
         schmalen Bildschirmen wird die Tabelle zu Karten, der Kopf mit
         den Namen fällt dann weg — sonst stünden dort nur Häkchen. Die
         ganze Zeile ist antippbar. */
      h+='<td class="i-abz-zelle"><label class="i-abz-wahl">'
        +'<span class="i-abz-zellname">'+abzBildHtml(a,'i-abz-bild-klein')+'<span>'+esc(a.name)+'</span></span>'
        +'<input type="checkbox" class="abz-haken" data-a="'+a.id+'" data-s="'+s.id+'"'
        +(v?' checked':'')+(darf?'':' disabled')
        +' aria-label="'+esc(a.name)+' für '+esc(s.name)+'"'
        +(v?' title="Vergeben am '+esc(pdfDe(v.vergeben_am))+'"':'')+'></label></td>';
    });
    h+='</tr>';
  });
  h+='</tbody></table></div>';
  if(!darf)h+='<div class="i-lbl-hint" style="margin-top:8px">Nur ansehen — vergeben darf, wer das Recht „Abzeichen verwalten" hat.</div>';
  $('#abz-matrix').html(h);
}
$(document).on('change','.abz-haken',function(){
  var $c=$(this), aid=parseInt($c.data('a'),10), sid=parseInt($c.data('s'),10), an=$c.is(':checked');
  $c.prop('disabled',true);
  ajax('lsv07i_abz_vergeben',{abzeichen_id:aid,swimmer_id:sid,an:an?1:0}).done(function(r){
    if(!r||!r.success){ $c.prop('checked',!an); toast((r&&r.data&&r.data.message)||'Fehler.','err'); return; }
    if(!ABZ.daten)return;
    ABZ.daten.vergaben=$.grep(ABZ.daten.vergaben,function(x){ return !(x.abzeichen_id===aid&&x.swimmer_id===sid); });
    if(an)ABZ.daten.vergaben.push({abzeichen_id:aid,swimmer_id:sid,vergeben_am:r.data.vergeben_am||heuteLokal()});
    $c.attr('title',an?'Vergeben am '+pdfDe(r.data.vergeben_am||heuteLokal()):null);
    // Zähler im Katalog nachziehen, ohne die Tabelle neu zu bauen
    var n=$.grep(ABZ.daten.vergaben,function(x){return x.abzeichen_id===aid;}).length;
    $('.abz-bearbeiten[data-id="'+aid+'"]').closest('.i-abz-item').find('.i-abz-name .i-muted').text(' · '+n);
  }).fail(function(xhr){ $c.prop('checked',!an); toast(errMsg(xhr),'err'); })
    .always(function(){ $c.prop('disabled',false); });
});

// ── Mehrere Bilder hochladen: jedes Bild ein Abzeichen ─────────────
/* Name = Dateiname ohne Endung (der Server macht es genauso, falls
   nichts mitkommt). Nacheinander, damit ein Fehler bei einem Bild die
   anderen nicht mitreisst; am Ende eine Zusammenfassung. */
function abzNameAusDatei(n){
  n=String(n||'').replace(/^.*[\\\/]/,'').replace(/\.[A-Za-z0-9]{1,5}$/,'');
  return $.trim(n).slice(0,80);
}
$(document).on('click','#abz-bilder-btn',function(){
  if(!(ABZ.daten&&ABZ.daten.darf_verwalten))return;
  $('#abz-bilder').val('').trigger('click');
});
$(document).on('change','#abz-bilder',function(){
  var dateien=Array.prototype.slice.call(this.files||[]);
  if(!dateien.length)return;
  if(dateien.length>50){ toast('Höchstens 50 Bilder auf einmal.','err'); this.value=''; return; }
  var mid=ABZ.mann, ok=0, fehler=[], i=0;
  var $b=$('#abz-bilder-btn').beschaeftigt('Wird hochgeladen…');
  var weiter=function(){
    if(i>=dateien.length){
      $b.frei('Bilder hochladen'); $('#abz-bilder').val('');
      if(ok)toast(ok===1?'1 Abzeichen angelegt.':ok+' Abzeichen angelegt.');
      if(fehler.length)toast('Nicht angelegt: '+fehler.slice(0,3).join(' · ')+(fehler.length>3?' …':''),'err');
      if(ABZ.mann===mid)abzLaden();
      return;
    }
    var f=dateien[i++], name=abzNameAusDatei(f.name)||'Abzeichen';
    $b.text('Lädt '+i+' von '+dateien.length+'…');
    if(f.size>3*1024*1024){ fehler.push(name+' (zu groß)'); weiter(); return; }
    var fd=new FormData();
    fd.append('action','lsv07i_abz_speichern');
    fd.append('nonce',LSV07I.nonce);
    fd.append('mannschaft_id',mid);
    fd.append('name',name);
    fd.append('bild',f);
    $.ajax({url:LSV07I.ajax_url,type:'POST',data:fd,processData:false,contentType:false,dataType:'json',timeout:30000})
      .done(function(r){
        if(r&&r.success)ok++;
        else fehler.push(name+((r&&r.data&&r.data.message)?' ('+r.data.message+')':''));
      })
      .fail(function(xhr){ fehler.push(name+' ('+errMsg(xhr)+')'); })
      .always(weiter);
  };
  weiter();
});

// ── Anlegen / Bearbeiten ───────────────────────────────────────────
function abzDialog(a){
  $('#abz-id').val(a?a.id:'');
  $('#abz-name').val(a?a.name:'');
  $('#abz-bild').val('');
  $('#abz-bild-weg').prop('checked',false);
  $('#abz-bild-weg-zeile').toggle(!!(a&&a.hat_bild));
  $('#abz-bild-vorschau').html(a&&a.hat_bild?'<img src="'+esc(abzBildUrl(a.id))+'" alt="">':'<span class="i-abz-ohne" aria-hidden="true">★</span>');
  $('#abz-loeschen').toggle(!!a);
  $('#m-abz-ttl').text(a?'Abzeichen bearbeiten':'Neues Abzeichen');
  openModal('m-abz');
}
$(document).on('click','#abz-neu',function(){ if(ABZ.daten&&ABZ.daten.darf_verwalten)abzDialog(null); });
$(document).on('click','.abz-bearbeiten',function(){
  var id=parseInt($(this).data('id'),10), a=null;
  $.each((ABZ.daten&&ABZ.daten.abzeichen)||[],function(_,x){ if(x.id===id){a=x;return false;} });
  if(a)abzDialog(a);
});
$(document).on('change','#abz-bild',function(){
  var f=this.files&&this.files[0];
  if(!f)return;
  if(f.size>3*1024*1024){ toast('Das Bild ist zu groß (maximal 3 MB).','err'); this.value=''; return; }
  /* Vorschau lokal, ohne hochzuladen. */
  var url=URL.createObjectURL(f), img=new Image();
  img.onload=function(){ URL.revokeObjectURL(url); };
  img.src=url; img.alt='';
  $('#abz-bild-vorschau').empty().append(img);
});
$(document).on('click','#abz-speichern',function(){
  var name=$.trim($('#abz-name').val()||'');
  if(!name){ feldFehler('Bitte eine Bezeichnung angeben.','#abz-name'); return; }
  var fd=new FormData();
  fd.append('action','lsv07i_abz_speichern');
  fd.append('nonce',LSV07I.nonce);
  fd.append('id',$('#abz-id').val()||'');
  fd.append('mannschaft_id',ABZ.mann);
  fd.append('name',name);
  if($('#abz-bild-weg').is(':checked'))fd.append('bild_weg','1');
  var f=$('#abz-bild')[0].files&&$('#abz-bild')[0].files[0];
  if(f)fd.append('bild',f);
  var $b=$(this).beschaeftigt('Wird gespeichert…');
  $.ajax({url:LSV07I.ajax_url,type:'POST',data:fd,processData:false,contentType:false,dataType:'json',timeout:30000})
    .done(function(r){
      if(!r||!r.success){ toast((r&&r.data&&r.data.message)||'Fehler.','err'); return; }
      closeModal('m-abz',true);
      toast('Abzeichen gespeichert.');
      abzLaden();
    }).fail(function(xhr){ toast(errMsg(xhr),'err'); })
    .always(function(){ $b.frei('Speichern'); });
});
$(document).on('click','#abz-loeschen',function(){
  var id=parseInt($('#abz-id').val(),10); if(!id)return;
  if(!confirm('Abzeichen löschen? Es wird auch allen Schwimmern entzogen, die es haben.'))return;
  var $b=$(this).beschaeftigt('Wird gelöscht…');
  ajax('lsv07i_abz_loeschen',{id:id}).done(function(r){
    if(!r||!r.success){ toast((r&&r.data&&r.data.message)||'Fehler.','err'); return; }
    closeModal('m-abz',true); toast('Abzeichen gelöscht.'); abzLaden();
  }).always(function(){ $b.frei('Löschen'); });
});

// ── Übersicht als PDF ──────────────────────────────────────────────
/* Ein Abzeichen-Bild als PNG-Daten für das PDF (gleiche Herkunft). */
function abzBildDaten(a,fertig){
  if(!a.hat_bild){ fertig(null); return; }
  var img=new Image(), erledigt=false;
  var ende=function(x){ if(!erledigt){ erledigt=true; fertig(x); } };
  var t=setTimeout(function(){ende(null);},8000);
  img.onload=function(){
    clearTimeout(t);
    try{
      var c=document.createElement('canvas'); c.width=img.naturalWidth||1; c.height=img.naturalHeight||1;
      c.getContext('2d').drawImage(img,0,0);
      ende({data:c.toDataURL('image/png'),w:c.width,h:c.height});
    }catch(e){ ende(null); }
  };
  img.onerror=function(){ clearTimeout(t); ende(null); };
  img.src=abzBildUrl(a.id);
}
$(document).on('click','#abz-pdf',function(){
  if(!window.jspdf||!window.jspdf.jsPDF){toast('PDF-Bibliothek nicht geladen. Bitte Seite neu laden.','err');return;}
  var d=ABZ.daten; if(!d||!d.abzeichen.length){toast('Keine Abzeichen.','err');return;}
  var $b=$(this).beschaeftigt('PDF wird erstellt…');
  var bilder={}, offen=d.abzeichen.length;
  pdfLogo(function(logo){
    $.each(d.abzeichen,function(_,a){
      abzBildDaten(a,function(b){
        bilder[a.id]=b;
        if(--offen===0){ try{ abzPdfErzeugen(d,logo,bilder); } finally { $b.frei('Übersicht als PDF'); } }
      });
    });
  });
});
function abzPdfErzeugen(d,logo,bilder){
  var doc=new window.jspdf.jsPDF({unit:'mm',format:'a4'});
  var W=210,M=14,y=0,GRENZE=282;
  var titel='Abzeichen · '+(d.mannschaft.name||'');
  var sub='Übersicht · '+d.schwimmer.length+' Schwimmer · '+d.abzeichen.length+' Abzeichen · Stand '+pdfDe(heuteLokal());
  y=pdfKopf(doc,logo,titel,sub,M);
  function neueSeite(){ doc.addPage(); y=pdfKopf(doc,logo,titel,sub,M); }
  function bild(a,x,yy,g){
    var b=bilder[a.id];
    if(b){
      var f=Math.min(g/b.w,g/b.h), w=b.w*f, h=b.h*f;
      try{ doc.addImage(b.data,'PNG',x+(g-w)/2,yy+(g-h)/2,w,h); return; }catch(e){}
    }
    doc.setDrawColor(200);doc.setFillColor(245,246,248);doc.circle(x+g/2,yy+g/2,g/2-0.2,'FD');
  }
  var abzMap={}; $.each(d.abzeichen,function(_,a){ abzMap[a.id]=a; });

  // 1. Je Schwimmer: welche Abzeichen
  doc.setFontSize(12);doc.setFont(undefined,'bold');doc.text('Je Schwimmer',M,y);y+=7;
  $.each(d.schwimmer,function(_,s){
    var hat=$.grep(d.abzeichen,function(a){ return !!abzHat(a.id,s.id); });
    // Platz für die Abzeichen dieses Schwimmers vorab berechnen (Umbruch)
    doc.setFontSize(9);doc.setFont(undefined,'normal');
    var zeilen=1, x=M+62;
    $.each(hat,function(_,a){
      var w=7+1.5+doc.getTextWidth(a.name)+5;
      if(x+w>W-M&&x>M+62){ zeilen++; x=M+62; }
      x+=w;
    });
    var hoehe=Math.max(1,zeilen)*8+1;
    if(y+hoehe>GRENZE)neueSeite();
    doc.setFontSize(10);doc.setFont(undefined,'bold');doc.setTextColor(25,25,25);
    doc.text(doc.splitTextToSize(s.sortname||s.name,58)[0]||'',M,y+4.8);
    if(s.jahrgang){ doc.setFont(undefined,'normal');doc.setFontSize(8);doc.setTextColor(120);doc.text(String(s.jahrgang),M,y+8.4);doc.setTextColor(25,25,25); }
    doc.setFontSize(9);doc.setFont(undefined,'normal');
    if(!hat.length){ doc.setTextColor(150);doc.text('–',M+62,y+4.8);doc.setTextColor(25,25,25); }
    x=M+62; var yy=y;
    $.each(hat,function(_,a){
      var w=7+1.5+doc.getTextWidth(a.name)+5;
      if(x+w>W-M&&x>M+62){ yy+=8; x=M+62; }
      bild(a,x,yy,7);
      doc.text(a.name,x+8.5,yy+4.8);
      x+=w;
    });
    y+=hoehe;
    doc.setDrawColor(230);doc.line(M,y-0.5,W-M,y-0.5);y+=1.5;
  });

  // 2. Je Abzeichen: wer hat es
  if(y+30>GRENZE)neueSeite(); else y+=6;
  doc.setFontSize(12);doc.setFont(undefined,'bold');doc.text('Je Abzeichen',M,y);y+=7;
  $.each(d.abzeichen,function(_,a){
    var namen=$.map(d.schwimmer,function(s){ return abzHat(a.id,s.id)?(s.name):null; });
    doc.setFontSize(9);doc.setFont(undefined,'normal');
    var z=doc.splitTextToSize(namen.length?namen.join(', '):'–',W-2*M-14);
    var hoehe=Math.max(10,6+z.length*4.4)+2;
    if(y+hoehe>GRENZE)neueSeite();
    bild(a,M,y,10);
    doc.setFontSize(10.5);doc.setFont(undefined,'bold');doc.setTextColor(25,25,25);
    doc.text(a.name+'  ('+namen.length+')',M+14,y+4);
    doc.setFontSize(9);doc.setFont(undefined,'normal');doc.setTextColor(namen.length?60:150);
    $.each(z,function(i,t){ doc.text(t,M+14,y+8.6+i*4.4); });
    doc.setTextColor(25,25,25);
    y+=hoehe;
  });

  var seiten=doc.internal.getNumberOfPages();
  for(var i=1;i<=seiten;i++){
    doc.setPage(i);doc.setFontSize(8);doc.setTextColor(120);
    doc.text('LSV07 Intern · Abzeichen',M,291);
    doc.text('Seite '+i+' von '+seiten,W-M,291,{align:'right'});
  }
  var teil=String(d.mannschaft.name||'mannschaft').replace(/[^a-z0-9äöüß]+/gi,'_').slice(0,40);
  doc.save('Abzeichen_'+teil+'_'+heuteLokal()+'.pdf');
  toast('Abzeichen-Übersicht als PDF erstellt.');
}

$('#akte-pdf').on('click',function(){
  if(!window.jspdf||!window.jspdf.jsPDF){toast('PDF-Bibliothek nicht geladen. Bitte Seite neu laden.','err');return;}
  if(!AKTE.personen.length){toast('Keine Daten zum Exportieren.','err');return;}
  pdfLogo(aktePdf);
});
function aktePdf(logo){
  var doc=new window.jspdf.jsPDF({unit:'mm',format:'a4'});
  var W=210,M=14,GRENZE=278; // GRENZE: unterhalb davon beginnt der Fuß-Bereich der Seite
  var zeitraum=pdfDe(AKTE.von)+' – '+pdfDe(AKTE.bis);

  function alterJahre(geb){
    if(!geb)return null;
    var t=new Date(geb+'T00:00:00'),h=new Date();
    if(isNaN(t.getTime()))return null;
    var a=h.getFullYear()-t.getFullYear();
    if(h.getMonth()<t.getMonth()||(h.getMonth()===t.getMonth()&&h.getDate()<t.getDate()))a--;
    return a;
  }
  function attestFarbe(status){
    return status==='abgelaufen'?[185,28,28]:status==='laeuft_ab'?[217,119,6]:status==='gueltig'?[22,163,74]:[120,120,120];
  }
  function attestText(status){
    return status==='abgelaufen'?'Abgelaufen':status==='laeuft_ab'?'Läuft bald ab':status==='gueltig'?'Gültig':'Kein Attest hinterlegt';
  }
  function feld(txt,x,y){doc.setFont(undefined,'bold');doc.setFontSize(7.5);doc.setTextColor(115);doc.text(txt.toUpperCase(),x,y);doc.setTextColor(25,25,25);}
  function titel(txt,y){doc.setFont(undefined,'bold');doc.setFontSize(10.5);doc.setTextColor(30,58,95);doc.text(txt,M,y);doc.setTextColor(25,25,25);doc.setFont(undefined,'normal');}
  // Begrenzt eine Zeilenliste auf das, was bis GRENZE-reserve noch passt;
  // hängt bei Kürzung eine Hinweiszeile an, statt die Seite zu sprengen.
  function kuerzen(zeilen,y,zeilenhoehe,reserve,einheit){
    var maxZeilen=Math.max(1,Math.floor((GRENZE-reserve-y)/zeilenhoehe));
    if(zeilen.length<=maxZeilen)return zeilen;
    var rest=zeilen.length-(maxZeilen-1);
    return zeilen.slice(0,Math.max(0,maxZeilen-1)).concat(['… und '+rest+' weitere '+einheit]);
  }

  $.each(AKTE.personen,function(idx,p){
    if(idx>0)doc.addPage();
    var y;

    // Kopf ohne Farbfläche, mit Seitenlogo (wie alle PDFs)
    pdfKopf(doc,logo,String(p.name||''),'Akte · Zeitraum '+zeitraum+' · erstellt am '+pdfDe(heuteLokal()),M);

    // Stammdaten-Box
    var mannNamen=$.map(p.mannschaften||[],function(m){return m.name;}).join(', ')||'–';
    var mannZeilen=doc.splitTextToSize(mannNamen,W-2*M-8);
    if(mannZeilen.length>2)mannZeilen=[mannZeilen[0],mannZeilen[1].replace(/\s*\S*$/,'')+' …'];
    var boxH=22+(mannZeilen.length>1?4.5:0);
    doc.setDrawColor(210);doc.setFillColor(247,248,250);
    doc.roundedRect(M,32,W-2*M,boxH,1.5,1.5,'FD');
    var c1=M+4,c2=M+(W-2*M)/2+2;
    var alt=alterJahre(p.geburtsdatum);
    feld('Geburtsdatum',c1,38);doc.setFontSize(10);doc.text(p.geburtsdatum?pdfDe(p.geburtsdatum)+(alt!==null?' ('+alt+' Jahre)':''):'–',c1,43.5);
    feld('DSV-ID',c2,38);doc.setFontSize(10);doc.text(p.dsv_id||'–',c2,43.5);
    feld('Mannschaft(en)',c1,48.5);doc.setFontSize(10);doc.text(mannZeilen,c1,54);
    var attRgb=attestFarbe(p.attest_status);
    feld('Attest',c2,48.5);doc.setFontSize(10);doc.setTextColor(attRgb[0],attRgb[1],attRgb[2]);
    doc.text(attestText(p.attest_status)+(p.attest_expires?' (bis '+pdfDe(p.attest_expires)+')':''),c2,54);
    doc.setTextColor(25,25,25);
    y=32+boxH+6;

    // Kontaktperson
    titel('Kontaktperson',y);y+=5.5;
    doc.setFontSize(9.5);
    if(p.kontakt){
      var kTeile=[p.kontakt.name];
      if(p.kontakt.telefon)kTeile.push('Tel. '+p.kontakt.telefon);
      if(p.kontakt.email)kTeile.push(p.kontakt.email);
      doc.text(kTeile.join('  ·  '),M,y);
    }else{
      doc.setTextColor(140);doc.text('Keine Kontaktperson hinterlegt.',M,y);doc.setTextColor(25,25,25);
    }
    y+=9;

    // Anwesenheit je Mannschaft
    titel('Anwesenheit im Zeitraum',y);y+=5.5;
    doc.setFontSize(9);
    if(p.mannschaften&&p.mannschaften.length){
      var cols=[M,95,124,152,178];
      doc.setFont(undefined,'bold');
      doc.text('Mannschaft',cols[0],y);doc.text('Anw.',cols[1],y,{align:'right'});doc.text('Entsch.',cols[2],y,{align:'right'});doc.text('Abw.',cols[3],y,{align:'right'});doc.text('Quote',cols[4],y,{align:'right'});
      doc.setFont(undefined,'normal');y+=1.5;doc.setDrawColor(200);doc.line(M,y,W-M,y);y+=4.5;
      var mannschaftenGekuerzt=p.mannschaften;
      var maxZeilen=Math.max(1,Math.floor((GRENZE-100-y)/4.2)); // Reserve für Wettkämpfe/Bestzeiten/Kommentar darunter
      if(mannschaftenGekuerzt.length>maxZeilen)mannschaftenGekuerzt=mannschaftenGekuerzt.slice(0,maxZeilen);
      $.each(mannschaftenGekuerzt,function(_,m){
        var a=parseInt(m.anwesend,10)||0,e=parseInt(m.entschuldigt,10)||0,ab=parseInt(m.abwesend,10)||0;
        var ges=a+e+ab,q=ges>0?Math.round(a/ges*100):0;
        doc.text(String(m.name||'').slice(0,44),cols[0],y);
        doc.text(String(a),cols[1],y,{align:'right'});
        doc.text(String(e),cols[2],y,{align:'right'});
        doc.text(String(ab),cols[3],y,{align:'right'});
        doc.text(q+' %',cols[4],y,{align:'right'});
        y+=4.2;
      });
      if(mannschaftenGekuerzt.length<p.mannschaften.length){
        doc.setTextColor(140);doc.text('… und '+(p.mannschaften.length-mannschaftenGekuerzt.length)+' weitere Mannschaft(en)',cols[0],y);doc.setTextColor(25,25,25);y+=4.2;
      }
    }else{
      doc.setTextColor(140);doc.text('Keine Anwesenheitsdaten im Zeitraum.',M,y);doc.setTextColor(25,25,25);y+=4.2;
    }
    y+=5;

    // Wettkampf-Teilnahmen
    titel('Wettkampf-Teilnahmen im Zeitraum',y);y+=5.5;
    doc.setFontSize(9);
    if(p.wettkaempfe&&p.wettkaempfe.length){
      var wkZeilen=[];
      $.each(p.wettkaempfe,function(_,w){
        var strecken=$.map(w.strecken||[],function(s){return s.strecke+(s.meldezeit?' ('+(meldZeitAnz(s.meldezeit)||s.meldezeit)+')':'');}).join(', ');
        var kopf=w.name+'  ·  '+pdfDe(w.datum_von)+(w.datum_bis!==w.datum_von?' – '+pdfDe(w.datum_bis):'')+(w.ort?'  ·  '+w.ort:'');
        wkZeilen.push({kopf:kopf,strecken:strecken||'–'});
      });
      var reserveDarunter=55; // Platz für Bestzeiten + Kommentar
      var maxWk=Math.max(0,Math.floor((GRENZE-reserveDarunter-y)/8.4));
      var wkGekuerzt=wkZeilen.slice(0,maxWk);
      $.each(wkGekuerzt,function(_,w){
        doc.setFont(undefined,'bold');doc.text(w.kopf,M,y);doc.setFont(undefined,'normal');y+=4.2;
        doc.setTextColor(90);doc.text(doc.splitTextToSize(w.strecken,W-2*M)[0]||'',M,y);doc.setTextColor(25,25,25);y+=4.2;
      });
      if(wkGekuerzt.length<wkZeilen.length){
        doc.setTextColor(140);doc.text('… und '+(wkZeilen.length-wkGekuerzt.length)+' weitere Wettkämpfe',M,y);doc.setTextColor(25,25,25);y+=4.2;
      }
    }else{
      doc.setTextColor(140);doc.text('Keine Wettkampf-Teilnahmen im Zeitraum.',M,y);doc.setTextColor(25,25,25);y+=4.2;
    }
    y+=5;

    // Bestzeiten
    titel('Bestzeiten',y);y+=5.5;
    doc.setFontSize(9);
    if(p.bestzeiten&&p.bestzeiten.length){
      var bzZeilen=$.map(p.bestzeiten,function(b){return b.strecke+' '+b.zeit_raw;});
      var bzWrapped=doc.splitTextToSize(bzZeilen.join('   ·   '),W-2*M);
      bzWrapped=kuerzen(bzWrapped,y,4.4,18,'Zeilen');
      doc.text(bzWrapped,M,y);
      y+=bzWrapped.length*4.4+3;
    }else{
      doc.setTextColor(140);doc.text('Keine Bestzeiten hinterlegt.',M,y);doc.setTextColor(25,25,25);y+=4.4+3;
    }

    // Kommentar
    titel('Kommentar',y);y+=5.5;
    doc.setFontSize(9);
    if(p.kommentar){
      var kwrapped=doc.splitTextToSize(String(p.kommentar),W-2*M);
      kwrapped=kuerzen(kwrapped,y,4.4,10,'Zeilen');
      doc.text(kwrapped,M,y);
    }else{
      doc.setTextColor(140);doc.text('–',M,y);doc.setTextColor(25,25,25);
    }

    // Fuß
    doc.setFontSize(8);doc.setTextColor(120);
    doc.text('LSV07 Intern · Akte',M,291);
    doc.text('Seite '+(idx+1)+' von '+AKTE.personen.length,W-M,291,{align:'right'});
    doc.setTextColor(25,25,25);
  });

  doc.save('Akte_'+AKTE.von+'_'+AKTE.bis+'.pdf');
  toast('Akte als PDF erstellt: '+AKTE.personen.length+' Seite(n), eine je Sportler.');
}

/* ══ TRAININGSPLAN: Titel + Sessions (Anzahl, Strecke, Beschreibung,
   Ausrüstung, Kommentar), Anzeige im System, PDF-Export, Freigeben ══ */
var TP={eigene:[],freigegeben:[],aktuell:null,dateien:[],pendingPdf:null,korb:0};

$(document).on('click','.tp-subtab',function(){
  var name=$(this).data('tpsub');
  $('.tp-subtab').removeClass('on');
  $(this).addClass('on');
  $('.i-tp-sub').hide();
  $('#tp-sub-'+name).show();
  if(name==='papierkorb')loadTpPapierkorb();
  if(name==='planung')loadTpKalender(!TPK.daten);
  $('#tp-filter').toggle(name==='eigene'||name==='vorlagen'||name==='freigegeben');
  $('#tp-neu').toggle(name!=='vorlagen'); $('#tp-neu-vorlage').toggle(name==='vorlagen');
});

function loadTpListe(){
  skel($('#tp-liste-eigene'),'rows',3);
  skel($('#tp-liste-freigegeben'),'rows',3);
  ajax('lsv07i_tp_liste').done(function(r){
    if(!r||!r.success){toast((r&&r.data&&r.data.message)||'Fehler beim Laden.','err');return;}
    TP.eigene=r.data.eigene||[];TP.freigegeben=r.data.freigegeben||[];TP.geladenAm=Date.now();
    TP.korb=parseInt(r.data.papierkorb_anzahl,10)||0;
    tpFilterFuellen();
    tpListenZeichnen();
    /* Der Papierkorb-Reiter erscheint nur, wenn etwas darin liegt. */
    $('#tp-korb-zahl').text(TP.korb);
    $('#tp-tab-korb').prop('hidden',!TP.korb);
    if(!TP.korb&&$('#tp-tab-korb').hasClass('on'))$('.tp-subtab[data-tpsub="eigene"]').trigger('click');
  }).fail(function(xhr){$('#tp-liste-eigene').html('<span class="i-muted">'+esc(errMsg(xhr))+'</span>');});
}

/* Seit 9.26.0 eine Zeile je Plan statt einer Karte: Titel antippen
   öffnet die Ansicht; rechts die Knöpfe. So passen viele Pläne auf
   einen Blick. */
function tpMetaText(t,extra){
  var n=parseInt(t.sessions_anzahl,10)||0, m=parseInt(t.umfang_m,10)||0;
  var teile=[]; if(extra)teile.push(extra);
  teile.push(n+' Session'+(n===1?'':'s'));
  if(m)teile.push(tpMeterText(m));
  return teile;
}
function tpIstVorlage(t){ return parseInt(t.ist_vorlage,10)===1; }
function tpSchlagwortListe(s){ return $.grep(String(s||'').split(/\s*,\s*/),function(x){return x!=='';}); }
function tpSchlagwortChips(t){
  var l=tpSchlagwortListe(t.schlagworte); if(!l.length)return '';
  return '<span class="tp-zeile-tags">'+$.map(l,function(w){return '<span class="tp-tag">'+esc(w)+'</span>';}).join('')+'</span>';
}

// ── Bibliothek: Suche und Filter (seit 9.27.0) ────────────────────────
/* Gefiltert wird im Browser über alle drei Listen (Meine Pläne,
   Vorlagen, Freigegeben): Suchtext in Titel, Schlagworten und Name,
   Schlagwort, Umfang und Intensität. */
var TP_UMFANG_STUFEN={'':'Jeder Umfang','0-1999':'unter 2.000 m','2000-3999':'2.000–3.999 m','4000-5999':'4.000–5.999 m','6000-':'ab 6.000 m'};
function tpFilterFuellen(){
  var tags={}, ints={};
  $.each(TP.eigene.concat(TP.freigegeben),function(_,t){
    $.each(tpSchlagwortListe(t.schlagworte),function(_,w){ tags[w.toLowerCase()]=tags[w.toLowerCase()]||w; });
    $.each(String(t.intensitaeten||'').split(','),function(_,k){ if(k)ints[k]=1; });
  });
  var $s=$('#tp-f-tag'), alt=$s.val();
  var h='<option value="">Alle Schlagworte</option>';
  $.each(Object.keys(tags).sort(),function(_,k){ h+='<option value="'+esc(k)+'">'+esc(tags[k])+'</option>'; });
  $s.html(h).val(tags[alt]?alt:'');
  var $i=$('#tp-f-int'), ai=$i.val();
  h='<option value="">Jede Intensität</option>';
  $.each(TP_INT,function(k,l){ if(ints[k])h+='<option value="'+k+'">'+esc(k==='TECH'?'Technik':k+' · '+l)+'</option>'; });
  $i.html(h).val(ints[ai]?ai:'');
  if(!$('#tp-f-umfang option').length){
    h=''; $.each(TP_UMFANG_STUFEN,function(k,l){ h+='<option value="'+k+'">'+esc(l)+'</option>'; });
    $('#tp-f-umfang').html(h);
  }
  TP.tagsBekannt=$.map(Object.keys(tags).sort(),function(k){return tags[k];});
}
function tpFilterAktiv(){ return !!($.trim($('#tp-f-suche').val())||$('#tp-f-tag').val()||$('#tp-f-umfang').val()||$('#tp-f-int').val()); }
function tpPasst(t){
  var q=$.trim($('#tp-f-suche').val()).toLowerCase();
  if(q){ var heu=(t.titel+' '+(t.schlagworte||'')+' '+(t.ersteller_name||'')).toLowerCase(); if(heu.indexOf(q)<0)return false; }
  var tag=$('#tp-f-tag').val();
  if(tag&&$.inArray(tag,$.map(tpSchlagwortListe(t.schlagworte),function(w){return w.toLowerCase();}))<0)return false;
  var u=$('#tp-f-umfang').val();
  if(u){ var g=u.split('-'), m=parseInt(t.umfang_m,10)||0; if(m<parseInt(g[0],10))return false; if(g[1]!==''&&m>parseInt(g[1],10))return false; }
  var k=$('#tp-f-int').val();
  if(k&&$.inArray(k,String(t.intensitaeten||'').split(','))<0)return false;
  return true;
}
$(document).on('input change','#tp-f-suche,#tp-f-tag,#tp-f-umfang,#tp-f-int',function(){ tpListenZeichnen(); });
$(document).on('click','#tp-f-weg',function(){ $('#tp-f-suche').val(''); $('#tp-f-tag,#tp-f-umfang,#tp-f-int').val(''); tpListenZeichnen(); });
function tpListenZeichnen(){
  renderTpEigene(); renderTpVorlagen(); renderTpFreigegeben();
  $('#tp-f-weg').prop('hidden',!tpFilterAktiv());
}
function tpLeerHinweis(alle,text){
  return '<div class="i-hint">'+(alle.length&&tpFilterAktiv()?'Kein Plan passt zum Filter.':text)+'</div>';
}
function tpZeileHtml2(t,akt,extra,nach){
  var meta=tpMetaText(t,extra); if(nach)meta.push(nach);
  return '<div class="tp-zeile">'
    +'<button type="button" class="tp-zeile-haupt tp-ansehen" data-id="'+t.id+'">'
    +'<span class="tp-zeile-titel">'+esc(t.titel)+(parseInt(t.freigegeben,10)?' '+bdg('g','Freigegeben'):'')+'</span>'
    +'<span class="tp-zeile-meta">'+esc(meta.join(' · '))+tpSchlagwortChips(t)+'</span>'
    +'</button>'
    +'<div class="tp-zeile-akt">'+akt+'</div></div>';
}
function renderTpEigene(){
  var alle=$.grep(TP.eigene,function(t){return !tpIstVorlage(t);}), l=$.grep(alle,tpPasst);
  if(!l.length){$('#tp-liste-eigene').html(tpLeerHinweis(alle,'Noch keine eigenen Trainingspläne. Mit „+ Neuer Trainingsplan" starten.'));return;}
  var h='<div class="tp-liste">';
  $.each(l,function(_,t){
    var frei=parseInt(t.freigegeben,10)?1:0;
    h+=tpZeileHtml2(t,
      '<button class="i-btn i-btn-g i-btn-sm tp-ed" data-id="'+t.id+'">Bearbeiten</button>'
      +'<button class="i-btn i-btn-g i-btn-sm tp-kopieren" data-id="'+t.id+'">Kopieren</button>'
      +'<button class="i-btn i-btn-g i-btn-sm tp-freigeben" data-id="'+t.id+'" data-freigegeben="'+frei+'">'+(frei?'Zurückziehen':'Freigeben')+'</button>'
      +'<button class="i-btn i-btn-r i-btn-sm tp-loeschen" data-id="'+t.id+'" title="In den Papierkorb" aria-label="Löschen">Löschen</button>',
      null,'geändert '+pdfDe((t.geaendert_am||'').slice(0,10)));
  });
  $('#tp-liste-eigene').html(h+'</div>');
}
/* Vorlagen: ganze Pläne zum Wiederverwenden. Eigene lassen sich
   bearbeiten und freigeben; „Plan daraus erstellen" legt einen neuen
   eigenen Plan an und öffnet ihn. */
function renderTpVorlagen(){
  var eigene=$.grep(TP.eigene,tpIstVorlage), fremde=$.grep(TP.freigegeben,tpIstVorlage);
  var le=$.grep(eigene,tpPasst), lf=$.grep(fremde,tpPasst);
  var h='';
  if(le.length){
    h+='<div class="tp-liste">';
    $.each(le,function(_,t){
      var frei=parseInt(t.freigegeben,10)?1:0;
      h+=tpZeileHtml2(t,
        '<button class="i-btn i-btn-p i-btn-sm tp-aus-vorlage" data-id="'+t.id+'">Plan daraus erstellen</button>'
        +'<button class="i-btn i-btn-g i-btn-sm tp-ed" data-id="'+t.id+'">Bearbeiten</button>'
        +'<button class="i-btn i-btn-g i-btn-sm tp-freigeben" data-id="'+t.id+'" data-freigegeben="'+frei+'">'+(frei?'Zurückziehen':'Freigeben')+'</button>'
        +'<button class="i-btn i-btn-r i-btn-sm tp-loeschen" data-id="'+t.id+'" aria-label="Löschen">Löschen</button>');
    });
    h+='</div>';
  } else h+=tpLeerHinweis(eigene,'Noch keine eigenen Vorlagen. Einen Plan ansehen und „Als Vorlage speichern" wählen — oder „+ Neue Vorlage".');
  if(lf.length){
    h+='<div class="tp-unterkopf">Von anderen Trainern</div><div class="tp-liste">';
    $.each(lf,function(_,t){
      h+=tpZeileHtml2(t,
        '<button class="i-btn i-btn-p i-btn-sm tp-aus-vorlage" data-id="'+t.id+'">Plan daraus erstellen</button>'
        +'<button class="i-btn i-btn-g i-btn-sm tp-ansehen" data-id="'+t.id+'">Ansehen</button>','von '+(t.ersteller_name||'—'));
    });
    h+='</div>';
  }
  $('#tp-liste-vorlagen').html(h);
  $('#tp-vorlagen-zahl').text(eigene.length+fremde.length||'');
}

function renderTpFreigegeben(){
  var alle=$.grep(TP.freigegeben,function(t){return !tpIstVorlage(t);}), l=$.grep(alle,tpPasst);
  if(!l.length){$('#tp-liste-freigegeben').html(tpLeerHinweis(alle,'Aktuell hat niemand einen Trainingsplan freigegeben.'));return;}
  var h='<div class="tp-liste">';
  $.each(l,function(_,t){
    h+=tpZeileHtml2(t,
      '<button class="i-btn i-btn-g i-btn-sm tp-ansehen" data-id="'+t.id+'">Ansehen</button>'
      +'<button class="i-btn i-btn-g i-btn-sm tp-kopieren" data-id="'+t.id+'">Kopieren</button>','von '+(t.ersteller_name||'—'));
  });
  $('#tp-liste-freigegeben').html(h+'</div>');
}

// ── Kopieren, Als Vorlage, Plan aus Vorlage ───────────────────────────
function tpKopieren(id,alsVorlage,$btn,danach){
  var txt=$btn?$btn.text():'';
  if($btn)$btn.beschaeftigt('Wird kopiert…');
  return ajax('lsv07i_tp_kopieren',{id:id,als_vorlage:alsVorlage?1:0}).done(function(r){
    if(!r||!r.success){toast((r&&r.data&&r.data.message)||'Fehler.','err');return;}
    loadTpListe();
    if(danach)danach(r.data);
  }).always(function(){ if($btn)$btn.frei(txt); });
}
/** Neu angelegten Plan gleich im Editor öffnen. */
function tpEditorOeffnen(id){ $('<button class="tp-ed" hidden>').attr('data-id',id).appendTo('body').trigger('click').remove(); }
$(document).on('click','.tp-kopieren',function(){
  tpKopieren($(this).data('id'),false,$(this),function(d){ toast('Kopie angelegt: „'+d.titel+'"'+(d.pdfs?' (mit '+d.pdfs+' PDF'+(d.pdfs===1?'':'s')+')':'')+'.'); closeModal('m-tp-view'); tpEditorOeffnen(d.id); });
});
$(document).on('click','.tp-aus-vorlage',function(){
  tpKopieren($(this).data('id'),false,$(this),function(d){ toast('Plan aus der Vorlage angelegt.'); closeModal('m-tp-view'); tpEditorOeffnen(d.id); });
});
$(document).on('click','#tp-view-vorlage',function(){
  if(!TP.aktuell)return;
  tpKopieren(TP.aktuell.id,true,$(this),function(){ toast('Als Vorlage gespeichert — zu finden unter „Vorlagen".'); closeModal('m-tp-view'); $('.tp-subtab[data-tpsub="vorlagen"]').trigger('click'); });
});
$(document).on('click','#tp-view-kopie',function(){
  if(!TP.aktuell)return;
  tpKopieren(TP.aktuell.id,false,$(this),function(d){ toast('Kopie angelegt: „'+d.titel+'".'); closeModal('m-tp-view'); tpEditorOeffnen(d.id); });
});

// ── Schlagworte im Editor ─────────────────────────────────────────────
/* Unter dem Feld stehen die schon benutzten Schlagworte, die noch
   fehlen — ein Tipp hängt eins an. */
function tpSchlagwortVorschlaege(){
  var da=$.map(tpSchlagwortListe($('#tp-schlagworte').val()),function(w){return w.toLowerCase();});
  var l=$.grep(TP.tagsBekannt||[],function(w){return $.inArray(w.toLowerCase(),da)<0;}).slice(0,12);
  $('#tp-schlagwort-vorschlaege').html($.map(l,function(w){return '<button type="button" class="tp-tag tp-tag-knopf" data-tag="'+esc(w)+'">+ '+esc(w)+'</button>';}).join(''));
}
$(document).on('input','#tp-schlagworte',tpSchlagwortVorschlaege);
$(document).on('click','.tp-tag-knopf',function(){
  var l=tpSchlagwortListe($('#tp-schlagworte').val()); l.push($(this).data('tag'));
  $('#tp-schlagworte').val(l.join(', ')); tpSchlagwortVorschlaege(); tpuMerken();
});

// ── Papierkorb (seit 9.26.0) ─────────────────────────────────────────
function loadTpPapierkorb(){
  skel($('#tp-liste-papierkorb'),'rows',2);
  ajax('lsv07i_tp_papierkorb').done(function(r){
    if(!r||!r.success){toast((r&&r.data&&r.data.message)||'Fehler beim Laden.','err');return;}
    var l=r.data.plaene||[];
    if(!l.length){$('#tp-liste-papierkorb').html('<div class="i-hint">Der Papierkorb ist leer.</div>');return;}
    var h='<div class="tp-liste">';
    $.each(l,function(_,t){
      var meta=tpMetaText(t); meta.push('gelöscht '+pdfDe((t.geloescht_am||'').slice(0,10)),'bleibt bis '+pdfDe(t.endet_am||''));
      h+='<div class="tp-zeile tp-zeile-korb">'
        +'<div class="tp-zeile-haupt"><span class="tp-zeile-titel">'+esc(t.titel)+'</span><span class="tp-zeile-meta">'+esc(meta.join(' · '))+'</span></div>'
        +'<div class="tp-zeile-akt">'
        +'<button class="i-btn i-btn-p i-btn-sm tp-wiederherstellen" data-id="'+t.id+'">Wiederherstellen</button>'
        +'<button class="i-btn i-btn-r i-btn-sm tp-endgueltig" data-id="'+t.id+'">Endgültig löschen</button>'
        +'</div></div>';
    });
    $('#tp-liste-papierkorb').html(h+'</div>');
  }).fail(function(xhr){$('#tp-liste-papierkorb').html('<span class="i-muted">'+esc(errMsg(xhr))+'</span>');});
}
function tpWiederherstellen(id,$btn){
  if($btn)$btn.beschaeftigt('Wird geholt…');
  return ajax('lsv07i_tp_wiederherstellen',{id:id}).done(function(r){
    if(r&&r.success){toast('Trainingsplan wiederhergestellt.');$('#tp-rueck').prop('hidden',true).empty();loadTpListe();if($('#tp-tab-korb').hasClass('on'))loadTpPapierkorb();}
    else toast((r&&r.data&&r.data.message)||'Fehler.','err');
  }).always(function(){ if($btn)$btn.frei('Wiederherstellen'); });
}
$(document).on('click','.tp-wiederherstellen',function(){ tpWiederherstellen($(this).data('id'),$(this)); });
$(document).on('click','#tp-rueck-knopf',function(){ tpWiederherstellen($(this).data('id'),$(this)); });
$(document).on('click','#tp-rueck-zu',function(){ $('#tp-rueck').prop('hidden',true).empty(); });
$(document).on('click','.tp-endgueltig',function(){
  if(!confirm('Diesen Trainingsplan endgültig löschen? Das lässt sich nicht rückgängig machen.'))return;
  var id=$(this).data('id');
  ajax('lsv07i_tp_endgueltig',{id:id}).done(function(r){
    if(r&&r.success){toast('Trainingsplan endgültig gelöscht.');loadTpListe();loadTpPapierkorb();}
    else toast((r&&r.data&&r.data.message)||'Fehler.','err');
  });
});

// ── Session-Zeile im Editor ─────────────────────────────────────────
/* Mm:ss ↔ Sekunden für den Countdown einer Session. „3", „3:00", „90s"
   und „1:30" werden verstanden; leer oder Unsinn ergibt 0 (kein Countdown). */
function tpZeitInSek(t){
  t=String(t||'').trim().toLowerCase().replace(/\s+/g,'');
  if(!t)return 0;
  var m=t.match(/^(\d{1,2}):([0-5]\d)$/); if(m)return (+m[1])*60+(+m[2]);
  m=t.match(/^(\d{1,4})s$/); if(m)return +m[1];
  m=t.match(/^(\d{1,2})(min)?$/); if(m)return (+m[1])*60;
  return 0;
}
function tpSekInZeit(n){ n=Math.max(0,Math.round(n||0)); return Math.floor(n/60)+':'+tpvZwei(n%60); }

/* Felder einer Session aus der Editor-Zeile lesen — EINE Stelle für
   Speichern und „Als Vorlage speichern". */
function tpSessionAusZeile($r){
  var w={};
  if($r.find('.tp-s-countdown-an').is(':checked')){
    var sek=tpZeitInSek($r.find('.tp-s-countdown').val());
    if(sek>0)w.countdown=sek;
  }
  if($r.find('.tp-s-stoppuhr').is(':checked'))w.stoppuhr=1;
  w.badeuhr=$r.find('.tp-s-badeuhr').is(':checked')?1:0;   // 9.45.0: Badeuhr nur, wenn angehakt
  if($r.find('.tp-s-start').is(':checked')){
    w.start=1;
    var sc=tpStartCfgAusZeile($r).cfg;
    $.each(TPW_ST_FELD,function(f,key){ if(isFinite(sc[f])) w[key]=sc[f]; });
  }
  var ab=tpSekFeld($r.find('.tp-s-abgang').val());
  return {
    anzahl:$r.find('.tp-s-anzahl').val().trim(),
    strecke:$r.find('.tp-s-strecke').val().trim(),
    abgang:(ab>0&&ab<=TP_MAX_ABGANG)?ab:0,
    intensitaet:String($r.find('.tp-s-intensitaet').val()||''),
    beschreibung:$r.find('.tp-s-beschreibung').val(),
    ausruestung:$r.find('.tp-s-ausruestung').val().trim(),
    kommentar:$r.find('.tp-s-kommentar').val(),
    videos:$.grep(String($r.find('.tp-s-videos').val()||'').split(/[\r\n]+/),function(u){return $.trim(u)!=='';}).map($.trim),
    werkzeuge:w
  };
}

/* Startsignal-Vorgaben im Editor: Pause, Runden, Starts je Runde, Abstand
   der Starts (Sekunden), Abstand der Runden (m:ss). Im Vollbild lassen sie
   sich für den Moment anpassen. */
function tpStartCfgHtml(w){
  var c=tpwStCfg(w||{});
  var feld=function(f,cls,wert,extra){
    var g=TPW_ST[f];
    return '<label class="i-tp-st-feld"><span>'+esc(g.name)+'</span>'
      +(f==='rabst'
        ?'<input type="text" class="i-ctl '+cls+'" value="'+esc(wert)+'" placeholder="z.B. 1:45" inputmode="numeric" data-no-save>'
        :'<input type="number" class="i-ctl '+cls+'" value="'+esc(wert)+'" min="'+g.min+'" max="'+g.max+'" step="1" inputmode="numeric" data-no-save>')
      +(extra?'<span class="i-lbl-hint">'+extra+'</span>':'')+'</label>';
  };
  return '<div class="i-tp-st-cfg"'+(w&&w.start?'':' style="display:none"')+'>'
    +feld('pause','tp-s-st-pause',c.pause,'Sekunden')
    +feld('runden','tp-s-st-runden',c.runden,'')
    +feld('starts','tp-s-st-starts',c.starts,'')
    +feld('sabst','tp-s-st-sabst',c.sabst,'Sekunden')
    +feld('rabst','tp-s-st-rabst',tpSekInZeit(c.rabst),'von Rundenstart zu Rundenstart')
    +'</div>';
}
$(document).on('change','.tp-s-start',function(){ $(this).closest('.i-tp-session-row').find('.i-tp-st-cfg').toggle(this.checked); });
/** Zeitfeld in Sekunden: „1:45" = 105, „90" = 90 s, „90s" = 90 s. */
function tpSekFeld(t){
  t=String(t||'').trim().toLowerCase().replace(/\s+/g,'');
  var m=t.match(/^(\d{1,3}):([0-5]\d)$/); if(m) return (+m[1])*60+(+m[2]);
  m=t.match(/^(\d{1,4})s?$/); if(m) return +m[1];
  return 0;
}
/** Startsignal-Vorgaben aus der Zeile lesen; null, wenn etwas nicht stimmt. */
function tpStartCfgAusZeile($r){
  var zahl=function(cls){ var v=String($r.find(cls).val()||'').trim(); return v===''?NaN:+v; };
  var c={pause:zahl('.tp-s-st-pause'),runden:zahl('.tp-s-st-runden'),starts:zahl('.tp-s-st-starts'),
         sabst:zahl('.tp-s-st-sabst'),rabst:tpSekFeld($r.find('.tp-s-st-rabst').val())};
  var fehler=null;
  $.each(['pause','runden','starts','sabst','rabst'],function(_,f){
    var g=TPW_ST[f], v=c[f];
    if(f==='rabst'&&c.runden<=1&&!v){ c.rabst=g.std; return; }
    if(!isFinite(v)||Math.floor(v)!==v||v<g.min||v>g.max){
      fehler={feld:'.tp-s-st-'+f,text:g.name+': bitte '+g.min+' bis '+(f==='rabst'?tpSekInZeit(g.max):g.max)+(f==='rabst'?' (m:ss)':'')+' angeben.'};
      return false;
    }
  });
  if(!fehler&&c.runden>1&&c.rabst<tpwStMinRabst(c)){
    fehler={feld:'.tp-s-st-rabst',text:'Der Abstand der Runden muss mindestens '+tpSekInZeit(tpwStMinRabst(c))+' sein — so lange dauern die Starts einer Runde.'};
  }
  return {cfg:c,fehler:fehler};
}

function tpSessionZeile(s,offen){
  s=s||{anzahl:'',strecke:'',beschreibung:'',ausruestung:'',kommentar:''};
  var w=s.werkzeuge||{}, vids=$.isArray(s.videos)?s.videos:[];
  var ab=parseInt(s.abgang,10)||0, ints=s.intensitaet||'';
  var opt='<option value="">—</option>';
  $.each(TP_INT_KURZ,function(k,l){ opt+='<option value="'+k+'"'+(k===ints?' selected':'')+' title="'+esc(TP_INT[k])+'">'+esc(l)+'</option>'; });
  /* Seit 9.26.0 eingeklappt: Oben steht je Session nur eine Zeile
     (Nummer, „8× 100m Freistil", Abgang, Intensität, Meter). Ein Tipp
     klappt sie auf — immer nur eine zur Zeit. Selten Gebrauchtes
     (Kommentar, Videos, Vollbild) liegt darin noch einmal eingeklappt.
     Farben und Abstände stehen in style.css (.i-tp-session-row). */
  return '<div class="i-tp-session-row tp-ed-zeile'+(offen?' offen':'')+'" data-art="session">'
    +'<div class="i-tp-session-kopf">'
    +'<button type="button" class="tp-s-umschalten" aria-expanded="'+(offen?'true':'false')+'">'
    +'<span class="tp-session-nr"></span>'
    +'<span class="tp-s-titel"></span>'
    +'<span class="tp-s-chips"></span>'
    +'<span class="tp-s-pfeil" aria-hidden="true">&#9662;</span>'
    +'</button>'
    +'<div class="tp-s-aktionen">'
    +'<button type="button" class="i-btn i-btn-g i-btn-sm tp-session-up" title="Nach oben" aria-label="Nach oben">&#8593;</button>'
    +'<button type="button" class="i-btn i-btn-g i-btn-sm tp-session-down" title="Nach unten" aria-label="Nach unten">&#8595;</button>'
    +'<button type="button" class="i-btn i-btn-g i-btn-sm tp-session-kopie" title="Duplizieren" aria-label="Duplizieren">&#10697;</button>'
    +'<button type="button" class="i-btn i-btn-r i-btn-sm tp-session-del" title="Entfernen" aria-label="Entfernen">&#10005;</button>'
    +'</div></div>'
    +'<div class="i-tp-session-inhalt">'
    +'<div class="tp-s-raster">'
    +'<label class="tp-s-feld tp-s-feld-k"><span class="i-lbl">Anzahl</span><input type="text" class="i-ctl tp-s-anzahl" value="'+esc(s.anzahl)+'" placeholder="z.B. 8x"></label>'
    +'<label class="tp-s-feld tp-s-feld-l"><span class="i-lbl">Strecke</span><input type="text" class="i-ctl tp-s-strecke" value="'+esc(s.strecke)+'" placeholder="z.B. 100m Freistil"></label>'
    +'<label class="tp-s-feld tp-s-feld-k"><span class="i-lbl">Abgang</span><input type="text" class="i-ctl tp-s-abgang" value="'+(ab?tpSekInZeit(ab):'')+'" placeholder="z.B. 1:45" inputmode="numeric"></label>'
    +'<label class="tp-s-feld tp-s-feld-m"><span class="i-lbl">Intensität</span><select class="i-ctl tp-s-intensitaet">'+opt+'</select></label>'
    +'</div>'
    +'<label class="tp-s-feld"><span class="i-lbl">Ausrüstung</span><input type="text" class="i-ctl tp-s-ausruestung" value="'+esc(s.ausruestung)+'" placeholder="z.B. Paddles, Pull-Buoy"></label>'
    +'<label class="tp-s-feld"><span class="i-lbl">Beschreibung</span><textarea class="i-ctl tp-s-beschreibung" rows="2" placeholder="z.B. locker einschwimmen, Fokus auf Technik">'+esc(s.beschreibung)+'</textarea></label>'
    +'<details class="tp-s-extras"><summary>Kommentar, Videos, Vollbild <span class="tp-s-extras-info"></span></summary>'
    +'<label class="i-lbl">Kommentar</label>'
    +'<textarea class="i-ctl tp-s-kommentar" rows="2" placeholder="Zusätzliche Hinweise">'+esc(s.kommentar)+'</textarea>'
    +'<label class="i-lbl">Videos <span class="i-lbl-hint" style="display:inline">(Links, einer pro Zeile — YouTube, Vimeo oder eine Videodatei; höchstens 5)</span></label>'
    +'<textarea class="i-ctl tp-s-videos" rows="2" placeholder="https://www.youtube.com/watch?v=…" data-no-save>'+esc(vids.join('\n'))+'</textarea>'
    +'<label class="i-lbl">Im Vollbild anzeigen</label>'
    +'<div class="i-tp-werkzeuge">'
    +'<label><input type="checkbox" class="tp-s-countdown-an"'+(w.countdown?' checked':'')+'> Countdown</label> '
    +'<input type="text" class="i-ctl tp-s-countdown" value="'+(w.countdown?tpSekInZeit(w.countdown):'')+'" placeholder="z.B. 3:00" style="width:90px;display:inline-block">'
    +'<label><input type="checkbox" class="tp-s-stoppuhr"'+(w.stoppuhr?' checked':'')+'> Stoppuhr</label>'
    +'<label><input type="checkbox" class="tp-s-start"'+(w.start?' checked':'')+'> Startsignal <span class="i-lbl-hint" style="display:inline">(langer Pfiff: bereitmachen, kurzer Pfiff je Start)</span></label>'
    +'<label><input type="checkbox" class="tp-s-badeuhr"'+(tpBadeuhrAn(w)?' checked':'')+'> Badeuhr</label>'
    +'</div>'
    +tpStartCfgHtml(w)
    +'</details>'
    +'<div class="tp-s-fuss"><button type="button" class="i-btn i-btn-g i-btn-sm tp-session-vorlage" title="Als Vorlage speichern">Als Vorlage speichern</button></div>'
    +'</div>'
    +'</div>';
}

function tpSessionsNeuNummerieren(){
  $('#tp-sessions-liste .i-tp-session-row').each(function(i){
    $(this).find('.tp-session-nr').text(i+1);
    tpSZusammenfassen($(this));
  });
  tpGliederungZeigen();
  tpUmfangZeigen();
}

// ── Gliederung im Editor: Abschnitte und Serien (seit 9.27.0) ────────
/* Neben den Sessions stehen eigene Zeilen: Abschnitt (Überschrift),
   Serie (Beginn, mit Wiederholungen) und Ende der Serie. Sessions
   zwischen Beginn und Ende gehören zur Serie und werden eingerückt.
   Serien stehen nicht ineinander, ein Abschnitt nie in einer Serie —
   deshalb springen Abschnitt- und Serienzeilen beim Verschieben nicht
   übereinander. Dieselbe Regel prüft der Server. */
var TP_ABSCHNITTE=['Einschwimmen','Hauptteil','Ausschwimmen'];
function tpAktionen(art){
  var plus=(art==='abschnitt'||art==='serie')?'<button type="button" class="i-btn i-btn-g i-btn-sm tp-ed-plus" title="Session hier hinzufügen" aria-label="Session hier hinzufügen">+</button>':'';
  return '<div class="tp-s-aktionen">'+plus
    +'<button type="button" class="i-btn i-btn-g i-btn-sm tp-session-up" title="Nach oben" aria-label="Nach oben">&#8593;</button>'
    +'<button type="button" class="i-btn i-btn-g i-btn-sm tp-session-down" title="Nach unten" aria-label="Nach unten">&#8595;</button>'
    +(art==='serie_ende'?'':'<button type="button" class="i-btn i-btn-r i-btn-sm tp-ed-weg" title="'+(art==='serie'?'Serie auflösen (Sessions bleiben)':'Überschrift entfernen (Sessions bleiben)')+'" aria-label="Entfernen">&#10005;</button>')
    +'</div>';
}
function tpMarkerZeile(art,d){
  d=d||{};
  if(art==='abschnitt'){
    return '<div class="tp-ed-zeile tp-ed-abschnitt" data-art="abschnitt">'
      +'<input type="text" class="i-ctl tp-s-abschnitt" list="tp-abschnitt-namen" maxlength="80" value="'+esc(d.titel||'')+'" placeholder="Abschnitt, z. B. Hauptteil" aria-label="Abschnitt">'
      +'<span class="tp-ed-umfang"></span>'+tpAktionen('abschnitt')+'</div>';
  }
  if(art==='serie'){
    var w=parseInt(d.wdh,10); if(!(w>=1&&w<=99))w=2;
    return '<div class="tp-ed-zeile tp-ed-serie" data-art="serie">'
      +'<span class="tp-ed-serie-marke">Serie</span>'
      +'<input type="number" class="i-ctl tp-s-wdh" min="1" max="99" step="1" value="'+w+'" inputmode="numeric" aria-label="Wiederholungen der Serie">'
      +'<span class="tp-ed-mal">&times;</span>'
      +'<input type="text" class="i-ctl tp-s-serie-titel" maxlength="80" value="'+esc(d.titel||'')+'" placeholder="Name (optional)" aria-label="Name der Serie">'
      +'<span class="tp-ed-umfang"></span>'+tpAktionen('serie')+'</div>';
  }
  return '<div class="tp-ed-zeile tp-ed-serie-ende" data-art="serie_ende"><span class="tp-ed-serie-ende-txt">Ende der Serie</span>'+tpAktionen('serie_ende')+'</div>';
}
/** Zeile für einen Eintrag der Gliederung (vom Server oder aus dem Verlauf). */
function tpZeileHtml(z,offen){
  var art=(z&&z.art)||'session';
  return art==='session'?tpSessionZeile(z,offen):tpMarkerZeile(art,z);
}
function tpWdhWert($z){ var w=parseInt($z.find('.tp-s-wdh').val(),10); return (w>=1&&w<=99)?w:2; }
/** Sessions des Editors mit Serien-Faktor (für Umfang und Anzeige). */
function tpEditorSessions(){
  var out=[], wdh=0, abschnitt='';
  $('#tp-sessions-liste > .tp-ed-zeile').each(function(){
    var $z=$(this), art=$z.data('art');
    if(art==='abschnitt'){ abschnitt=$.trim($z.find('.tp-s-abschnitt').val()); return; }
    if(art==='serie'){ wdh=tpWdhWert($z); return; }
    if(art==='serie_ende'){ wdh=0; return; }
    out.push({anzahl:$z.find('.tp-s-anzahl').val(),strecke:$z.find('.tp-s-strecke').val(),serie_wdh:wdh,abschnitt:abschnitt,$z:$z});
  });
  return out;
}
/** Einrücken, Meter je Abschnitt und Serie. */
function tpGliederungZeigen(){
  var $alle=$('#tp-sessions-liste > .tp-ed-zeile');
  var inSerie=false, $serie=null, $abschnitt=null, mSerie=0, mAbschnitt=0;
  var setze=function($z,m){ if($z)$z.find('.tp-ed-umfang').text(m?tpMeterText(m):''); };
  $alle.each(function(){
    var $z=$(this), art=$z.data('art');
    if(art==='abschnitt'){ setze($abschnitt,mAbschnitt); $abschnitt=$z; mAbschnitt=0; return; }
    if(art==='serie'){ inSerie=true; $serie=$z; mSerie=0; return; }
    if(art==='serie_ende'){ if($serie){ var f=tpWdhWert($serie); setze($serie,mSerie*f); mAbschnitt+=mSerie*f; } inSerie=false; $serie=null; return; }
    $z.toggleClass('tp-in-serie',inSerie);
    var m=tpSessionMeter($z.find('.tp-s-anzahl').val(),$z.find('.tp-s-strecke').val())||0;
    if(inSerie)mSerie+=m; else mAbschnitt+=m;
  });
  if($serie){ var f2=tpWdhWert($serie); setze($serie,mSerie*f2); mAbschnitt+=mSerie*f2; }
  setze($abschnitt,mAbschnitt);
}
/** Darf Zeile $a mit ihrem Nachbarn $b tauschen? */
function tpTauschErlaubt($a,$b){
  var a=$a.data('art'), b=$b.data('art');
  var marke=function(x){ return x==='serie'||x==='serie_ende'; };
  if(marke(a)&&(marke(b)||b==='abschnitt'))return false;
  if(a==='abschnitt'&&marke(b))return false;
  return true;
}
/** Zeilen für den Server: Sessions mit ihren Feldern, dazu Abschnitte und Serien. */
function tpGliederungAusEditor(){
  var out=[];
  $('#tp-sessions-liste > .tp-ed-zeile').each(function(){
    var $z=$(this), art=$z.data('art');
    if(art==='abschnitt') out.push({art:'abschnitt',titel:$.trim($z.find('.tp-s-abschnitt').val())});
    else if(art==='serie') out.push({art:'serie',wdh:tpWdhWert($z),titel:$.trim($z.find('.tp-s-serie-titel').val())});
    else if(art==='serie_ende') out.push({art:'serie_ende'});
    else out.push($.extend({art:'session'},tpSessionAusZeile($z)));
  });
  return out;
}
/** Neuer Plan: die drei üblichen Abschnitte, die erste Session offen. */
function tpStandardGliederung(){
  return tpMarkerZeile('abschnitt',{titel:TP_ABSCHNITTE[0]})+tpSessionZeile(null,true)
    +tpMarkerZeile('abschnitt',{titel:TP_ABSCHNITTE[1]})+tpMarkerZeile('abschnitt',{titel:TP_ABSCHNITTE[2]});
}
$(document).on('input change','#tp-sessions-liste .tp-ed-abschnitt input,#tp-sessions-liste .tp-ed-serie input',function(){
  tpGliederungZeigen(); tpUmfangZeigen(); tpuSpaeter();
});
/* „+" an Abschnitt bzw. Serie: neue Session an deren Ende. */
$(document).on('click','.tp-ed-plus',function(){
  tpuMerken();
  var $z=$(this).closest('.tp-ed-zeile'), art=$z.data('art'), $ziel=$z, $n=$z.next('.tp-ed-zeile');
  if(art==='serie'){ while($n.length&&$n.data('art')!=='serie_ende'){ $ziel=$n; $n=$n.next('.tp-ed-zeile'); } }
  else { while($n.length&&$n.data('art')!=='abschnitt'){ $ziel=$n; $n=$n.next('.tp-ed-zeile'); } }
  var $neu=$(tpSessionZeile()).insertAfter($ziel);
  tpSOeffnen($neu,true); tpSessionsNeuNummerieren(); tpuMerken();
  $neu.find('.tp-s-anzahl').trigger('focus');
});
/* Abschnitt entfernen: nur die Überschrift. Serie auflösen: Beginn und
   Ende weg, die Sessions bleiben. */
$(document).on('click','.tp-ed-weg',function(){
  tpuMerken();
  var $z=$(this).closest('.tp-ed-zeile');
  if($z.data('art')==='serie'){
    var $n=$z.next('.tp-ed-zeile');
    while($n.length&&$n.data('art')!=='serie_ende')$n=$n.next('.tp-ed-zeile');
    $n.remove();
  }
  $z.remove();
  tpSessionsNeuNummerieren(); tpuMerken();
});
$('#tp-abschnitt-add').on('click',function(){
  tpuMerken();
  var $neu=$(tpMarkerZeile('abschnitt',{})).appendTo('#tp-sessions-liste');
  tpSessionsNeuNummerieren(); tpuMerken();
  $neu.find('.tp-s-abschnitt').trigger('focus');
});
$('#tp-serie-add').on('click',function(){
  tpuMerken();
  var $l=$('#tp-sessions-liste');
  $l.append(tpMarkerZeile('serie',{wdh:3}));
  var $neu=$(tpSessionZeile()).appendTo($l);
  $l.append(tpMarkerZeile('serie_ende'));
  tpSOeffnen($neu,true); tpSessionsNeuNummerieren(); tpuMerken();
  $neu.find('.tp-s-anzahl').trigger('focus');
});

// ── Intensität, Abgang, Umfang (seit 9.26.0) ─────────────────────────
var TP_INT={REKOM:'Kompensation',GA1:'Grundlagenausdauer 1',GA2:'Grundlagenausdauer 2',EB:'Entwicklungsbereich',SA:'Schnelligkeitsausdauer',S:'Schnelligkeit',TECH:'Technik'};
var TP_INT_KURZ={REKOM:'REKOM · locker',GA1:'GA1 · Grundlage',GA2:'GA2 · Grundlage',EB:'EB · Entwicklung',SA:'SA · Schn.-Ausd.',S:'S · Sprint',TECH:'Technik'};
var TP_LAGE={F:'Freistil',R:'Rücken',B:'Brust',S:'Schmetterling',L:'Lagen',BEINE:'Beine',ARME:'Arme','':'ohne Lage'};
var TP_LAGE_REIHE=['F','R','B','S','L','BEINE','ARME',''];
var TP_MAX_ABGANG=5999;

/* Meter und Lage aus Anzahl und Strecke. DIESELBEN Regeln wie im Server
   (LSV07I_Ajax_Trainingsplan::anzahl_faktor/strecke_meter/strecke_lage);
   beide werden gegen dieselben Beispiele geprüft. Keine Lookbehinds —
   ältere iPhones kennen sie nicht, und ein unbekanntes Muster im Code
   legte die ganze Seite lahm. */
function tpAnzahlFaktor(a){
  a=String(a==null?'':a).trim().toLowerCase();
  if(!a)return 1;
  var m=a.match(/^(\d{1,3}(?:\s*[x×*]\s*\d{1,3})*)\s*[x×*]?$/);
  if(!m)return null;
  var f=1; $.each(m[1].split(/\s*[x×*]\s*/),function(_,z){f*=parseInt(z,10);});
  return f>=1?f:null;
}
var TP_MULT='(?:(\\d{1,3})\\s*[x×*]\\s*)?(?:(\\d{1,3})\\s*[x×*]\\s*)?';
var TP_RE_M1=new RegExp(TP_MULT+'(\\d{2,5})\\s*(?:m|meter)(?![a-zäöüß])');
var TP_RE_M2=new RegExp('^'+TP_MULT+'(\\d{2,5})(?=\\s|$)(?!\\s*(?:min|sek|sec|std|stunde)|\\s*s(?![a-zäöüß]))');
function tpStreckeMeter(s){
  s=String(s==null?'':s).trim().toLowerCase();
  if(!s)return null;
  var m=s.match(TP_RE_M1)||s.match(TP_RE_M2);
  if(!m)return null;
  var v=parseInt(m[3],10);
  if(m[1])v*=parseInt(m[1],10);
  if(m[2])v*=parseInt(m[2],10);
  return (v>=1&&v<=20000)?v:null;
}
function tpStreckeLage(s){
  s=String(s==null?'':s);
  var vor='(?:^|[^\\p{L}])', nach='(?![\\p{L}])';
  var tok=function(gross,bel){
    if(new RegExp(vor+'(?:'+gross+')'+nach,'u').test(s))return true;
    return !!bel&&new RegExp(vor+'(?:'+bel+')'+nach,'iu').test(s);
  };
  if(/bein/i.test(s))return 'BEINE';
  if(new RegExp(vor+'(arme|armzug|pull)','iu').test(s))return 'ARME';
  if(/lagen/i.test(s)||tok('L|IM','la'))return 'L';
  if(/schmetterling|delfin|delphin|butterfly/i.test(s)||tok('S','sm|de|del|fly'))return 'S';
  if(new RegExp('rücken|ruecken','iu').test(s)||tok('R','rü|ru'))return 'R';
  if(/brust/i.test(s)||tok('B','br'))return 'B';
  if(/freistil|kraul/i.test(s)||tok('F|K','fr|kr'))return 'F';
  return '';
}
function tpSessionMeter(anzahl,strecke){
  var f=tpAnzahlFaktor(anzahl), m=tpStreckeMeter(strecke);
  if(f===null||m===null)return null;
  var v=f*m; return v<=100000?v:null;
}
function tpMeterText(m){ return String(m).replace(/\B(?=(\d{3})+(?!\d))/g,'.')+'\u00a0m'; }
/** Umfang einer Session-Liste: gesamt, je Lage, Sessions ohne Meterangabe. */
function tpUmfang(sessions){
  var u={gesamt:0,lagen:{},ohne:0};
  $.each(sessions||[],function(_,s){
    if(!s.anzahl&&!s.strecke)return;
    var m=tpSessionMeter(s.anzahl,s.strecke);
    if(m===null){u.ohne++;return;}
    m*=Math.max(1,parseInt(s.serie_wdh,10)||1);
    var l=tpStreckeLage(s.strecke);
    u.gesamt+=m; u.lagen[l]=(u.lagen[l]||0)+m;
  });
  return u;
}
function tpUmfangHtml(u){
  if(!u.gesamt&&!u.ohne)return '';
  var teile=[];
  $.each(TP_LAGE_REIHE,function(_,l){ if(u.lagen[l])teile.push('<span class="tp-u-lage">'+esc(TP_LAGE[l])+' '+tpMeterText(u.lagen[l])+'</span>'); });
  return '<strong class="tp-u-gesamt">'+tpMeterText(u.gesamt)+'</strong>'
    +(teile.length>1||(teile.length===1&&!u.lagen[''])?' '+teile.join(''):'')
    +(u.ohne?'<span class="tp-u-ohne">'+u.ohne+' Session'+(u.ohne===1?'':'s')+' ohne Meterangabe</span>':'');
}
function tpUmfangZeigen(){
  var h=tpUmfangHtml(tpUmfang(tpEditorSessions()));
  $('#tp-umfang').html(h?'<span class="tp-u-label">Umfang</span>'+h:'').prop('hidden',!h);
}
function tpIntChip(k){ return k?'<span class="tp-chip tp-int tp-int-'+esc(k)+'" title="'+esc(TP_INT[k]||'')+'">'+esc(k==='TECH'?'Technik':k)+'</span>':''; }
/** Kopfzeile einer eingeklappten Session neu schreiben. */
function tpSZusammenfassen($r){
  var an=$.trim($r.find('.tp-s-anzahl').val()), st=$.trim($r.find('.tp-s-strecke').val());
  var titel=[an,st].filter(Boolean).join(' ');
  if(!titel){ var b=$.trim($r.find('.tp-s-beschreibung').val()); titel=b?b.split(/\n/)[0].slice(0,60):''; }
  $r.find('.tp-s-titel').text(titel||'Neue Session').toggleClass('tp-s-leer',!titel);
  var ch='', ab=tpSekFeld($r.find('.tp-s-abgang').val());
  if(ab>0&&ab<=TP_MAX_ABGANG)ch+='<span class="tp-chip" title="Abgangszeit">&#9201; '+tpSekInZeit(ab)+'</span>';
  ch+=tpIntChip($r.find('.tp-s-intensitaet').val());
  var m=tpSessionMeter(an,st); if(m)ch+='<span class="tp-chip tp-chip-m">'+tpMeterText(m)+'</span>';
  var ex=[];
  if($.trim($r.find('.tp-s-kommentar').val()))ex.push('Kommentar');
  var nv=$.grep(String($r.find('.tp-s-videos').val()||'').split(/[\r\n]+/),function(u){return $.trim(u)!=='';}).length;
  if(nv)ex.push(nv===1?'1 Video':nv+' Videos');
  if($r.find('.tp-s-countdown-an').is(':checked'))ex.push('Countdown');
  if($r.find('.tp-s-stoppuhr').is(':checked'))ex.push('Stoppuhr');
  if($r.find('.tp-s-start').is(':checked'))ex.push('Startsignal');
  if(ex.length)ch+='<span class="tp-chip tp-chip-ex" title="'+esc(ex.join(', '))+'">+'+ex.length+'</span>';
  $r.find('.tp-s-chips').html(ch);
  $r.find('.tp-s-extras-info').text(ex.length?'· '+ex.join(', '):'');
}
/** Eine Session aufklappen (die anderen zu) oder zuklappen. */
function tpSOeffnen($r,auf){
  $('#tp-sessions-liste .i-tp-session-row.offen').not($r).removeClass('offen').find('.tp-s-umschalten').attr('aria-expanded','false');
  $r.toggleClass('offen',auf).find('.tp-s-umschalten').attr('aria-expanded',auf?'true':'false');
}
$(document).on('click','.tp-s-umschalten',function(){
  var $r=$(this).closest('.i-tp-session-row'); tpSOeffnen($r,!$r.hasClass('offen'));
  if($r.hasClass('offen'))$r.find('.tp-s-anzahl').trigger('focus');
});
/* Abgang und Anzahl stellen das Startsignal vor: Runden = Anzahl,
   Abstand der Runden = Abgang. Im Feld lässt sich beides anpassen. */
$(document).on('input','#tp-sessions-liste .tp-s-abgang',function(){
  var v=tpSekFeld(this.value); if(v>0&&v<=TPW_ST.rabst.max)$(this).closest('.i-tp-session-row').find('.tp-s-st-rabst').val(tpSekInZeit(v));
});
$(document).on('input','#tp-sessions-liste .tp-s-anzahl',function(){
  var f=tpAnzahlFaktor(this.value); if(f&&f>=TPW_ST.runden.min&&f<=TPW_ST.runden.max)$(this).closest('.i-tp-session-row').find('.tp-s-st-runden').val(f);
});
$(document).on('input change','#tp-sessions-liste input,#tp-sessions-liste textarea,#tp-sessions-liste select',function(){
  tpSZusammenfassen($(this).closest('.i-tp-session-row'));
  if($(this).is('.tp-s-anzahl,.tp-s-strecke'))tpUmfangZeigen();
  tpuSpaeter();
});
$(document).on('input','#tp-titel,#tp-schlagworte',function(){ tpuSpaeter(); });

// ── Rückgängig / Wiederholen im Editor (seit 9.26.0) ────────────────
/* Jeder Stand des Editors (Titel + alle Felder aller Sessions) wird als
   Text gemerkt: nach jedem Hinzufügen, Entfernen, Verschieben, Einfügen
   sofort, beim Tippen kurz nach der letzten Taste. „Rückgängig" holt
   den vorigen Stand zurück, „Wiederholen" den nächsten. Höchstens 100
   Stände; beim Öffnen des Editors beginnt die Liste neu. */
var TPU={stapel:[],pos:-1,timer:null};
function tpuSchluessel(el){ var m=String(el.className||'').match(/(?:^|\s)(tp-s-[a-z0-9-]+)/); return m?m[1]:null; }
function tpuZustand(){
  var rows=[];
  $('#tp-sessions-liste > .tp-ed-zeile').each(function(){
    var f={_art:$(this).data('art')};
    $(this).find('input,textarea,select').each(function(){
      var k=tpuSchluessel(this); if(!k)return;
      f[k]=this.type==='checkbox'?this.checked:this.value;
    });
    rows.push(f);
  });
  return JSON.stringify({titel:$('#tp-titel').val(),schlagworte:$('#tp-schlagworte').val(),rows:rows});
}
function tpuKnoepfe(){
  $('#tp-undo').prop('disabled',TPU.pos<=0);
  $('#tp-redo').prop('disabled',TPU.pos>=TPU.stapel.length-1);
}
function tpuMerken(){
  clearTimeout(TPU.timer); TPU.timer=null;
  var z=tpuZustand();
  if(TPU.stapel[TPU.pos]===z){tpuKnoepfe();return;}
  TPU.stapel=TPU.stapel.slice(0,TPU.pos+1);
  TPU.stapel.push(z);
  if(TPU.stapel.length>100)TPU.stapel.shift();
  TPU.pos=TPU.stapel.length-1;
  tpuKnoepfe();
}
function tpuSpaeter(){ clearTimeout(TPU.timer); TPU.timer=setTimeout(tpuMerken,400); }
function tpuStart(){ clearTimeout(TPU.timer); TPU.stapel=[]; TPU.pos=-1; tpuMerken(); }
function tpuSetzen(z){
  var d=JSON.parse(z), offen=$('#tp-sessions-liste > .tp-ed-zeile').index($('#tp-sessions-liste .i-tp-session-row.offen'));
  $('#tp-titel').val(d.titel);
  $('#tp-schlagworte').val(d.schlagworte||''); tpSchlagwortVorschlaege();
  var h=''; $.each(d.rows,function(_,r){ h+=tpZeileHtml({art:r._art}); });
  var $l=$('#tp-sessions-liste').html(h);
  $l.children('.tp-ed-zeile').each(function(i){
    var f=d.rows[i];
    $(this).find('input,textarea,select').each(function(){
      var k=tpuSchluessel(this); if(!k||!(k in f))return;
      if(this.type==='checkbox')this.checked=!!f[k]; else this.value=f[k];
    });
    $(this).find('.i-tp-st-cfg').toggle($(this).find('.tp-s-start').is(':checked'));
  });
  if(offen>=0){ var $o=$l.children('.tp-ed-zeile').eq(Math.min(offen,d.rows.length-1)); if($o.is('.i-tp-session-row'))tpSOeffnen($o,true); }
  tpSessionsNeuNummerieren();
}
function tpuZurueck(){ tpuMerken(); if(TPU.pos<=0)return; TPU.pos--; tpuSetzen(TPU.stapel[TPU.pos]); tpuKnoepfe(); }
function tpuVor(){ tpuMerken(); if(TPU.pos>=TPU.stapel.length-1)return; TPU.pos++; tpuSetzen(TPU.stapel[TPU.pos]); tpuKnoepfe(); }
$(document).on('click','#tp-undo',tpuZurueck);
$(document).on('click','#tp-redo',tpuVor);
/* Strg/⌘+Z und Strg+Umschalt+Z bzw. Strg+Y — nur außerhalb von
   Textfeldern: Dort bleibt das gewohnte Rückgängig des Browsers. */
$(document).on('keydown',function(e){
  if(!$('#m-tp').hasClass('open')||!(e.ctrlKey||e.metaKey)||e.altKey)return;
  if($(e.target).is('input[type=text],input:not([type]),input[type=number],textarea'))return;
  var k=String(e.key||'').toLowerCase();
  if(k==='z'&&!e.shiftKey){e.preventDefault();tpuZurueck();}
  else if((k==='z'&&e.shiftKey)||k==='y'){e.preventDefault();tpuVor();}
});

function tpEditorNeu(alsVorlage){
  TP.neuVorlage=!!alsVorlage;
  $('#tp-id').val('');
  $('#tp-titel').val('');
  $('#tp-schlagworte').val(''); tpSchlagwortVorschlaege();
  $('#m-tp-ttl').text(alsVorlage?'Neue Vorlage':'Neuer Trainingsplan');
  $('#tp-sessions-liste').html(tpStandardGliederung());
  tpSessionsNeuNummerieren();
  TP.dateien=[];TP.pendingPdf=null;
  tpDateienRendern();
  openModal('m-tp');
  tpuStart();
}
$('#tp-neu').on('click',function(){ tpEditorNeu(false); });
$(document).on('click','#tp-neu-vorlage',function(){ tpEditorNeu(true); });

$(document).on('click','.tp-ed',function(){
  var id=$(this).data('id');
  ajax('lsv07i_tp_get',{id:id}).done(function(r){
    if(!r||!r.success){toast((r&&r.data&&r.data.message)||'Fehler.','err');return;}
    var d=r.data;
    if(!d.kann_bearbeiten){toast('Dieser Trainingsplan gehört jemand anderem.','err');return;}
    $('#tp-id').val(d.id);
    TP.neuVorlage=false;
    $('#tp-titel').val(d.titel);
    $('#tp-schlagworte').val(d.schlagworte||''); tpSchlagwortVorschlaege();
    $('#m-tp-ttl').text(parseInt(d.ist_vorlage,10)?'Vorlage bearbeiten':'Trainingsplan bearbeiten');
    var gl=$.isArray(d.gliederung)&&d.gliederung.length?d.gliederung:d.sessions;
    var h='';$.each(gl,function(_,z){h+=tpZeileHtml(z);});
    $('#tp-sessions-liste').html(h||tpSessionZeile(null,true));
    $('#tp-sessions-liste .i-tp-st-cfg').each(function(){ $(this).toggle($(this).closest('.i-tp-session-row').find('.tp-s-start').is(':checked')); });
    tpSessionsNeuNummerieren();
    TP.dateien=d.dateien||[];TP.pendingPdf=null;
    tpDateienRendern();
    openModal('m-tp');
    tpuStart();
  });
});

// ── PDFs am Plan (Editor) ────────────────────────────────────────────
function tpDateienRendern(){
  var h='';
  $.each(TP.dateien,function(_,f){
    h+='<div class="i-tp-datei">'
      +'<span class="i-tp-datei-name">'+esc(f.dateiname)+'</span>'
      +'<span class="i-muted" style="font-size:12px">'+tpGroesse(f.groesse)+'</span>'
      +'<button type="button" class="i-btn i-btn-r i-btn-sm tp-datei-del" data-id="'+f.id+'">Löschen</button>'
      +'</div>';
  });
  // Beim Anlegen gibt es noch keine Plan-ID, an der eine Datei hängen
  // könnte. Statt abzulehnen merken wir die Datei vor und laden sie direkt
  // nach dem Speichern hoch — so bleibt das Anlegen ein Arbeitsschritt.
  if(TP.pendingPdf){
    h+='<div class="i-tp-datei">'
      +'<span class="i-tp-datei-name">'+esc(TP.pendingPdf.name)+'</span>'
      +'<span class="i-muted" style="font-size:12px">wird beim Speichern hochgeladen</span>'
      +'<button type="button" class="i-btn i-btn-r i-btn-sm tp-datei-pending-del">Entfernen</button>'
      +'</div>';
  }
  if(!h)h='<div class="i-muted" style="font-size:12px">Noch keine PDF hinterlegt.</div>';
  $('#tp-datei-liste').html(h);
}

function tpDateiUpload(datei,planId){
  var fd=new FormData();
  fd.append('action','lsv07i_tp_datei_upload');
  fd.append('nonce',LSV07I.nonce);
  fd.append('plan_id',planId);
  fd.append('datei',datei);
  return $.ajax({url:LSV07I.ajax_url,type:'POST',data:fd,processData:false,contentType:false,dataType:'json',timeout:30000});
}

$(document).on('change','#tp-datei-input',function(){
  var datei=this.files&&this.files[0];
  this.value='';
  if(!datei)return;
  if(datei.type!=='application/pdf'){toast('Nur PDF-Dateien sind erlaubt.','err');return;}
  if(datei.size>20*1024*1024){toast('Datei ist zu groß (maximal 20 MB).','err');return;}
  if(TP.dateien.length+(TP.pendingPdf?1:0)>=20){toast('Mehr als 20 PDFs je Plan sind nicht vorgesehen.','err');return;}

  var planId=parseInt($('#tp-id').val(),10)||0;
  if(!planId){TP.pendingPdf=datei;tpDateienRendern();return;}

  $('#tp-datei-liste').css('opacity',.6);
  tpDateiUpload(datei,planId).done(function(r){
    if(!r||!r.success){toast((r&&r.data&&r.data.message)||'Upload fehlgeschlagen.','err');return;}
    TP.dateien=r.data.dateien||[];
    tpDateienRendern();
    toast(r.data.message||'PDF hochgeladen.');
  }).fail(function(xhr){toast(errMsg(xhr),'err');})
    .always(function(){$('#tp-datei-liste').css('opacity','');});
});

$(document).on('click','.tp-datei-pending-del',function(){
  TP.pendingPdf=null;tpDateienRendern();
});

$(document).on('click','.tp-datei-del',function(){
  if(!confirm('PDF wirklich löschen?'))return;
  var id=$(this).data('id');
  $('#tp-datei-liste').css('opacity',.6);
  ajax('lsv07i_tp_datei_delete',{id:id}).done(function(r){
    if(!r||!r.success){toast((r&&r.data&&r.data.message)||'Fehler.','err');return;}
    TP.dateien=r.data.dateien||[];
    tpDateienRendern();
    toast('PDF gelöscht.');
  }).fail(function(xhr){toast(errMsg(xhr),'err');})
    .always(function(){$('#tp-datei-liste').css('opacity','');});
});

$('#tp-session-add').on('click',function(){
  tpuMerken();
  var $neu=$(tpSessionZeile()).appendTo('#tp-sessions-liste');
  tpSOeffnen($neu,true);
  tpSessionsNeuNummerieren();
  tpuMerken();
  $neu.find('.tp-s-anzahl').trigger('focus');
});
/* Entfernen ohne Rückfrage — „Rückgängig" holt die Session zurück. */
$(document).on('click','.tp-session-del',function(){
  if($('#tp-sessions-liste .i-tp-session-row').length<=1){toast('Mindestens eine Session ist nötig.','err');return;}
  tpuMerken();
  $(this).closest('.i-tp-session-row').remove();
  tpSessionsNeuNummerieren();
  tpuMerken();
  toast('Session entfernt — mit „Rückgängig" zurückholen.');
});
$(document).on('click','.tp-session-kopie',function(){
  tpuMerken();
  var $row=$(this).closest('.i-tp-session-row');
  var $neu=$(tpSessionZeile()).insertAfter($row);
  $row.find('input,textarea,select').each(function(){
    var k=tpuSchluessel(this); if(!k)return;
    var $z=$neu.find('.'+k).first(); if(!$z.length)return;
    if(this.type==='checkbox')$z.prop('checked',this.checked); else $z.val(this.value);
  });
  $neu.find('.i-tp-st-cfg').toggle($neu.find('.tp-s-start').is(':checked'));
  tpSOeffnen($neu,true);
  tpSessionsNeuNummerieren();
  tpuMerken();
});
$(document).on('click','.tp-session-up',function(){
  tpuMerken();
  var $row=$(this).closest('.tp-ed-zeile');
  var $prev=$row.prev('.tp-ed-zeile');
  if($prev.length&&tpTauschErlaubt($row,$prev))$row.insertBefore($prev);
  tpSessionsNeuNummerieren();
  tpuMerken();
});
$(document).on('click','.tp-session-down',function(){
  tpuMerken();
  var $row=$(this).closest('.tp-ed-zeile');
  var $next=$row.next('.tp-ed-zeile');
  if($next.length&&tpTauschErlaubt($row,$next))$row.insertAfter($next);
  tpSessionsNeuNummerieren();
  tpuMerken();
});

$('#tp-save').on('click',function(){
  var titel=$('#tp-titel').val().trim();
  if(!titel){feldFehler('Bitte einen Titel angeben.','#tp-titel');return;}
  var sessions=[];
  var zeitFehler=false, startFehler=null, abgangFehler=null;
  $('#tp-sessions-liste .i-tp-session-row').each(function(){
    var $r=$(this);
    var abt=$.trim($r.find('.tp-s-abgang').val()), abs=tpSekFeld(abt);
    if(!abgangFehler&&abt&&!(abs>0&&abs<=TP_MAX_ABGANG))abgangFehler=$r;
    if($r.find('.tp-s-countdown-an').is(':checked')&&!tpZeitInSek($r.find('.tp-s-countdown').val()))zeitFehler=$r.find('.tp-s-countdown');
    if(!zeitFehler&&!startFehler&&$r.find('.tp-s-start').is(':checked')){
      var sf=tpStartCfgAusZeile($r).fehler;
      if(sf)startFehler={text:sf.text,$f:$r.find(sf.feld)};
    }
    sessions.push(tpSessionAusZeile($r));
  });
  /* Fehler in einer eingeklappten Session: erst aufklappen, sonst sähe
     man das rot markierte Feld nicht. */
  var zeigen=function($f){ var $r=$f.closest('.i-tp-session-row'); tpSOeffnen($r,true); if($f.closest('.tp-s-extras').length)$f.closest('.tp-s-extras').prop('open',true); return $f; };
  if(abgangFehler){feldFehler('Abgang bitte als m:ss angeben, z. B. 1:45 (höchstens 99:59).',zeigen(abgangFehler.find('.tp-s-abgang')));return;}
  if(zeitFehler){feldFehler('Bitte beim Countdown eine Dauer angeben, z. B. 3:00.',zeigen(zeitFehler));return;}
  if(startFehler){feldFehler(startFehler.text,zeigen(startFehler.$f));return;}
  // Ein reiner PDF-Plan (eingescannt) ist gültig — dann dürfen die Sessions
  // leer bleiben. Sonst braucht es mindestens eine ausgefüllte Session.
  var hatPdf=TP.dateien.length>0||!!TP.pendingPdf;
  var leer=sessions.every(function(s){return !s.anzahl&&!s.strecke&&!s.beschreibung&&!s.ausruestung&&!s.kommentar&&!s.abgang&&!s.intensitaet;});
  if(leer&&!hatPdf){toast('Bitte mindestens eine Session mit Inhalt anlegen oder eine PDF hochladen.','err');return;}
  var $b=$(this).beschaeftigt('Speichern…');
  var fertig=function(){$b.frei('Speichern');};
  var abschluss=function(){closeModal('m-tp');toast('Trainingsplan gespeichert.');loadTpListe();fertig();};

  ajax('lsv07i_tp_save',{
    id:$('#tp-id').val(),titel:titel,sessions_json:JSON.stringify(tpGliederungAusEditor()),
    schlagworte:$('#tp-schlagworte').val(),ist_vorlage:TP.neuVorlage?1:0,
    pdf_folgt:TP.pendingPdf?1:0
  }).done(function(r){
    if(!r||!r.success){toast((r&&r.data&&r.data.message)||'Fehler.','err');fertig();return;}
    var pending=TP.pendingPdf;
    if(!pending){abschluss();return;}
    // Vorgemerkte PDF gehört jetzt an den gespeicherten Plan.
    TP.pendingPdf=null;
    $b.text('PDF wird hochgeladen…');
    tpDateiUpload(pending,r.data.id).done(function(u){
      if(!u||!u.success){
        toast('Trainingsplan gespeichert, aber die PDF konnte nicht hochgeladen werden: '
          +((u&&u.data&&u.data.message)||'unbekannter Fehler'),'err');
        // Plan-ID setzen, damit ein zweiter Versuch direkt hier möglich ist.
        $('#tp-id').val(r.data.id);
        loadTpListe();fertig();return;
      }
      abschluss();
    }).fail(function(xhr){
      toast('Trainingsplan gespeichert, aber die PDF konnte nicht hochgeladen werden: '+errMsg(xhr),'err');
      $('#tp-id').val(r.data.id);
      loadTpListe();fertig();
    });
  }).fail(function(xhr){toast(errMsg(xhr),'err');fertig();});
});

$(document).on('click','.tp-freigeben',function(){
  var id=$(this).data('id'),ziel=$(this).data('freigegeben')?0:1;
  ajax('lsv07i_tp_freigeben',{id:id,freigegeben:ziel}).done(function(r){
    if(r&&r.success){toast(ziel?'Trainingsplan freigegeben.':'Freigabe zurückgezogen.');if(ziel)schrittWeiter('Freigegeben');loadTpListe();}
    else toast((r&&r.data&&r.data.message)||'Fehler.','err');
  });
});

/* Löschen ohne Rückfrage: Der Plan geht in den Papierkorb, und oben
   steht sofort „Rückgängig". Zurückholen geht 30 Tage lang. */
$(document).on('click','.tp-loeschen',function(){
  var id=$(this).data('id');
  ajax('lsv07i_tp_loeschen',{id:id}).done(function(r){
    if(r&&r.success){
      $('#tp-rueck').html('<span>„'+esc(r.data.titel)+'" liegt im Papierkorb.</span>'
        +'<button type="button" class="i-btn i-btn-p i-btn-sm" id="tp-rueck-knopf" data-id="'+parseInt(r.data.id,10)+'">Rückgängig</button>'
        +'<button type="button" class="tp-rueck-zu" id="tp-rueck-zu" aria-label="Hinweis schließen">&#10005;</button>').prop('hidden',false);
      loadTpListe();
    }
    else toast((r&&r.data&&r.data.message)||'Fehler.','err');
  });
});

// ── Plan wählen und auf einen Tag legen (seit 9.27.0) ─────────────────
/* Ein Fenster für Mannschaftsbuch und Planung: eigene und freigegebene
   Pläne (keine Vorlagen) mit Suche. */
var TPW_WAHL={fertig:null};
function tpZuordnen(mann,datum,planId){
  return ajax('lsv07i_tp_zuordnen',{mannschaft_id:mann,datum:datum,plan_id:planId||0}).done(function(r){
    if(!r||!r.success)toast((r&&r.data&&r.data.message)||'Fehler.','err');
  });
}
function tpPlanWahl(titel,fertig){
  TPW_WAHL.fertig=fertig;
  $('#m-tp-wahl-ttl').text(titel);
  $('#tp-wahl-suche').val('');
  openModal('m-tp-wahl');
  var zeigen=function(){ tpPlanWahlListe(); setTimeout(function(){ $('#tp-wahl-suche').trigger('focus'); },50); };
  if(TP.geladenAm&&Date.now()-TP.geladenAm<60000){ zeigen(); return; }
  skel($('#tp-wahl-liste'),'rows',3);
  ajax('lsv07i_tp_liste').done(function(r){
    if(!r||!r.success){ $('#tp-wahl-liste').html('<span class="i-muted">Die Pläne konnten nicht geladen werden.</span>'); return; }
    TP.eigene=r.data.eigene||[]; TP.freigegeben=r.data.freigegeben||[]; TP.geladenAm=Date.now();
    zeigen();
  });
}
function tpPlanWahlListe(){
  var q=$.trim($('#tp-wahl-suche').val()).toLowerCase();
  var passt=function(t){ return !tpIstVorlage(t)&&(!q||(t.titel+' '+(t.schlagworte||'')+' '+(t.ersteller_name||'')).toLowerCase().indexOf(q)>=0); };
  var gruppe=function(name,l,mitName){
    l=$.grep(l,passt); if(!l.length) return '';
    return '<div class="tp-unterkopf">'+esc(name)+'</div><div class="tp-liste">'+$.map(l,function(t){
      return '<button type="button" class="tp-zeile tp-wahl-plan" data-id="'+t.id+'"><span class="tp-zeile-haupt">'
        +'<span class="tp-zeile-titel">'+esc(t.titel)+'</span>'
        +'<span class="tp-zeile-meta">'+esc(tpMetaText(t,mitName?'von '+(t.ersteller_name||'—'):null).join(' · '))+tpSchlagwortChips(t)+'</span></span></button>';
    }).join('')+'</div>';
  };
  var h=gruppe('Meine Pläne',TP.eigene,false)+gruppe('Freigegeben',TP.freigegeben,true);
  $('#tp-wahl-liste').html(h||'<div class="i-hint">'+(q?'Kein Plan passt zur Suche.':'Noch keine Pläne. Erst unter Schwimmen → Trainingsplan einen anlegen.')+'</div>');
}
$(document).on('input','#tp-wahl-suche',tpPlanWahlListe);
$(document).on('click','.tp-wahl-plan',function(){
  var f=TPW_WAHL.fertig, $b=$(this); if(!f) return;
  $b.css('opacity',.6);
  $.when(f(parseInt($b.data('id'),10))).always(function(){ $b.css('opacity',''); closeModal('m-tp-wahl'); TPW_WAHL.fertig=null; });
});

// ── Wochen- und Saisonplanung (seit 9.27.0) ───────────────────────────
/* Kalender je Mannschaft über die Saison: je Woche die Trainingstage
   aus den Trainingszeiten, darauf die gelegten Pläne, rechts geplant
   gegen Ziel. Ein Tipp auf „+ Plan" legt einen Plan, das Zielfeld
   speichert beim Verlassen. */
var TPK={daten:null,lauf:0};
var TP_WT=['','Mo','Di','Mi','Do','Fr','Sa','So'];
var TPK_KEY='lsv07i_tpk_wahl';
function tpkWahlLesen(){ try{ return JSON.parse(localStorage.getItem(TPK_KEY)||'{}')||{}; }catch(e){ return {}; } }
function tpkWahlMerken(){ try{ localStorage.setItem(TPK_KEY,JSON.stringify({m:$('#tpk-mann').val(),s:$('#tpk-saison').val()})); }catch(e){} }
function loadTpKalender(erst){
  var w=tpkWahlLesen(), lauf=++TPK.lauf;
  var mann=erst?(w.m||''):($('#tpk-mann').val()||''), saison=erst?(w.s||''):($('#tpk-saison').val()||'');
  skel($('#tpk-wochen'),'rows',4);
  ajax('lsv07i_tp_kalender',{mannschaft_id:mann,saison_id:saison}).done(function(r){
    if(lauf!==TPK.lauf) return;
    if(!r||!r.success){
      if(erst&&mann){ try{ localStorage.removeItem(TPK_KEY); }catch(e){} loadTpKalender(true); return; }
      $('#tpk-wochen').html('<div class="i-notice i-notice-r">'+esc((r&&r.data&&r.data.message)||'Fehler.')+'</div>'); return;
    }
    var d=r.data; TPK.daten=d;
    var hm='<option value="">Mannschaft wählen…</option>';
    $.each(d.mannschaften||[],function(_,m){ hm+='<option value="'+m.id+'">'+esc(m.name)+'</option>'; });
    $('#tpk-mann').html(hm).val(String(mann||''));
    if(!$('#tpk-mann').val()&&d.mannschaften&&d.mannschaften.length===1){ $('#tpk-mann').val(String(d.mannschaften[0].id)); loadTpKalender(false); return; }
    var hs='<option value="">Laufende Saison</option>';
    $.each(d.saisons||[],function(_,s){ hs+='<option value="'+s.id+'">'+esc(s.name)+(s.aktiv?' (aktiv)':'')+'</option>'; });
    $('#tpk-saison').html(hs).val(String(saison||''));
    tpkZeichnen();
  }).fail(function(xhr){ if(lauf===TPK.lauf)$('#tpk-wochen').html('<div class="i-notice i-notice-r">'+esc(errMsg(xhr))+'</div>'); });
}
$(document).on('change','#tpk-mann,#tpk-saison',function(){ tpkWahlMerken(); loadTpKalender(false); });
function tpkProzent(g,z){ return z?Math.min(100,Math.round(g*100/z)):0; }
function tpkBalken(g,z){
  var p=tpkProzent(g,z), cls=!z?'':(p>=100?' voll':(p>=75?' gut':''));
  return '<span class="tpk-balken'+cls+'" role="img" aria-label="'+(z?p+' % vom Ziel':'kein Ziel')+'"><span style="width:'+(z?p:0)+'%"></span></span>';
}
function tpkZeichnen(){
  var d=TPK.daten;
  if(!d||!$('#tpk-mann').val()){ $('#tpk-summe').empty().prop('hidden',true); $('#tpk-wochen').html('<div class="i-hint">'+((d&&d.mannschaften&&!d.mannschaften.length)?'Dir ist keine Mannschaft zugeordnet.':'Bitte eine Mannschaft wählen.')+'</div>'); return; }
  var s=d.summe||{ziel:0,geplant:0};
  $('#tpk-summe').prop('hidden',false).html(
    '<span class="tpk-s-titel">'+esc(d.saison?d.saison.name:'Ohne Saison')+'</span>'
    +'<span>Geplant <strong id="tpk-s-geplant">'+tpMeterText(s.geplant)+'</strong></span>'
    +'<span>Ziel <strong id="tpk-s-ziel">'+(s.ziel?tpMeterText(s.ziel):'—')+'</strong></span>'
    +tpkBalken(s.geplant,s.ziel)
    +(d.wochentage&&d.wochentage.length?'<span class="i-muted">Trainingstage: '+$.map(d.wochentage,function(w){return TP_WT[w];}).join(', ')+'</span>':'<span class="i-muted">Keine Trainingszeiten in dieser Saison — Tage entstehen über das Mannschaftsbuch.</span>'));
  var h='', jetzt=tpkMontag(d.heute);
  $.each(d.wochen||[],function(wi,w){
    var cls=w.montag===jetzt?' jetzt':(w.montag<jetzt?' vorbei':'');
    var bis=tpkPlusTage(w.montag,6);
    h+='<div class="tpk-woche'+cls+'" data-montag="'+w.montag+'">'
      +'<div class="tpk-kopf"><span class="tpk-kw">KW '+w.kw+'</span><span class="tpk-datum">'+pdfDe(w.montag).slice(0,6)+'–'+pdfDe(bis).slice(0,6)+'</span>'
      +'<span class="tpk-soll"><span class="tpk-geplant">'+tpMeterText(w.geplant)+'</span> / '
      +'<input type="text" class="i-ctl tpk-ziel" inputmode="numeric" maxlength="6" value="'+(w.ziel||'')+'" placeholder="Ziel" aria-label="Ziel in Metern, KW '+w.kw+'" data-alt="'+(w.ziel||'')+'"> m'
      +tpkBalken(w.geplant,w.ziel)
      +'<button type="button" class="tpk-ziel-weiter" title="Dieses Ziel für alle folgenden Wochen übernehmen" aria-label="Ziel für folgende Wochen übernehmen">&#8615;</button></span></div>'
      +'<div class="tpk-tage">';
    if(!w.tage.length)h+='<span class="i-muted tpk-keine">kein Training</span>';
    $.each(w.tage,function(_,t){
      var p=t.plan;
      h+='<div class="tpk-tag'+(t.training?'':' extra')+(p?' belegt':'')+'" data-datum="'+t.datum+'">'
        +'<span class="tpk-tag-name">'+TP_WT[t.wochentag]+' '+pdfDe(t.datum).slice(0,6)+'</span>'
        +(p?'<button type="button" class="tpk-plan" data-datum="'+t.datum+'"><span class="tpk-plan-titel">'+esc(p.titel)+'</span>'+(p.umfang_m?'<span class="tpk-plan-m">'+tpMeterText(p.umfang_m)+'</span>':'')+'</button>'
          +'<span class="tpk-tag-akt"><button type="button" class="tpk-wechseln" data-datum="'+t.datum+'" title="Anderer Plan" aria-label="Anderer Plan">&#8644;</button><button type="button" class="tpk-weg" data-datum="'+t.datum+'" title="Plan vom Tag nehmen" aria-label="Plan vom Tag nehmen">&#10005;</button></span>'
          :'<button type="button" class="tpk-legen" data-datum="'+t.datum+'">+ Plan</button>')
        +'</div>';
    });
    h+='</div></div>';
  });
  $('#tpk-wochen').html(h||'<div class="i-hint">Keine Wochen in diesem Zeitraum.</div>');
  var $j=$('#tpk-wochen .tpk-woche.jetzt');
  /* Die laufende Woche oben in der Liste — die Liste scrollt für sich,
     Mannschaft, Saison und Summe bleiben stehen. */
  var box=document.getElementById('tpk-wochen');
  if($j.length&&box){ box.scrollTop=Math.max(0,$j[0].offsetTop-box.offsetTop-6); }
}
function tpkMontag(datum){ var t=String(datum||'').split('-'); if(t.length<3)return ''; var d=new Date(+t[0],+t[1]-1,+t[2]); d.setDate(d.getDate()-((d.getDay()+6)%7)); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }
function tpkPlusTage(datum,n){ var t=datum.split('-'); var d=new Date(+t[0],+t[1]-1,+t[2]); d.setDate(d.getDate()+n); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }
$(document).on('click','.tpk-legen,.tpk-wechseln',function(){
  var datum=$(this).data('datum'), mann=$('#tpk-mann').val();
  tpPlanWahl('Plan für '+TP_WT[(new Date(datum+'T12:00:00').getDay()+6)%7+1]+' '+pdfDe(datum)+' wählen',function(id){
    return tpZuordnen(mann,datum,id).done(function(r){ if(r&&r.success){ toast('Plan gelegt.'); loadTpKalender(false); } });
  });
});
$(document).on('click','.tpk-weg',function(){
  tpZuordnen($('#tpk-mann').val(),$(this).data('datum'),0).done(function(r){ if(r&&r.success){ toast('Plan vom Tag genommen.'); loadTpKalender(false); } });
});
$(document).on('click','.tpk-plan',function(){
  ajax('lsv07i_tp_tag_plan',{mannschaft_id:$('#tpk-mann').val(),datum:$(this).data('datum')}).done(function(r){
    if(r&&r.success&&r.data.plan)tpAnsichtZeigen(r.data.plan,{ausZuordnung:true});
    else toast((r&&r.data&&r.data.message)||'Der Plan ist nicht mehr da.','err');
  });
});
/* Ziel speichern, sobald das Feld verlassen wird (oder Enter). */
function tpkZielSpeichern($f,bis){
  var v=$.trim($f.val()).replace(/\./g,'');
  if(v!==''&&!/^\d{1,6}$/.test(v)){ feldFehler('Das Ziel bitte als ganze Meter angeben, z. B. 5000.',$f); return; }
  if(!bis&&v===String($f.data('alt')||''))return;
  var montag=$f.closest('.tpk-woche').data('montag');
  ajax('lsv07i_tp_ziel_save',{mannschaft_id:$('#tpk-mann').val(),woche:montag,meter:v||0,bis:bis||''}).done(function(r){
    if(!r||!r.success){ toast((r&&r.data&&r.data.message)||'Fehler.','err'); return; }
    if(bis){ toast('Ziel für '+r.data.wochen+' Wochen übernommen.'); loadTpKalender(false); return; }
    $f.data('alt',v);
    var w=$.grep(TPK.daten.wochen,function(x){return x.montag===montag;})[0];
    if(w){ w.ziel=parseInt(v,10)||0; TPK.daten.summe.ziel=0; $.each(TPK.daten.wochen,function(_,x){TPK.daten.summe.ziel+=x.ziel;}); }
    $f.siblings('.tpk-balken').replaceWith(tpkBalken(w?w.geplant:0,w?w.ziel:0));
    $('#tpk-s-ziel').text(TPK.daten.summe.ziel?tpMeterText(TPK.daten.summe.ziel):'—');
    $('#tpk-summe .tpk-balken').replaceWith(tpkBalken(TPK.daten.summe.geplant,TPK.daten.summe.ziel));
  });
}
$(document).on('change','.tpk-ziel',function(){ tpkZielSpeichern($(this)); });
$(document).on('keydown','.tpk-ziel',function(e){ if(e.key==='Enter'){ e.preventDefault(); $(this).trigger('change'); } });
$(document).on('click','.tpk-ziel-weiter',function(){
  var $f=$(this).siblings('.tpk-ziel'), d=TPK.daten;
  if(!$.trim($f.val())){ feldFehler('Erst ein Ziel für diese Woche eintragen.',$f); return; }
  var letzte=d.wochen[d.wochen.length-1].montag;
  if(!confirm('Dieses Ziel für diese und alle folgenden Wochen bis zum Ende der Saison übernehmen?'))return;
  tpkZielSpeichern($f,letzte);
});

// ── Vorlagen: Session speichern, in beliebigen Plan wieder einfügen,
//    für andere Trainer freigeben ────────────────────────────────────
var TPV={eigene:[],freigegeben:[]};

function loadTpVorlagenPicker(){
  skel($('#tpv-liste-eigene'),'rows',2);
  $('#tpv-liste-freigegeben').html('<div class="i-laedt i-spin">Wird geladen…</div>');
  ajax('lsv07i_tpv_liste').done(function(r){
    if(!r||!r.success){toast((r&&r.data&&r.data.message)||'Fehler.','err');return;}
    TPV.eigene=r.data.eigene||[];TPV.freigegeben=r.data.freigegeben||[];
    renderTpvEigene();renderTpvFreigegeben();
  });
}

function tpvLabel(v){
  var l=[v.anzahl,v.strecke].filter(Boolean).join(' × ')||(v.beschreibung||'').slice(0,40)||'Vorlage';
  var z=[]; if(parseInt(v.abgang,10))z.push('Abgang '+tpSekInZeit(v.abgang)); if(v.intensitaet)z.push(v.intensitaet==='TECH'?'Technik':v.intensitaet);
  return l+(z.length?' · '+z.join(' · '):'');
}

function renderTpvEigene(){
  if(!TPV.eigene.length){$('#tpv-liste-eigene').html('<div class="i-muted" style="font-size:12px">Noch keine eigenen Vorlagen — im Editor bei einer Session auf „Als Vorlage speichern" klicken.</div>');return;}
  var h='';
  $.each(TPV.eigene,function(_,v){
    var frei=parseInt(v.freigegeben,10)?1:0;
    h+='<div style="display:flex;align-items:center;gap:8px;padding:8px 10px;border:1px solid #e2e8f0;border-radius:8px;margin-bottom:6px">'
      +'<div class="tpv-einfuegen" data-id="'+v.id+'" data-quelle="eigene" style="flex:1;cursor:pointer;min-width:0">'
      +'<strong style="font-size:13px">'+esc(tpvLabel(v))+'</strong>'
      +(v.beschreibung?'<div class="i-muted" style="font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">'+esc(v.beschreibung)+'</div>':'')
      +'</div>'
      +'<button type="button" class="i-btn i-btn-g i-btn-sm tpv-freigeben" data-id="'+v.id+'" data-freigegeben="'+frei+'" style="flex-shrink:0">'+(frei?'Freigegeben':'Freigeben')+'</button>'
      +'<button type="button" class="i-btn i-btn-r i-btn-sm tpv-loeschen" data-id="'+v.id+'" style="flex-shrink:0">&#10005;</button>'
      +'</div>';
  });
  $('#tpv-liste-eigene').html(h);
}

function renderTpvFreigegeben(){
  if(!TPV.freigegeben.length){$('#tpv-liste-freigegeben').html('<div class="i-muted" style="font-size:12px">Aktuell keine freigegebenen Vorlagen anderer Trainer.</div>');return;}
  var h='';
  $.each(TPV.freigegeben,function(_,v){
    h+='<div class="tpv-einfuegen" data-id="'+v.id+'" data-quelle="freigegeben" style="display:flex;align-items:center;gap:8px;padding:8px 10px;border:1px solid #e2e8f0;border-radius:8px;margin-bottom:6px;cursor:pointer">'
      +'<div style="flex:1;min-width:0">'
      +'<strong style="font-size:13px">'+esc(tpvLabel(v))+'</strong>'
      +'<div class="i-muted" style="font-size:11px">von '+esc(v.ersteller_name||'?')+(v.beschreibung?' · '+esc(v.beschreibung):'')+'</div>'
      +'</div></div>';
  });
  $('#tpv-liste-freigegeben').html(h);
}

$('#tp-vorlage-einfuegen').on('click',function(){
  openModal('m-tp-vorlage');
  loadTpVorlagenPicker();
});

$(document).on('click','.tpv-einfuegen',function(){
  var id=$(this).data('id'),quelle=$(this).data('quelle');
  var liste=quelle==='eigene'?TPV.eigene:TPV.freigegeben;
  var v=null;$.each(liste,function(i,x){if(String(x.id)===String(id))v=x;});
  if(!v)return;
  tpuMerken();
  var $neu=$(tpSessionZeile({anzahl:v.anzahl,strecke:v.strecke,beschreibung:v.beschreibung,ausruestung:v.ausruestung,kommentar:v.kommentar,videos:v.videos,werkzeuge:v.werkzeuge,abgang:v.abgang,intensitaet:v.intensitaet})).appendTo('#tp-sessions-liste');
  tpSOeffnen($neu,true);
  tpSessionsNeuNummerieren();
  tpuMerken();
  closeModal('m-tp-vorlage');
  toast('Vorlage eingefügt.');
});

$(document).on('click','.tpv-freigeben',function(e){
  e.stopPropagation();
  var id=$(this).data('id'),ziel=$(this).data('freigegeben')?0:1;
  ajax('lsv07i_tpv_freigeben',{id:id,freigegeben:ziel}).done(function(r){
    if(r&&r.success){toast(ziel?'Vorlage freigegeben.':'Freigabe zurückgezogen.');if(ziel)schrittWeiter('Freigegeben');loadTpVorlagenPicker();}
    else toast((r&&r.data&&r.data.message)||'Fehler.','err');
  });
});

$(document).on('click','.tpv-loeschen',function(e){
  e.stopPropagation();
  if(!confirm('Diese Vorlage wirklich löschen?'))return;
  var id=$(this).data('id');
  ajax('lsv07i_tpv_loeschen',{id:id}).done(function(r){
    if(r&&r.success){toast('Vorlage gelöscht.');loadTpVorlagenPicker();}
    else toast((r&&r.data&&r.data.message)||'Fehler.','err');
  });
});

$(document).on('click','.tp-session-vorlage',function(){
  var $row=$(this).closest('.i-tp-session-row');
  if($row.find('.tp-s-start').is(':checked')){
    var sf=tpStartCfgAusZeile($row).fehler;
    if(sf){ feldFehler(sf.text,$row.find(sf.feld)); return; }
  }
  var s=tpSessionAusZeile($row);
  if(!s.anzahl&&!s.strecke&&!s.beschreibung&&!s.ausruestung&&!s.kommentar&&!s.videos.length&&!tpwHatWerkzeug(s.werkzeuge)&&!s.abgang&&!s.intensitaet){toast('Diese Session ist leer.','err');return;}
  // Als Text bzw. JSON verschicken — eindeutig für den Server.
  s.videos=s.videos.join('\n'); s.werkzeuge=JSON.stringify(s.werkzeuge);
  var $btn=$(this).beschaeftigt('Wird gespeichert…');
  ajax('lsv07i_tpv_save',s).done(function(r){
    if(r&&r.success)toast('Als Vorlage gespeichert.');
    else toast((r&&r.data&&r.data.message)||'Fehler.','err');
  }).always(function(){$btn.frei('Als Vorlage speichern');});
});

// ── Ansicht (im System) + PDF-Export ─────────────────────────────────
/* Gliederung für Ansicht, PDF und Vollbild: Wann beginnt vor Session i
   ein neuer Abschnitt bzw. eine neue Serie? Meter je Abschnitt und Serie
   gleich mit (Serien mal Wiederholungen). */
function tpGliederungInfo(sessions){
  var info={abschnittVor:{},serieVor:{},mSerie:{},mAbschnittAb:{}}, la=null, ls=0, start=null;
  $.each(sessions||[],function(i,s){
    var a=s.abschnitt||'', n=parseInt(s.serie_nr,10)||0, f=n?(parseInt(s.serie_wdh,10)||1):1;
    if(a&&a!==la){ info.abschnittVor[i]=a; start=i; }
    la=a;
    if(n&&n!==ls)info.serieVor[i]={wdh:f,titel:s.serie_titel||'',nr:n};
    ls=n;
    var m=(tpSessionMeter(s.anzahl,s.strecke)||0)*f;
    if(n)info.mSerie[n]=(info.mSerie[n]||0)+m;
    if(a&&start!==null)info.mAbschnittAb[start]=(info.mAbschnittAb[start]||0)+m;
  });
  return info;
}
function tpSerieText(sv){ return sv.wdh+'× Serie'+(sv.titel?' „'+sv.titel+'“':''); }

/** Ansicht eines Plans im Fenster. opt.ausZuordnung: über den Plan des
    Tages geöffnet — Kopieren und „Als Vorlage" nur, wenn der Plan der
    Person ohnehin offensteht. */
function tpAnsichtZeigen(d,opt){
  opt=opt||{};
  var r={data:d};
  TP.aktuell=d;
  var offen=!opt.ausZuordnung||d.kann_bearbeiten||parseInt(d.freigegeben,10)===1;
  $('#tp-view-kopie,#tp-view-vorlage').toggle(offen);
  $('#tp-view-vorlage').toggle(offen&&!parseInt(d.ist_vorlage,10));
  (function(){
    $('#m-tp-view-ttl').text(r.data.titel);
    var meta=(r.data.sessions.length)+' Session'+(r.data.sessions.length==1?'':'s');
    if(r.data.ersteller_name)meta+=' · von '+r.data.ersteller_name;
    var uh=tpUmfangHtml(tpUmfang(r.data.sessions));
    $('#tp-view-meta').html(esc(meta)+(uh?'<div class="tp-umfang tp-umfang-ansicht"><span class="tp-u-label">Umfang</span>'+uh+'</div>':''));
    var h='', gi=tpGliederungInfo(r.data.sessions);
    if(r.data.schlagworte)h+='<div class="tp-v-tags">'+tpSchlagwortChips(r.data)+'</div>';
    $.each(r.data.sessions,function(i,s){
      var sm=tpSessionMeter(s.anzahl,s.strecke), ab=parseInt(s.abgang,10)||0;
      if(gi.abschnittVor[i]!==undefined)h+='<div class="tp-v-abschnitt">'+esc(gi.abschnittVor[i])+(gi.mAbschnittAb[i]?'<span>'+tpMeterText(gi.mAbschnittAb[i])+'</span>':'')+'</div>';
      if(gi.serieVor[i])h+='<div class="tp-v-serie">'+esc(tpSerieText(gi.serieVor[i]))+(gi.mSerie[gi.serieVor[i].nr]?'<span>'+tpMeterText(gi.mSerie[gi.serieVor[i].nr])+'</span>':'')+'</div>';
      h+='<div class="tp-v-session'+(parseInt(s.serie_nr,10)?' tp-v-in-serie':'')+'" style="border-bottom:1px solid #e2e8f0;padding:12px 0'+(i===0&&gi.abschnittVor[i]===undefined&&!gi.serieVor[i]?';border-top:1px solid #e2e8f0':'')+'">'
        +'<div style="display:flex;gap:10px;align-items:baseline;flex-wrap:wrap">'
        +'<strong>'+(i+1)+'. '+esc([s.anzahl,s.strecke].filter(Boolean).join(' · '))+'</strong>'
        +(ab?'<span class="tp-chip">&#9201; Abgang '+tpSekInZeit(ab)+'</span>':'')
        +tpIntChip(s.intensitaet)
        +(sm?'<span class="tp-chip tp-chip-m">'+tpMeterText(sm)+'</span>':'')
        +(s.ausruestung?'<span class="i-muted" style="font-size:12px">Ausrüstung: '+esc(s.ausruestung)+'</span>':'')
        +'</div>';
      if(s.beschreibung)h+='<div style="white-space:pre-wrap;margin-top:6px;font-size:14px;line-height:1.5">'+esc(s.beschreibung)+'</div>';
      if(s.kommentar)h+='<div class="i-muted" style="white-space:pre-wrap;margin-top:6px;font-size:12px">Kommentar: '+esc(s.kommentar)+'</div>';
      var vids=$.isArray(s.videos)?s.videos:[];
      $.each(vids,function(_,u){
        if(/^https?:\/\//i.test(u))h+='<div style="margin-top:4px;font-size:13px;overflow-wrap:anywhere">&#9654; <a href="'+esc(u)+'" target="_blank" rel="noopener noreferrer">'+esc(u)+'</a></div>';
      });
      var w=s.werkzeuge||{}, wz=[];
      if(w.countdown)wz.push('Countdown '+tpSekInZeit(w.countdown));
      if(w.stoppuhr)wz.push('Stoppuhr');
      if(w.start){ var stk=tpwStKurz(tpwStCfg(w)); wz.push('Startsignal'+(stk?' ('+stk+')':'')); }
      if(tpBadeuhrAn(w))wz.push('Badeuhr');
      if(wz.length)h+='<div class="i-muted" style="margin-top:4px;font-size:12px">Im Vollbild: '+esc(wz.join(' · '))+'</div>';
      h+='</div>';
    });
    $('#tp-view-sessions').html(h);

    var dateien=r.data.dateien||[];
    var dh='';
    if(dateien.length){
      dh='<div class="i-muted" style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.4px;margin:18px 0 6px">PDFs</div>';
      $.each(dateien,function(i,f){
        dh+='<div class="i-tp-datei">'
          +'<span class="i-tp-datei-name">'+esc(f.dateiname)+'</span>'
          +'<span class="i-muted" style="font-size:12px">'+tpGroesse(f.groesse)+'</span>'
          +'<button type="button" class="i-btn i-btn-g i-btn-sm tp-datei-vollbild" data-i="'+i+'">Vollbild</button>'
          +'<a class="i-btn i-btn-g i-btn-sm" href="'+esc(tpDateiUrl(f.id,true))+'">Herunterladen</a>'
          +'</div>';
      });
    }
    $('#tp-view-dateien').html(dh);
    openModal('m-tp-view');
  })();
}
$(document).on('click','.tp-ansehen',function(){
  var id=$(this).data('id');
  ajax('lsv07i_tp_get',{id:id}).done(function(r){
    if(!r||!r.success){toast((r&&r.data&&r.data.message)||'Fehler.','err');return;}
    tpAnsichtZeigen(r.data);
  });
});

// Eine PDF direkt aus der Ansicht heraus im Vollbild öffnen.
$(document).on('click','.tp-datei-vollbild',function(){
  if(!TP.aktuell)return;
  var i=parseInt($(this).data('i'),10);
  closeModal('m-tp-view');
  tpvOeffnen(TP.aktuell,i);
});

// ── Vollbild fürs Becken ─────────────────────────────────────────────
// Zeigt den Trainingsplan bildschirmfüllend und so gross, dass er auch aus
// einigen Metern Entfernung lesbar bleibt. Ein Tipp auf eine Übung stellt
// nur diese dar, ein weiterer Tipp (oder "Alle Übungen") geht zurück.
//
// Das Vollbild kann einen ODER zwei Pläne zeigen (Splitscreen). Jede Seite
// ist eine eigene "Spur" mit eigenem Zustand — eigener Übungs-Fokus, eigene
// PDF-Ansicht —, damit sich zwei Pläne wirklich vergleichen lassen.
// Bei nur einer Spur wird ohne Zwischenebene direkt in #tpv-inhalt gezeichnet.
function tpvSpurNeu(){
  return {id:0,titel:'',sessions:[],dateien:[],fokus:-1,pdf:-1,pdfDoc:null,pdfLauf:0};
}
var TPV={spuren:[tpvSpurNeu()],aktiv:0,skala:1,chromeTimer:null,
         leisteAus:false,klickTimer:null};

function tpvGeteilt(){ return TPV.spuren.length>1; }
function tpvSpur(i){ return TPV.spuren[i]||TPV.spuren[0]; }

// Zeichenfläche einer Spur. Ohne Splitscreen ist das #tpv-inhalt selbst —
// so bleibt die Ansicht eines einzelnen Plans unverändert schlicht.
function tpvSpurBox(i){
  return tpvGeteilt()
    ? $('#tpv-inhalt .tpv-spur[data-p="'+i+'"] .tpv-spur-inhalt')
    : $('#tpv-inhalt');
}

// Schriftgroesse im Vollbild. Der Wert wird pro Gerät gemerkt — das Tablet
// am Becken behält seine Einstellung, unabhängig davon, wer sich anmeldet.
var TPV_SKALA_KEY='lsv07i_tp_vollbild_skala';
var TPV_STUFEN=[0.7,0.85,1,1.2,1.45,1.75,2.1,2.5];

function tpvSkalaLaden(){
  try{
    var v=parseFloat(localStorage.getItem(TPV_SKALA_KEY));
    if(v&&TPV_STUFEN.indexOf(v)>=0) return v;
  }catch(e){ /* localStorage nicht verfügbar – dann eben Standardgröße */ }
  return 1;
}
function tpvSkalaSpeichern(v){
  try{ localStorage.setItem(TPV_SKALA_KEY,String(v)); }catch(e){}
}
function tpvSkalaAnwenden(){
  var el=document.getElementById('tp-vollbild');
  if(el) el.style.setProperty('--tpv-skala',String(TPV.skala));
  $('#tpv-zoom-wert').html(Math.round(TPV.skala*100)+'&nbsp;%');
  var i=TPV_STUFEN.indexOf(TPV.skala);
  $('#tpv-kleiner').prop('disabled',i<=0);
  $('#tpv-groesser').prop('disabled',i>=TPV_STUFEN.length-1);
}
function tpvSkalaAendern(richtung){
  var i=TPV_STUFEN.indexOf(TPV.skala);
  if(i<0)i=TPV_STUFEN.indexOf(1);
  var neu=Math.min(TPV_STUFEN.length-1,Math.max(0,i+richtung));
  if(neu===i)return;
  TPV.skala=TPV_STUFEN[neu];
  tpvSkalaAnwenden();
  tpvSkalaSpeichern(TPV.skala);
  // PDF-Seiten sind gerasterte Bilder — die muessen für die neue Groesse
  // neu gezeichnet werden, sonst werden sie beim Vergroessern unscharf.
  $.each(TPV.spuren,function(i2,sp){ if(sp.pdf>=0)tpvPdfZeichnen(i2); });
}

function tpvHauptzeile(s){
  var t=[s.anzahl,s.strecke].filter(Boolean).join(' · ');
  return t||'Übung';
}

// Zweistellig setzen — wie in einem gedruckten Wettkampf-Programm.
function tpvZwei(n){ return n<10 ? '0'+n : String(n); }
function tpvZiffer(i){ return tpvZwei(i+1); }

function tpvUebungHtml(s,i,gross,spurIdx,gesamt){
  var h='<div class="tpv-uebung'+(gross?' tpv-gross':'')+(!gross&&parseInt(s.serie_nr,10)?' tpv-in-serie':'')+'" data-i="'+i+'" data-p="'+(spurIdx||0)+'"'
    +(gross?'':' role="button" tabindex="0"')+'>';
  // In der Übersicht steht die Plakette als eigene Spalte links, in der
  // Einzelansicht oben in der Kopfzeile neben dem Zähler.
  if(!gross) h+='<span class="tpv-nr">'+tpvZiffer(i)+'</span>';
  h+='<div class="tpv-koerper">';
  if(gross){
    var kontext=[]; if(s.abschnitt)kontext.push(s.abschnitt); if(parseInt(s.serie_nr,10))kontext.push(tpSerieText({wdh:s.serie_wdh,titel:s.serie_titel}));
    h+='<div class="tpv-label"><span class="tpv-nr">'+tpvZiffer(i)+'</span>'
      +'<span>von '+tpvZwei(gesamt)+' Übungen'+(kontext.length?' · '+esc(kontext.join(' · ')):'')+'</span></div>';
  }
  h+='<div class="tpv-haupt">'+esc(tpvHauptzeile(s))+'</div>';
  /* Abgang und Intensität gross neben der Übung — am Beckenrand die
     wichtigste Angabe nach der Strecke. */
  var vab=parseInt(s.abgang,10)||0;
  if(vab||s.intensitaet)h+='<div class="tpv-meta tpv-abgang">'+(vab?'<span class="tpv-ab">Abgang '+tpSekInZeit(vab)+'</span>':'')
    +(s.intensitaet?'<span class="tpv-int tp-int-'+esc(s.intensitaet)+'">'+esc(s.intensitaet==='TECH'?'Technik':s.intensitaet)+'</span>':'')+'</div>';
  if(s.ausruestung)h+='<div class="tpv-meta"><span class="tpv-ausr">'+esc(s.ausruestung)+'</span></div>';
  if(s.beschreibung)h+='<div class="tpv-text">'+esc(s.beschreibung)+'</div>';
  // Kommentare sind Notizen für die Trainerin/den Trainer — in der
  // Einzelansicht am Beckenrand sind sie hilfreich, in der Übersicht
  // würden sie nur Platz kosten.
  if(gross&&s.kommentar)h+='<div class="tpv-kommentar">'+esc(s.kommentar)+'</div>';
  // Werkzeuge und Videos der Session: in der Einzelansicht voll, in der
  // Übersicht nur als Hinweis (dort tippt man die Karte an).
  var w=s.werkzeuge||{}, vids=$.isArray(s.videos)?s.videos:[];
  if(gross){
    h+=tpwHtml(w,(spurIdx||0)+'-'+i);
    if(vids.length)h+='<div class="tpv-videos">'+$.map(vids,tpvVideoHtml).join('')+'</div>';
  } else {
    var hin=[];
    if(w.countdown)hin.push('Countdown '+tpSekInZeit(w.countdown));
    if(w.stoppuhr)hin.push('Stoppuhr');
    if(w.start){ var stc=tpwStCfg(w); hin.push('Startsignal'+((stc.runden>1||stc.starts>1)?' '+stc.runden+'×'+stc.starts:'')); }
    if(vids.length)hin.push(vids.length===1?'1 Video':vids.length+' Videos');
    if(hin.length)h+='<div class="tpv-meta"><span class="tpv-ausr tpv-wz-hinweis">'+esc(hin.join(' · '))+'</span></div>';
  }
  return h+'</div></div>';
}

/* ── Videos einer Session ─────────────────────────────────────────────
   Direkt eingebettet (so gewünscht). Die Adresse des Players wird aus der
   erkannten KENNUNG neu gebaut, nie aus dem eingegebenen Link — so landet
   kein fremder Inhalt im Rahmen. YouTube läuft über youtube-nocookie.com
   (setzt erst beim Abspielen Cookies), Vimeo mit dnt=1. Eigene
   Videodateien spielen im Browser; alles andere bleibt ein Link. */
function tpVideoInfo(u){
  var m;
  u=String(u||'');
  if((m=u.match(/^https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/)))return {art:'youtube',id:m[1]};
  if((m=u.match(/^https?:\/\/(?:www\.|player\.)?vimeo\.com\/(?:video\/)?(\d{5,12})/)))return {art:'vimeo',id:m[1]};
  if(/^https?:\/\/[^\s"'<>]+\.(mp4|webm|ogv|ogg|mov|m4v)(\?[^\s"'<>]*)?$/i.test(u))return {art:'datei'};
  if(/^https?:\/\//i.test(u))return {art:'link'};
  return {art:'keins'};
}
function tpvVideoHtml(u){
  var v=tpVideoInfo(u);
  /* Ohne Referrer verweigert YouTube das Einbetten; die Seite sendet sonst
     keinen nach außen (Referrer-Policy same-origin). Für den Player darum
     nur die Herkunft (nicht die Adresse mit Kennungen). */
  var rahmen=function(src){
    return '<div class="tpv-video"><iframe src="'+src+'" title="Video" loading="lazy"'
      +' allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen'
      +' referrerpolicy="strict-origin"></iframe></div>';
  };
  if(v.art==='youtube')return rahmen('https://www.youtube-nocookie.com/embed/'+v.id+'?rel=0&playsinline=1');
  if(v.art==='vimeo')return rahmen('https://player.vimeo.com/video/'+v.id+'?dnt=1');
  if(v.art==='datei')return '<div class="tpv-video tpv-video-datei"><video src="'+esc(u)+'" controls playsinline preload="metadata"></video></div>';
  if(v.art==='link')return '<a class="tpv-videolink" href="'+esc(u)+'" target="_blank" rel="noopener noreferrer">&#9654; Video öffnen <span>'+esc(u)+'</span></a>';
  return '';
}

/* ── Werkzeuge im Vollbild: Countdown, Stoppuhr, Startsignal ──────────
   Je Session festgelegt. Der Zustand liegt ausserhalb der Karte (TPW),
   damit Blättern oder Splitscreen einen laufenden Countdown nicht
   verliert. Eine einzige Uhr aktualisiert, was gerade sichtbar ist.

   Stoppuhr und Startsignal sind getrennt: Der Startpfiff startet keine
   Stoppuhr.

   Startsignal: langer Pfiff (bereitmachen) → Pause → je Start ein kurzer
   Pfiff. Mehrere Starts je Runde im Abstand (z. B. alle 5 s), mehrere
   Runden im Rundenabstand (z. B. alle 1:45, gemessen von Rundenstart zu
   Rundenstart). Die Zahlen kommen als Vorgabe aus dem Editor und lassen
   sich im Vollbild mit −/+ anpassen — nur für diesen Moment. */
var TPW={zustand:{},uhr:null,pfiffe:[]};
/* Grenzen und Vorgaben — dieselben wie auf dem Server
   (LSV07I_Ajax_Trainingsplan::werkzeuge_bereinigen). */
var TPW_ST={
  pause:  {min:2, max:60,   std:5,  schritt:1, name:'Pause bis zum Start'},
  runden: {min:1, max:50,   std:1,  schritt:1, name:'Runden'},
  starts: {min:1, max:20,   std:1,  schritt:1, name:'Starts je Runde'},
  sabst:  {min:1, max:600,  std:5,  schritt:1, name:'Abstand der Starts'},
  rabst:  {min:1, max:5999, std:60, schritt:5, name:'Abstand der Runden'}
};
var TPW_ST_FELD={pause:'pause',runden:'runden',starts:'starts',sabst:'start_abstand',rabst:'runden_abstand'};
function tpwStZahl(feld,v){
  var g=TPW_ST[feld]; v=parseInt(v,10);
  if(!isFinite(v))v=g.std;
  return Math.max(g.min,Math.min(g.max,v));
}
/** Startsignal-Einstellung: Vorgabe der Session, auf gültige Werte gebracht. */
function tpwStCfg(w){
  var c={};
  $.each(TPW_ST_FELD,function(f,key){ c[f]=tpwStZahl(f,w&&w[key]!==undefined?w[key]:TPW_ST[f].std); });
  return tpwStRegel(c);
}
/* Eine Runde muss vorbei sein, bevor die nächste beginnt: Der Rundenabstand
   ist mindestens so lang wie alle Starts einer Runde (plus 1 s). */
function tpwStMinRabst(c){ return (c.starts-1)*c.sabst+1; }
function tpwStRegel(c){ if(c.runden>1&&c.rabst<tpwStMinRabst(c))c.rabst=Math.min(TPW_ST.rabst.max,tpwStMinRabst(c)); return c; }
/** Der Ablauf: Sekunden nach dem Drücken je kurzem Pfiff. */
function tpwStPlan(c){
  var p=[];
  for(var r=1;r<=c.runden;r++) for(var k=1;k<=c.starts;k++)
    p.push({t:c.pause+(r-1)*c.rabst+(k-1)*c.sabst, r:r, k:k});
  return p;
}
function tpwStKurz(c){
  if(c.runden<=1&&c.starts<=1) return '';
  var t=[];
  if(c.runden>1) t.push(c.runden+' Runden');
  if(c.starts>1) t.push(c.starts+' Starts je Runde, alle '+c.sabst+' s');
  if(c.runden>1) t.push('Runde alle '+tpSekInZeit(c.rabst));
  return t.join(' · ');
}
function tpwZ(k){ return TPW.zustand[k]||(TPW.zustand[k]={cd:{laeuft:false,rest:null,ende:0},su:{laeuft:false,zeit:0,start:0},
  st:{laeuft:false,cfg:null,plan:[],t0:0,geplant:0,fertigAb:0}}); }

function tpwStWert(f,v){ return f==='rabst'?tpSekInZeit(v):(f==='runden'||f==='starts')?String(v):v+' s'; }
function tpwStReglerHtml(z){
  var c=z.st.cfg, h='<div class="tpv-wz-regler">';
  $.each(['pause','runden','starts','sabst','rabst'],function(_,f){
    var aus=(f==='sabst'&&c.starts<=1)||(f==='rabst'&&c.runden<=1);
    h+='<div class="tpv-wz-reglerzeile'+(aus?' tpv-wz-aus':'')+'" data-feld="'+f+'">'
      +'<span class="tpv-wz-reglername">'+esc(TPW_ST[f].name)+'</span>'
      +'<button type="button" class="tpv-wz-btn tpv-wz-klein" data-tw="st-cfg" data-feld="'+f+'" data-d="-1" aria-label="'+esc(TPW_ST[f].name)+' weniger"'+(z.st.laeuft?' disabled':'')+'>&minus;</button>'
      +'<span class="tpv-wz-reglerwert" data-anz="cfg-'+f+'">'+esc(tpwStWert(f,c[f]))+'</span>'
      +'<button type="button" class="tpv-wz-btn tpv-wz-klein" data-tw="st-cfg" data-feld="'+f+'" data-d="1" aria-label="'+esc(TPW_ST[f].name)+' mehr"'+(z.st.laeuft?' disabled':'')+'>+</button>'
      +'</div>';
  });
  return h+'</div>';
}
/* 9.45.0: Badeuhr je Session — neu standardmäßig aus („badeuhr“ 1/0).
   Ältere Sessions rechnet der Server um (an, außer sie war abgeschaltet). */
function tpBadeuhrAn(w){ return !!(w&&parseInt(w.badeuhr,10)); }
/** Hat die Session ein Werkzeug? Die abgeschaltete Badeuhr allein zählt nicht. */
function tpwHatWerkzeug(w){ return !!(w&&(w.countdown||w.stoppuhr||w.start)); }
function tpwHtml(w,k){
  if(!w||(!w.countdown&&!w.stoppuhr&&!w.start))return '';
  var z=tpwZ(k), h='<div class="tpv-werkzeuge" data-k="'+esc(k)+'">';
  if(w.countdown){
    if(z.cd.rest===null)z.cd.rest=w.countdown*1000;
    z.cd.dauer=w.countdown*1000;
  }
  if(w.start&&!z.st.cfg) z.st.cfg=tpwStCfg(w);
  if(w.countdown){
    h+='<div class="tpv-wz" data-wz="cd"><div class="tpv-wz-name">Countdown</div>'
      +'<div class="tpv-wz-zeit" data-anz="cd">'+tpwCdText(z)+'</div>'
      +'<div class="tpv-wz-knoepfe"><button type="button" class="tpv-wz-btn tpv-wz-haupt" data-tw="cd">'+(z.cd.laeuft?'Pause':'Start')+'</button>'
      +'<button type="button" class="tpv-wz-btn" data-tw="cd-zurueck">Zurück</button></div></div>';
  }
  if(w.stoppuhr){
    h+='<div class="tpv-wz" data-wz="su"><div class="tpv-wz-name">Stoppuhr</div>'
      +'<div class="tpv-wz-zeit" data-anz="su">'+tpwSuText(z)+'</div>'
      +'<div class="tpv-wz-knoepfe"><button type="button" class="tpv-wz-btn tpv-wz-haupt" data-tw="su">'+(z.su.laeuft?'Stopp':'Start')+'</button>'
      +'<button type="button" class="tpv-wz-btn" data-tw="su-zurueck">Zurück</button></div></div>';
  }
  if(w.start){
    h+='<div class="tpv-wz tpv-wz-start" data-wz="st"><div class="tpv-wz-name">Startsignal</div>'
      +'<div class="tpv-wz-zeit tpv-wz-status" data-anz="st">'+esc(tpwStText(z))+'</div>'
      +'<div class="tpv-wz-info" data-anz="st-info">'+esc(tpwStInfo(z))+'</div>'
      +'<div class="tpv-wz-knoepfe"><button type="button" class="tpv-wz-btn tpv-wz-haupt" data-tw="st">'+(z.st.laeuft?'Abbrechen':'Startsignal')+'</button></div>'
      +tpwStReglerHtml(z)
      +'</div>';
  }
  return h+'</div>';
}
function tpwCdRest(z){ return z.cd.laeuft?Math.max(0,z.cd.ende-Date.now()):(z.cd.rest||0); }
function tpwCdText(z){ var r=Math.ceil(tpwCdRest(z)/1000); return tpSekInZeit(r); }
function tpwSuMs(z){ return z.su.laeuft?(z.su.zeit+Date.now()-z.su.start):z.su.zeit; }
function tpwSuText(z){ var ms=tpwSuMs(z), s=Math.floor(ms/1000); return Math.floor(s/60)+':'+tpvZwei(s%60)+','+Math.floor((ms%1000)/100); }
/** Wo steht der Ablauf? {fertig, naechster, letzter} relativ zu jetzt. */
function tpwStStand(z){
  var vergangen=(Date.now()-z.st.t0)/1000, naechster=null, letzter=null;
  $.each(z.st.plan,function(_,e){ if(e.t<=vergangen)letzter=e; else if(!naechster)naechster=e; });
  return {vergangen:vergangen,naechster:naechster,letzter:letzter};
}
function tpwStText(z){
  if(!z.st.laeuft){ return z.st.fertigAb>Date.now()?'Start!':'Bereit'; }
  var s=tpwStStand(z), c=z.st.cfg;
  if(!s.letzter) return 'Bereitmachen … '+Math.max(1,Math.ceil(c.pause-s.vergangen));
  if(c.runden<=1&&c.starts<=1) return 'Start!';
  var t=[];
  if(c.runden>1) t.push('Runde '+s.letzter.r+'/'+c.runden);
  if(c.starts>1) t.push('Start '+s.letzter.k+'/'+c.starts);
  return t.join(' · ');
}
function tpwStInfo(z){
  var c=z.st.cfg; if(!c) return '';
  if(!z.st.laeuft) return tpwStKurz(c);
  var s=tpwStStand(z);
  if(!s.naechster) return '';
  var rest=Math.max(0,Math.ceil(s.naechster.t-s.vergangen));
  return (s.letzter?'Nächster Start in ':'Start in ')+tpSekInZeit(rest);
}
/* Pfiffe im Audio-Takt einplanen — die nächsten 10 Sekunden. So kommen sie
   auf den Punkt, auch wenn die Anzeige ruckelt, und es liegen nie hunderte
   Töne auf Vorrat. */
function tpwStPlanen(z){
  var jetzt=(Date.now()-z.st.t0)/1000;
  while(z.st.geplant<z.st.plan.length&&z.st.plan[z.st.geplant].t<=jetzt+10){
    var e=z.st.plan[z.st.geplant++];
    TPW.pfiffe.push(tpPfiff(0.35,Math.max(0,e.t-jetzt)));
  }
}
function tpwStAbbrechen(z){
  $.each(TPW.pfiffe,function(_,p){ try{ p.stop(); }catch(e){} }); TPW.pfiffe=[];
  z.st.laeuft=false; z.st.plan=[]; z.st.geplant=0;
}

/* Die Uhr: läuft nur, solange etwas läuft. */
function tpwUhr(){
  var aktiv=false;
  $.each(TPW.zustand,function(k,z){
    var $w=$('#tp-vollbild .tpv-werkzeuge[data-k="'+k+'"]');
    if(z.cd.laeuft){
      aktiv=true;
      if(tpwCdRest(z)<=0){ z.cd.laeuft=false; z.cd.rest=0; tpSignal(); $w.find('[data-tw="cd"]').text('Start'); $w.find('[data-anz="cd"]').addClass('tpv-wz-ende'); }
    }
    if(z.su.laeuft)aktiv=true;
    if(z.st.laeuft){
      aktiv=true;
      tpwStPlanen(z);
      var plan=z.st.plan, letzte=plan.length?plan[plan.length-1].t:0;
      if((Date.now()-z.st.t0)/1000>=letzte){
        z.st.laeuft=false; z.st.fertigAb=Date.now()+2500; TPW.pfiffe=[];
        $w.find('[data-tw="st"]').text('Startsignal');
        $w.find('[data-tw="st-cfg"]').prop('disabled',false);
      }
    }
    if(z.st.fertigAb>Date.now())aktiv=true;
    $w.find('[data-anz="cd"]').text(tpwCdText(z));
    $w.find('[data-anz="su"]').text(tpwSuText(z));
    if(z.st.cfg){
      $w.find('[data-anz="st"]').text(tpwStText(z));
      $w.find('[data-anz="st-info"]').text(tpwStInfo(z));
    }
  });
  if(!aktiv){ clearInterval(TPW.uhr); TPW.uhr=null; }
}
function tpwUhrAn(){ if(!TPW.uhr)TPW.uhr=setInterval(tpwUhr,100); tpwUhr(); }

/** Alles anhalten — beim Schliessen des Vollbilds. */
function tpwAllesStoppen(){
  $.each(TPW.pfiffe,function(_,p){ try{ p.stop(); }catch(e){} });
  TPW.pfiffe=[]; TPW.zustand={};
  if(TPW.uhr){ clearInterval(TPW.uhr); TPW.uhr=null; }
}

$(document).on('click','#tp-vollbild .tpv-wz-btn',function(e){
  e.stopPropagation();
  var $w=$(this).closest('.tpv-werkzeuge'), k=String($w.data('k')), z=tpwZ(k), was=$(this).data('tw');
  if(was==='cd'){
    if(z.cd.laeuft){ z.cd.rest=tpwCdRest(z); z.cd.laeuft=false; }
    else{ if(!z.cd.rest)z.cd.rest=z.cd.dauer; z.cd.ende=Date.now()+z.cd.rest; z.cd.laeuft=true; tpAudio(); }
    $w.find('[data-anz="cd"]').removeClass('tpv-wz-ende');
    $(this).text(z.cd.laeuft?'Pause':'Start');
  } else if(was==='cd-zurueck'){
    z.cd.laeuft=false; z.cd.rest=z.cd.dauer;
    $w.find('[data-tw="cd"]').text('Start'); $w.find('[data-anz="cd"]').removeClass('tpv-wz-ende');
  } else if(was==='su'){
    if(z.su.laeuft){ z.su.zeit=tpwSuMs(z); z.su.laeuft=false; }
    else{ z.su.start=Date.now(); z.su.laeuft=true; }
    $(this).text(z.su.laeuft?'Stopp':'Start');
  } else if(was==='su-zurueck'){
    z.su.laeuft=false; z.su.zeit=0; $w.find('[data-tw="su"]').text('Start');
  } else if(was==='st'){
    if(z.st.laeuft){
      tpwStAbbrechen(z); z.st.fertigAb=0;
      $(this).text('Startsignal'); $w.find('[data-tw="st-cfg"]').prop('disabled',false);
    } else if(z.st.cfg){
      z.st.plan=tpwStPlan(z.st.cfg); z.st.geplant=0; z.st.t0=Date.now(); z.st.laeuft=true; z.st.fertigAb=0;
      TPW.pfiffe=[tpPfiff(1.6,0)];   // langer Pfiff: bereitmachen
      tpwStPlanen(z);
      $(this).text('Abbrechen'); $w.find('[data-tw="st-cfg"]').prop('disabled',true);
    }
  } else if(was==='st-cfg'){
    if(z.st.laeuft||!z.st.cfg) return;
    var f=String($(this).data('feld')), d=parseInt($(this).data('d'),10)||0;
    var c=z.st.cfg, neu=tpwStZahl(f,c[f]+d*TPW_ST[f].schritt);
    if(f==='rabst'&&c.runden>1) neu=Math.max(neu,Math.min(TPW_ST.rabst.max,tpwStMinRabst(c)));
    c[f]=neu; tpwStRegel(c);
    $.each(['pause','runden','starts','sabst','rabst'],function(_,g){
      $w.find('[data-anz="cfg-'+g+'"]').text(tpwStWert(g,c[g]));
    });
    $w.find('.tpv-wz-reglerzeile[data-feld="sabst"]').toggleClass('tpv-wz-aus',c.starts<=1);
    $w.find('.tpv-wz-reglerzeile[data-feld="rabst"]').toggleClass('tpv-wz-aus',c.runden<=1);
    $w.find('[data-anz="st-info"]').text(tpwStInfo(z));
  }
  tpwUhrAn();
});

/* ── Presenter (Fernbedienung) im Vollbild ────────────────────────────
   Ein Presenter sendet nur wenige Tasten: Weiter/Zurück (Bild ab/auf oder
   Pfeile), „Bildschirm schwarz" (B oder .) und „Präsentation starten"
   (F5, bei manchen abwechselnd F5 und Esc). Daraus wird:
     Weiter/Zurück   Übungen blättern (Übersicht ↔ erste Übung)
     Schwarz         gewähltes Werkzeug der Übung starten/stoppen;
                     ohne Werkzeug eine freie Stoppuhr
     2× Schwarz      zurücksetzen (innerhalb von TPP_DOPPEL ms). Der erste
                     Druck wirkt sofort — die Stoppuhr hält ohne Verzögerung
                     an —, der zweite nimmt ihn zurück und setzt auf null.
     Start (F5)      nächstes Werkzeug der Übung wählen
   Pfeiltasten der Tastatur gehen denselben Weg. */
var TPP_DOPPEL=450, TPV_PR_KEY='lsv07i_tp_presenter_esc';
var TPP={escWechselt:false,gewaehlt:{},letzte:0,letzteZiel:'',frei:{laeuft:false,zeit:0,start:0},freiUhr:null,meldTimer:null};
function tppLaden(){ try{ TPP.escWechselt=localStorage.getItem(TPV_PR_KEY)==='1'; }catch(e){ TPP.escWechselt=false; } }
function tppZuruecksetzen(){
  TPP.gewaehlt={}; TPP.letzte=0; TPP.letzteZiel='';
  TPP.frei={laeuft:false,zeit:0,start:0};
  if(TPP.freiUhr){ clearInterval(TPP.freiUhr); TPP.freiUhr=null; }
  if(TPP.meldTimer){ clearTimeout(TPP.meldTimer); TPP.meldTimer=null; }
  $('#tpv-frei,#tpv-meldung').prop('hidden',true);
  tppHilfe(false);
}
/** Welche Presenter-Aktion meint diese Taste? null = keine. */
function tppTaste(e){
  if(e.altKey||e.ctrlKey||e.metaKey)return null;
  if($(e.target).closest('input,textarea,select,[contenteditable="true"]').length)return null;
  var k=e.key;
  if(k==='PageDown'||k==='ArrowRight')return 'weiter';
  if(k==='PageUp'||k==='ArrowLeft')return 'zurueck';
  if(k==='b'||k==='B'||k==='.'||k===',')return 'aktion';
  if(k==='F5')return 'wechsel';
  if(k==='Escape'&&TPP.escWechselt)return 'wechsel';
  return null;
}
function tppMeldung(t){
  var $m=$('#tpv-meldung').text(t).prop('hidden',false);
  if(TPP.meldTimer)clearTimeout(TPP.meldTimer);
  TPP.meldTimer=setTimeout(function(){ $m.prop('hidden',true); TPP.meldTimer=null; },1600);
}
/** Die gerade angezeigte Übung der aktiven Spur: {k, $w, tools} oder null. */
function tppZiel(){
  var p=TPV.aktiv, sp=tpvSpur(p);
  if(sp.pdf>=0||sp.fokus<0||!sp.sessions[sp.fokus])return null;
  var k=p+'-'+sp.fokus, $w=$('#tp-vollbild .tpv-werkzeuge[data-k="'+k+'"]');
  var tools=$w.find('.tpv-wz[data-wz]').map(function(){ return $(this).data('wz'); }).get();
  return tools.length?{k:k,$w:$w,tools:tools}:null;
}
function tppGewaehlt(z){
  var g=TPP.gewaehlt[z.k];
  if(z.tools.indexOf(g)<0) g=TPP.gewaehlt[z.k]=(z.tools.indexOf('su')>=0?'su':z.tools[0]);
  return g;
}
function tppMarkieren(){
  $('#tp-vollbild .tpv-wz').removeClass('tpv-wz-gewaehlt');
  var z=tppZiel(); if(!z)return;
  z.$w.find('.tpv-wz[data-wz="'+tppGewaehlt(z)+'"]').addClass('tpv-wz-gewaehlt');
}
var TPP_NAME={cd:'Countdown',su:'Stoppuhr',st:'Startsignal'};
function tppNavi(r){
  var p=TPV.aktiv, sp=tpvSpur(p);
  if(sp.pdf>=0){ tpvPdfBlaettern(r,p); return; }
  var n=sp.sessions.length;
  if(!n){ tppMeldung('Dieser Plan hat keine Übungen'); return; }
  if(sp.fokus<0){
    if(r<0){ tppMeldung('Übersicht'); return; }
    sp.fokus=0;
  } else if(r<0&&sp.fokus===0){ sp.fokus=-1; }
  else if(r>0&&sp.fokus>=n-1){ tppMeldung('Letzte Übung'); return; }
  else sp.fokus+=r;
  tpvRendern();
  tppMeldung(sp.fokus<0?'Übersicht':'Übung '+(sp.fokus+1)+' von '+n);
}
function tppFreiText(){ var ms=TPP.frei.laeuft?TPP.frei.zeit+Date.now()-TPP.frei.start:TPP.frei.zeit, s=Math.floor(ms/1000);
  return Math.floor(s/60)+':'+tpvZwei(s%60)+','+Math.floor((ms%1000)/100); }
function tppFreiZeigen(){ $('#tpv-frei-zeit').text(tppFreiText()); }
function tppFrei(zuruecksetzen){
  var f=TPP.frei;
  if(zuruecksetzen){
    f.laeuft=false; f.zeit=0;
    if(TPP.freiUhr){ clearInterval(TPP.freiUhr); TPP.freiUhr=null; }
    $('#tpv-frei').prop('hidden',true); tppMeldung('Stoppuhr zurückgesetzt'); return;
  }
  if(f.laeuft){ f.zeit+=Date.now()-f.start; f.laeuft=false; if(TPP.freiUhr){ clearInterval(TPP.freiUhr); TPP.freiUhr=null; } }
  else { f.start=Date.now(); f.laeuft=true; if(!TPP.freiUhr)TPP.freiUhr=setInterval(tppFreiZeigen,100); }
  $('#tpv-frei').prop('hidden',false); tppFreiZeigen();
  tppMeldung(f.laeuft?'Stoppuhr läuft':'Stoppuhr angehalten');
}
function tppAktion(){
  var z=tppZiel(), jetzt=Date.now();
  var ziel=z?z.k+'|'+tppGewaehlt(z):'frei';
  var doppelt=TPP.letzte&&jetzt-TPP.letzte<=TPP_DOPPEL&&TPP.letzteZiel===ziel;
  TPP.letzte=doppelt?0:jetzt; TPP.letzteZiel=ziel;
  if(!z){ tppFrei(doppelt); return; }
  var g=tppGewaehlt(z), zs=tpwZ(z.k);
  if(doppelt){
    if(g==='cd') z.$w.find('[data-tw="cd-zurueck"]').trigger('click');
    else if(g==='su') z.$w.find('[data-tw="su-zurueck"]').trigger('click');
    else if(g==='st'&&zs.st.laeuft) z.$w.find('[data-tw="st"]').trigger('click');
    tppMeldung(g==='st'?'Startsignal abgebrochen':TPP_NAME[g]+' zurückgesetzt');
    return;
  }
  z.$w.find('[data-tw="'+g+'"]').trigger('click');
  if(g==='su') tppMeldung(zs.su.laeuft?'Stoppuhr läuft':'Stoppuhr angehalten');
  else if(g==='cd') tppMeldung(zs.cd.laeuft?'Countdown läuft':'Countdown angehalten');
  else tppMeldung(zs.st.laeuft?'Startsignal läuft':'Startsignal abgebrochen');
}
function tppWechsel(){
  var z=tppZiel();
  if(!z){ tppMeldung('Diese Ansicht hat kein Werkzeug'); return; }
  var i=z.tools.indexOf(tppGewaehlt(z));
  TPP.gewaehlt[z.k]=z.tools[(i+1)%z.tools.length];
  TPP.letzte=0;
  tppMarkieren();
  tppMeldung('Gewählt: '+TPP_NAME[TPP.gewaehlt[z.k]]);
}
function tppAusfuehren(was){
  if(was==='weiter')tppNavi(1);
  else if(was==='zurueck')tppNavi(-1);
  else if(was==='aktion')tppAktion();
  else if(was==='wechsel')tppWechsel();
}
function tppHilfe(an){
  $('#tpv-presenter').prop('hidden',!an);
  $('#tpv-presenter-btn').attr('aria-expanded',an?'true':'false');
  if(an)$('#tpv-presenter-esc').prop('checked',TPP.escWechselt);
}
$(document).on('click','#tpv-presenter-btn',function(){ tppHilfe($('#tpv-presenter').prop('hidden')); });
$(document).on('click','#tpv-presenter-zu',function(){ tppHilfe(false); });
$(document).on('change','#tpv-presenter-esc',function(){
  TPP.escWechselt=$(this).is(':checked');
  try{ localStorage.setItem(TPV_PR_KEY,TPP.escWechselt?'1':'0'); }catch(e){}
});
/* Ein Klick auf ein Werkzeug wählt es auch für den Presenter. */
$(document).on('click','#tp-vollbild .tpv-wz[data-wz]',function(){
  var k=String($(this).closest('.tpv-werkzeuge').data('k'));
  TPP.gewaehlt[k]=$(this).data('wz'); tppMarkieren();
});

/* ── Badeuhr (Pace Clock) oben rechts im Vollbild ─────────────────────
   Wie die Uhr am Becken: Zifferblatt mit 60 Sekunden, vier farbige Zeiger
   im Abstand von je 15 Sekunden. Sie läuft im Takt der Geräteuhr — der
   rote Zeiger steht zur vollen Minute auf der 60. Ein Tipp auf die Uhr
   ändert die Grösse, der Knopf „Badeuhr" blendet sie aus und ein. Beides
   merkt sich das Gerät. */
var TPV_BADEUHR_KEY='lsv07i_tp_badeuhr';
var TPV_BU={an:true,pdfAn:false,groesse:1,lauf:null,kopfZeit:0};
var TPV_BU_GROESSEN=['tpv-bu-s','tpv-bu-m','tpv-bu-l'];
var TPV_BU_FARBEN=['#e53935','#1e88e5','#43a047','#fdd835'];
function tpvBuLaden(){
  try{ var v=JSON.parse(localStorage.getItem(TPV_BADEUHR_KEY)||'null');
    if(v){ TPV_BU.an=v.an!==false; TPV_BU.pdfAn=v.pdf===true; var g=parseInt(v.groesse,10); if(g>=0&&g<=2)TPV_BU.groesse=g; } }catch(e){}
}
function tpvBuSpeichern(){ try{ localStorage.setItem(TPV_BADEUHR_KEY,JSON.stringify({an:TPV_BU.an,pdf:TPV_BU.pdfAn,groesse:TPV_BU.groesse})); }catch(e){} }
function tpvBuSvg(){
  var h='<svg viewBox="-110 -110 220 220" role="img" aria-label="Badeuhr mit vier Zeigern">'
    +'<circle r="106" class="tpv-bu-rand"/><circle r="100" class="tpv-bu-blatt"/>';
  for(var i=0;i<60;i++){
    var a=i*6*Math.PI/180, gross=i%5===0, r1=gross?84:90, r2=97;
    h+='<line x1="'+(Math.sin(a)*r1).toFixed(2)+'" y1="'+(-Math.cos(a)*r1).toFixed(2)+'" x2="'+(Math.sin(a)*r2).toFixed(2)+'" y2="'+(-Math.cos(a)*r2).toFixed(2)+'" class="'+(gross?'tpv-bu-strich5':'tpv-bu-strich')+'"/>';
    if(gross){
      var z=i===0?60:i, rz=70;
      h+='<text x="'+(Math.sin(a)*rz).toFixed(2)+'" y="'+(-Math.cos(a)*rz+5.5).toFixed(2)+'" class="tpv-bu-zahl">'+z+'</text>';
    }
  }
  for(var j=3;j>=0;j--){
    h+='<g class="tpv-bu-zeiger" data-z="'+j+'"><line x1="0" y1="14" x2="0" y2="-88" stroke="'+TPV_BU_FARBEN[j]+'" class="tpv-bu-zeigerlinie"/></g>';
  }
  return h+'<circle r="6" class="tpv-bu-mitte"/></svg>';
}
/** Winkel des Zeigers i (Grad) zur Zeit d: i*15 Sekunden voraus. */
function tpvBuWinkel(d,i){
  var s=d.getSeconds()+d.getMilliseconds()/1000;
  return ((s+i*15)%60)*6;
}
function tpvBuZeichnen(){
  var el=document.getElementById('tpv-badeuhr'); if(!el) return;
  var d=new Date();
  var zeiger=el.querySelectorAll('.tpv-bu-zeiger');
  for(var n=0;n<zeiger.length;n++){
    var i=parseInt(zeiger[n].getAttribute('data-z'),10);
    zeiger[n].setAttribute('transform','rotate('+tpvBuWinkel(d,i).toFixed(2)+')');
  }
  /* Unter der Leiste schweben (eingeklappt: ganz oben) — die Lage der
     Leiste nur gelegentlich nachsehen. */
  if(Date.now()-TPV_BU.kopfZeit>400){
    TPV_BU.kopfZeit=Date.now();
    var k=document.querySelector('#tp-vollbild .tpv-kopf'), oben=12;
    if(k){ var r=k.getBoundingClientRect(); if(r.height>0&&getComputedStyle(k).display!=='none') oben=Math.max(12,Math.round(r.bottom+8)); }
    el.style.top=oben+'px';
  }
}
function tpvBuSchleife(){ tpvBuZeichnen(); TPV_BU.lauf=requestAnimationFrame(tpvBuSchleife); }
/* Erlaubt die Anzeige die Badeuhr? Je sichtbarer Spur: in der Einzelansicht
   die geöffnete Session, sonst irgendeine Session des Plans. Ein Plan ohne
   Sessions (nur PDF) hat nichts, was sie abschaltet. */
function tpvBuErlaubt(){
  var ja=false;
  $.each(TPV.spuren,function(_,sp){
    var ss=sp.sessions||[];
    if(!ss.length){ ja='pdf'; return; }   // 9.45.0: nur PDF — Knopf da, Uhr erst nach Tippen
    var liste=(sp.fokus>=0&&ss[sp.fokus]&&!(sp.pdf>=0&&sp.dateien[sp.pdf]))?[ss[sp.fokus]]:ss;
    $.each(liste,function(_,s){ if(tpBadeuhrAn(s.werkzeuge)){ ja=true; return false; } });
    if(ja===true) return false;
  });
  return ja;
}
function tpvBuAnwenden(){
  var $el=$('#tpv-badeuhr');
  if(!$el.length) return;
  if(!$el.children('svg').length) $el.html(tpvBuSvg());
  $el.removeClass(TPV_BU_GROESSEN.join(' ')).addClass(TPV_BU_GROESSEN[TPV_BU.groesse]);
  var erlaubt=tpvBuErlaubt(), an=erlaubt==='pdf'?!!TPV_BU.pdfAn:TPV_BU.an, zeigen=an&&!!erlaubt;
  TPV_BU.modus=erlaubt;
  $el.prop('hidden',!zeigen);
  $('#tpv-badeuhr-btn').prop('hidden',!erlaubt).attr('aria-pressed',an?'true':'false').toggleClass('an',an);
  tpvBuAus(true);
  if(zeigen&&!$('#tp-vollbild').prop('hidden')){ tpvBuZeichnen(); TPV_BU.lauf=requestAnimationFrame(tpvBuSchleife); }
}
function tpvBuAus(nurTakt){
  if(TPV_BU.lauf){ cancelAnimationFrame(TPV_BU.lauf); TPV_BU.lauf=null; }
}
$(document).on('click','#tpv-badeuhr-btn',function(e){ e.stopPropagation(); if(TPV_BU.modus==='pdf') TPV_BU.pdfAn=!TPV_BU.pdfAn; else TPV_BU.an=!TPV_BU.an; tpvBuSpeichern(); tpvBuAnwenden(); });
$(document).on('click','#tpv-badeuhr',function(e){ e.stopPropagation(); TPV_BU.groesse=(TPV_BU.groesse+1)%3; tpvBuSpeichern(); tpvBuAnwenden(); });

/* ── Pfiff und Signalton (im Browser erzeugt, keine Tondatei) ─────────
   Eine Trillerpfeife ist ein hoher Ton (~3 kHz), dessen Höhe die Kugel in
   der Pfeife schnell schwanken lässt, dazu etwas Luftrauschen. Genau das
   wird hier nachgebaut. Lang = bereitmachen, kurz = Start. */
var TPA=null;
function tpAudio(){
  try{
    if(!TPA){ var C=window.AudioContext||window.webkitAudioContext; if(!C)return null; TPA=new C(); }
    if(TPA.state==='suspended')TPA.resume();
  }catch(e){ return null; }
  return TPA;
}
function tpPfiff(dauer,abSek){
  var ctx=tpAudio(); if(!ctx)return {stop:function(){}};
  var t=ctx.currentTime+0.02+(abSek||0), ende=t+dauer;
  var ton=ctx.createOscillator(); ton.type='triangle'; ton.frequency.setValueAtTime(3150,t);
  var triller=ctx.createOscillator(); triller.frequency.setValueAtTime(32,t);
  var tiefe=ctx.createGain(); tiefe.gain.setValueAtTime(260,t);
  triller.connect(tiefe); tiefe.connect(ton.frequency);
  var laut=ctx.createGain();
  laut.gain.setValueAtTime(0.0001,t);
  laut.gain.exponentialRampToValueAtTime(0.55,t+0.025);
  laut.gain.setValueAtTime(0.55,Math.max(t+0.03,ende-0.06));
  laut.gain.exponentialRampToValueAtTime(0.0001,ende);
  // Luftrauschen
  var n=Math.floor(ctx.sampleRate*dauer), buf=ctx.createBuffer(1,n,ctx.sampleRate), d=buf.getChannelData(0);
  for(var i=0;i<n;i++)d[i]=Math.random()*2-1;
  var rauschen=ctx.createBufferSource(); rauschen.buffer=buf;
  var band=ctx.createBiquadFilter(); band.type='bandpass'; band.frequency.value=3200; band.Q.value=4;
  var rLaut=ctx.createGain(); rLaut.gain.value=0.12;
  rauschen.connect(band); band.connect(rLaut); rLaut.connect(laut);
  ton.connect(laut); laut.connect(ctx.destination);
  ton.start(t); triller.start(t); rauschen.start(t);
  ton.stop(ende+0.02); triller.stop(ende+0.02); rauschen.stop(ende+0.02);
  return { stop:function(){ try{ laut.gain.cancelScheduledValues(0); laut.gain.setValueAtTime(0.0001,ctx.currentTime); ton.stop(); triller.stop(); rauschen.stop(); }catch(e){} } };
}
/* Ende des Countdowns: drei kurze Töne — klar anders als die Pfiffe. */
function tpSignal(){
  var ctx=tpAudio(); if(!ctx)return;
  for(var k=0;k<3;k++){
    var t=ctx.currentTime+0.02+k*0.28;
    var o=ctx.createOscillator(); o.type='square'; o.frequency.setValueAtTime(880,t);
    var g=ctx.createGain(); g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(0.25,t+0.01);
    g.gain.setValueAtTime(0.25,t+0.16); g.gain.exponentialRampToValueAtTime(0.0001,t+0.2);
    o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t+0.22);
  }
}

// Karte für eine PDF in der Übersicht — sieht aus wie eine Übung, führt
// aber in die Seitenansicht.
function tpvDateiHtml(f,i,spurIdx){
  return '<div class="tpv-uebung tpv-datei" data-pdf="'+i+'" data-p="'+(spurIdx||0)+'" role="button" tabindex="0">'
    +'<span class="tpv-nr tpv-nr-pdf">PDF</span>'
    +'<div class="tpv-koerper">'
    +'<div class="tpv-haupt">'+esc(f.dateiname.replace(/\.pdf$/i,''))+'</div>'
    +'<div class="tpv-meta"><span class="tpv-ausr">'+tpGroesse(f.groesse)+' · zum Anzeigen antippen</span></div>'
    +'</div></div>';
}

/* ── PDF-Seiten zeichnen ───────────────────────────────────────────────
   Bewusst selbst gerendert statt per <embed>/<iframe>: der PDF-Betrachter
   des Browsers blendet seine eigene Werkzeugleiste ein (Zoom, Drucken,
   Speichern), und im Vollbild am Beckenrand sollen ausschliesslich die
   Seiten zu sehen sein. Auf Canvas gezeichnet bleibt genau das übrig. */
function tpvPdfZeichnen(spurIdx){
  spurIdx=spurIdx||0;
  var sp=tpvSpur(spurIdx);
  var f=sp.dateien[sp.pdf];
  if(!f)return;
  var $box=tpvSpurBox(spurIdx);
  if(!$box.length)return;
  var lauf=++sp.pdfLauf;   // spätere Aufrufe machen frühere ungültig

  var zeichnen=function(doc){
    if(lauf!==sp.pdfLauf)return;
    sp.pdfDoc=doc;
    $box.empty();
    // clientWidth statt .width(): so zählt eine sichtbare Bildlaufleiste
    // nicht zur verfügbaren Breite — sonst würde die erste Seite minimal
    // überstehen und eine zweite Leiste erzwingen.
    var el=$box[0];
    var breite=el.clientWidth
      -parseFloat($box.css('padding-left'))-parseFloat($box.css('padding-right'));
    if(!(breite>0))breite=800;
    // Der Bildschirm ist die Vorgabe: eine Seite füllt die Breite, der
    // +/−-Regler vergroessert darüber hinaus (dann wird gescrollt).
    var pixel=Math.min(window.devicePixelRatio||1,2);

    var seite=function(n){
      return doc.getPage(n).then(function(page){
        if(lauf!==sp.pdfLauf)return;
        var eins=page.getViewport({scale:1});
        var skala=(breite/eins.width)*TPV.skala;
        var vp=page.getViewport({scale:skala});
        var cv=document.createElement('canvas');
        cv.className='tpv-pdf-seite';
        // Zeichenfläche in echten Pixeln, Anzeigegroesse in CSS-Pixeln —
        // sonst sind die Seiten auf Tablets unscharf.
        cv.width=Math.floor(vp.width*pixel);
        cv.height=Math.floor(vp.height*pixel);
        cv.style.width=Math.floor(vp.width)+'px';
        cv.style.height=Math.floor(vp.height)+'px';
        cv.setAttribute('role','img');
        cv.setAttribute('aria-label','Seite '+n+' von '+doc.numPages);
        $box.append(cv);
        var ctx=cv.getContext('2d');
        ctx.scale(pixel,pixel);
        return page.render({canvasContext:ctx,viewport:vp}).promise;
      });
    };

    // Seiten nacheinander — parallel würde bei grossen Plänen den Speicher
    // sprengen und die Reihenfolge durcheinanderbringen.
    var kette=Promise.resolve();
    for(var n=1;n<=doc.numPages;n++)kette=kette.then(seite.bind(null,n));
    kette.catch(function(){
      if(lauf!==sp.pdfLauf)return;
      $box.append('<div class="tpv-text">Diese PDF konnte nicht vollständig angezeigt werden.</div>');
    });
  };

  $box.html('<div class="tpv-text tpv-pdf-laedt">PDF wird geladen…</div>');
  ladePDFJS(function(ok){
    if(lauf!==sp.pdfLauf)return;
    if(!ok||!window.pdfjsLib){
      $box.html('<div class="tpv-text">Die PDF-Anzeige konnte nicht geladen werden.</div>');
      return;
    }
    // Bereits geladenes Dokument wiederverwenden (Zoomwechsel).
    if(sp.pdfDoc&&sp.pdfDoc._lsv07iDateiId===f.id){zeichnen(sp.pdfDoc);return;}
    tpvPdfFreigeben(spurIdx);
    /* isEvalSupported:false schließt CVE-2024-4367: In pdf.js 3.11 konnte
       eine präparierte Schrift in einer PDF beim Öffnen beliebigen Code
       ausführen. Mit dieser Einstellung baut pdf.js keine Funktionen aus
       Text mehr. */
    window.pdfjsLib.getDocument({url:tpDateiUrl(f.id,false),isEvalSupported:false}).promise.then(function(doc){
      if(lauf!==sp.pdfLauf){try{doc.destroy();}catch(e){}return;}
      doc._lsv07iDateiId=f.id;
      zeichnen(doc);
    }).catch(function(){
      if(lauf!==sp.pdfLauf)return;
      $box.html('<div class="tpv-text">Diese PDF konnte nicht geladen werden.</div>');
    });
  });
}

function tpvPdfFreigeben(spurIdx){
  var liste=(typeof spurIdx==='number')?[TPV.spuren[spurIdx]]:TPV.spuren;
  $.each(liste,function(_,sp){
    if(sp&&sp.pdfDoc){try{sp.pdfDoc.destroy();}catch(e){}sp.pdfDoc=null;}
  });
}

/* Bedienelemente in der PDF-Ansicht: im Ruhezustand unsichtbar, damit
   wirklich nur die Seiten zu sehen sind. Eine Mausbewegung oder eine
   Berührung holt sie kurz zurück — ohne das käme man ohne Tastatur nicht
   mehr aus der Ansicht heraus. Eingeklappt bleibt die Leiste eingeklappt:
   das war eine ausdrückliche Entscheidung des Nutzers. */
function tpvChromeZeigen(){
  if(tpvSpur(0).pdf<0||tpvGeteilt()||TPV.leisteAus)return;
  $('#tp-vollbild').addClass('tpv-chrome');
  if(TPV.chromeTimer)clearTimeout(TPV.chromeTimer);
  TPV.chromeTimer=setTimeout(function(){
    $('#tp-vollbild').removeClass('tpv-chrome');
  },2600);
}
function tpvChromeStoppen(){
  if(TPV.chromeTimer){clearTimeout(TPV.chromeTimer);TPV.chromeTimer=null;}
  $('#tp-vollbild').removeClass('tpv-chrome');
}

/* ── Menüleiste ein- und ausklappen ────────────────────────────────────
   Am Beckenrand zählt jeder Zentimeter Bildfläche. Die Leiste lässt sich
   deshalb wegklappen; ein Doppelklick auf die Fläche holt sie zurück
   (ebenso der schmale Griff, der oben stehen bleibt — ohne den wüsste
   niemand, dass da noch etwas ist). */
function tpvLeisteAnwenden(){
  $('#tp-vollbild').toggleClass('tpv-leiste-aus',!!TPV.leisteAus);
  $('#tpv-einklappen').attr('aria-expanded',TPV.leisteAus?'false':'true');
  if(TPV.leisteAus)tpvChromeStoppen();
}
function tpvLeisteSetzen(aus){
  if(TPV.leisteAus===!!aus)return;
  TPV.leisteAus=!!aus;
  tpvLeisteAnwenden();
  // PDF-Seiten füllen die Breite — die ändert sich beim Klappen nicht,
  // die Höhe schon. Neu zeichnen ist nicht nötig.
}

// Fortschrittsleiste: eine Marke je Übung, zugleich Sprungziel.
// Nur ohne Splitscreen — mit zwei Spuren gehört die Navigation in die Spur.
function tpvFortschrittRendern(){
  var $f=$('#tpv-fortschritt');
  var sp=tpvSpur(0);
  if(tpvGeteilt()||sp.sessions.length<2){ $f.prop('hidden',true).empty(); return; }
  var h='';
  $.each(sp.sessions,function(i){
    h+='<button type="button" class="tpv-seg'+(i===sp.fokus?' an':'')+'" data-i="'+i+'"'
      +' aria-label="Übung '+(i+1)+' anzeigen"></button>';
  });
  $f.prop('hidden',false).html(h);
}

/** Inhalt einer Spur (Übersicht oder Einzelübung) als HTML. */
function tpvSpurHtml(spurIdx){
  var sp=tpvSpur(spurIdx),h='';
  var einzeln=sp.fokus>=0&&sp.sessions[sp.fokus];
  if(einzeln)return tpvUebungHtml(sp.sessions[sp.fokus],sp.fokus,true,spurIdx,sp.sessions.length);
  var gi=tpGliederungInfo(sp.sessions);
  $.each(sp.sessions,function(i,s){
    if(gi.abschnittVor[i]!==undefined)h+='<div class="tpv-abschnitt">'+esc(gi.abschnittVor[i])+(gi.mAbschnittAb[i]?'<span>'+tpMeterText(gi.mAbschnittAb[i])+'</span>':'')+'</div>';
    if(gi.serieVor[i])h+='<div class="tpv-serie">'+esc(tpSerieText(gi.serieVor[i]))+'</div>';
    h+=tpvUebungHtml(s,i,false,spurIdx,sp.sessions.length);
  });
  $.each(sp.dateien,function(i,f){h+=tpvDateiHtml(f,i,spurIdx);});
  return h||'<div class="tpv-text">Dieser Plan enthält noch keine Übungen.</div>';
}

/** Kopfzeile einer Spur im Splitscreen — dort sitzt deren eigene Navigation. */
function tpvSpurKopfHtml(spurIdx){
  var sp=tpvSpur(spurIdx);
  var einzeln=sp.fokus>=0&&sp.sessions[sp.fokus];
  var imPdf=sp.pdf>=0&&sp.dateien[sp.pdf];
  var h='<div class="tpv-spur-kopf">'
    +'<span class="tpv-spur-titel">'+esc(sp.titel||'Trainingsplan')+'</span>'
    +'<span class="tpv-spur-knoepfe">';
  if(einzeln||imPdf)h+='<button type="button" class="tpv-btn tpv-btn-mini tpv-spur-alle" data-p="'+spurIdx+'">'
    +(imPdf?'Zurück zum Plan':'Alle Übungen')+'</button>';
  if(einzeln&&sp.sessions.length>1){
    h+='<button type="button" class="tpv-btn tpv-btn-mini tpv-spur-zurueck" data-p="'+spurIdx+'" aria-label="Vorherige Übung">‹</button>'
      +'<button type="button" class="tpv-btn tpv-btn-mini tpv-spur-weiter" data-p="'+spurIdx+'" aria-label="Nächste Übung">›</button>';
  }
  if(imPdf&&sp.dateien.length>1){
    h+='<button type="button" class="tpv-btn tpv-btn-mini tpv-spur-zurueck" data-p="'+spurIdx+'" aria-label="Vorherige PDF">‹</button>'
      +'<button type="button" class="tpv-btn tpv-btn-mini tpv-spur-weiter" data-p="'+spurIdx+'" aria-label="Nächste PDF">›</button>';
  }
  h+='<button type="button" class="tpv-btn tpv-btn-mini tpv-btn-x tpv-spur-zu" data-p="'+spurIdx+'" aria-label="Diesen Plan schließen">✕</button>';
  return h+'</span></div>';
}

/* Nach jedem Zeichnen: Badeuhr je nach angezeigter Session. */
function tpvRendern(){ tpvRendernInhalt(); tpvBuAnwenden(); tppMarkieren(); }
function tpvRendernInhalt(){
  var $box=$('#tpv-inhalt'), $wrap=$('#tp-vollbild');
  var geteilt=tpvGeteilt();

  $('#tpv-titel').text($.map(TPV.spuren,function(sp){return sp.titel||'Trainingsplan';}).join('  ·  '));
  $('#tpv-split').text(geteilt?'Splitscreen beenden':'Splitscreen');
  $wrap.toggleClass('tpv-geteilt',geteilt);

  // ── Eine Spur: unverändert schlicht, PDF ohne jede Bedienleiste ──
  if(!geteilt){
    var sp=tpvSpur(0);
    var imPdf=sp.pdf>=0&&sp.dateien[sp.pdf];
    if(imPdf){
      $wrap.removeClass('tpv-fokus').addClass('tpv-pdfmodus');
      $('#tpv-fortschritt').prop('hidden',true).empty();
      $('#tpv-alle').prop('hidden',false).text('Zurück zum Plan');
      $('#tpv-zurueck,#tpv-weiter').prop('hidden',sp.dateien.length<2);
      $('#tpv-hinweis').text(sp.dateien[sp.pdf].dateiname);
      $box.scrollTop(0);
      tpvPdfZeichnen(0);
      tpvChromeZeigen();
      return;
    }
    $wrap.removeClass('tpv-pdfmodus');
    tpvChromeStoppen();
    tpvPdfFreigeben(0);
    sp.pdfLauf++;   // laufendes Zeichnen verwerfen
    $('#tpv-alle').text('Alle Übungen');

    var einzeln=sp.fokus>=0&&sp.sessions[sp.fokus];
    $box.html(tpvSpurHtml(0)).scrollTop(0);
    tpvFortschrittRendern();
    $wrap.toggleClass('tpv-fokus',!!einzeln);
    $('#tpv-alle').prop('hidden',!einzeln);
    $('#tpv-zurueck,#tpv-weiter').prop('hidden',!einzeln||sp.sessions.length<2);
    var teile=[];
    if(sp.sessions.length)teile.push(sp.sessions.length+' Übungen');
    if(sp.dateien.length)teile.push(sp.dateien.length+' PDF'+(sp.dateien.length===1?'':'s'));
    $('#tpv-hinweis').text(einzeln
      ? 'Übung '+(sp.fokus+1)+' von '+sp.sessions.length+' · ‹ › zum Wechseln'
      : (teile.join(' · ')+(teile.length?' · zum Vergrößern antippen':'')));
    return;
  }

  // ── Splitscreen: zwei Spuren nebeneinander ───────────────────────
  // Die gemeinsame Leiste behält nur, was für beide gilt (Größe,
  // Splitscreen, Schließen). Alles Planbezogene sitzt in der Spur.
  $wrap.removeClass('tpv-pdfmodus tpv-fokus');
  tpvChromeStoppen();
  $('#tpv-fortschritt').prop('hidden',true).empty();
  $('#tpv-alle,#tpv-zurueck,#tpv-weiter').prop('hidden',true);

  var hh='';
  $.each(TPV.spuren,function(i){
    hh+='<div class="tpv-spur'+(i===TPV.aktiv?' an':'')+'" data-p="'+i+'">'
      +tpvSpurKopfHtml(i)
      +'<div class="tpv-spur-inhalt"></div></div>';
  });
  $box.html(hh).scrollTop(0);

  $.each(TPV.spuren,function(i,sp2){
    if(sp2.pdf>=0&&sp2.dateien[sp2.pdf]){ tpvPdfZeichnen(i); }
    else{ sp2.pdfLauf++; tpvPdfFreigeben(i); tpvSpurBox(i).html(tpvSpurHtml(i)).scrollTop(0); }
  });

  $('#tpv-hinweis').text('Splitscreen · jede Seite lässt sich einzeln bedienen · Esc beendet ihn');
}

/** Spur aus einem geladenen Plan befüllen. pdfIndex optional. */
function tpvSpurFuellen(sp,plan,pdfIndex){
  sp.id=(plan&&plan.id)||0;
  sp.sessions=(plan&&plan.sessions)||[];
  sp.dateien=(plan&&plan.dateien)||[];
  sp.titel=(plan&&plan.titel)||'Trainingsplan';
  sp.fokus=-1;
  sp.pdf=-1;
  if(typeof pdfIndex==='number'&&sp.dateien[pdfIndex])sp.pdf=pdfIndex;
  // Ein rein eingescannter Plan hat gar keine Übungen — dann ist die
  // Seitenansicht das, was gemeint ist.
  else if(!sp.sessions.length&&sp.dateien.length)sp.pdf=0;
  return sp;
}

// pdfIndex optional: direkt in die Seitenansicht dieser PDF springen.
/* ── Uhr in der Leiste (Uhrzeit des Geräts, mit Sekunden) ── */
var TPV_UHR=null;
function tpvUhrText(d){ return tpvZwei(d.getHours())+':'+tpvZwei(d.getMinutes())+':'+tpvZwei(d.getSeconds()); }
function tpvUhrStellen(){
  var d=new Date(), el=document.getElementById('tpv-uhr');
  if(el){ el.textContent=tpvUhrText(d); el.setAttribute('datetime',d.toISOString()); }
  /* Auf die volle Sekunde ausrichten, damit die Anzeige nicht hinterherläuft. */
  TPV_UHR=setTimeout(tpvUhrStellen,1000-d.getMilliseconds()+5);
}
function tpvUhrAn(){ tpvUhrAus(); tpvUhrStellen(); }
function tpvUhrAus(){ if(TPV_UHR){ clearTimeout(TPV_UHR); TPV_UHR=null; } }

function tpvOeffnen(plan,pdfIndex){
  tppLaden();
  tpvUhrAn();
  tpvBuLaden();
  tpvPdfFreigeben();
  TPV.spuren=[tpvSpurFuellen(tpvSpurNeu(),plan,pdfIndex)];
  TPV.aktiv=0;
  TPV.leisteAus=false;
  tpvLeisteAnwenden();
  $('#tpv-waehler').prop('hidden',true);
  $('#tp-vollbild').prop('hidden',false);
  TPV.skala=tpvSkalaLaden();
  tpvSkalaAnwenden();
  tpvRendern();
  // Echtes Vollbild, wo der Browser es zulässt — sonst deckt die Ebene
  // ohnehin schon den ganzen Bildschirm ab.
  var el=document.getElementById('tp-vollbild');
  if(el&&el.requestFullscreen){ el.requestFullscreen().catch(function(){}); }
  $('body').css('overflow','hidden');
  tpvBuAnwenden();
}

function tpvSchliessen(){
  tppZuruecksetzen();
  tpvUhrAus();
  tpvBuAus();
  tpwAllesStoppen();
  tpvPdfFreigeben();
  $.each(TPV.spuren,function(_,sp){sp.pdfLauf++;});
  TPV.spuren=[tpvSpurNeu()];
  TPV.aktiv=0;
  TPV.leisteAus=false;
  if(TPV.klickTimer){clearTimeout(TPV.klickTimer);TPV.klickTimer=null;}
  tpvChromeStoppen();
  $('#tpv-waehler').prop('hidden',true);
  $('#tpv-inhalt').empty();
  $('#tp-vollbild').prop('hidden',true)
    .removeClass('tpv-fokus tpv-pdfmodus tpv-geteilt tpv-leiste-aus');
  $('body').css('overflow','');
  if(document.fullscreenElement&&document.exitFullscreen){ document.exitFullscreen().catch(function(){}); }
}

// In der PDF-Ansicht blättern die Pfeile durch die PDFs des Plans.
function tpvPdfBlaettern(richtung,spurIdx){
  var sp=tpvSpur(spurIdx||0);
  if(sp.pdf<0||sp.dateien.length<2)return;
  sp.pdf=(sp.pdf+richtung+sp.dateien.length)%sp.dateien.length;
  tpvPdfFreigeben(TPV.spuren.indexOf(sp));
  tpvRendern();
}

function tpvBlaettern(richtung,spurIdx){
  var sp=tpvSpur(spurIdx||0);
  if(sp.fokus<0||!sp.sessions.length)return;
  sp.fokus=(sp.fokus+richtung+sp.sessions.length)%sp.sessions.length;
  tpvRendern();
}

/** "Alle Übungen" bzw. "Zurück zum Plan" für eine Spur. */
function tpvZurueckZurUebersicht(spurIdx){
  var sp=tpvSpur(spurIdx||0);
  if(sp.pdf>=0){
    /* Auch wenn hinter der Seitenansicht nur ein leerer Plan steht,
       wird NICHT geschlossen. Vorher führte dieser Knopf in genau dem
       Fall gleich hinaus — und wer nur zurück wollte, stand wieder in
       der Liste. Die Übersicht sagt dann selbst, dass der Plan noch
       keine Übungen hat. Hinaus geht es über das ✕. */
    sp.pdf=-1;tpvRendern();return;
  }
  sp.fokus=-1;tpvRendern();
}

/* ── Splitscreen ──────────────────────────────────────────────────────
   Der Auswahldialog liegt bewusst INNERHALB von #tp-vollbild: im echten
   Vollbild zeichnet der Browser nur den Teilbaum des Vollbild-Elements —
   ein normales Modal wäre schlicht unsichtbar. */
function tpvWaehlerOeffnen(){
  var $w=$('#tpv-waehler'), $l=$('#tpv-waehler-liste');
  $w.prop('hidden',false);
  $l.html('<div class="i-laedt tpv-waehler-info">Wird geladen…</div>');
  var bauen=function(){
    var offen={};
    $.each(TPV.spuren,function(_,sp){offen[String(sp.id)]=true;});
    var abschnitt=function(titel,liste){
      var t='';
      $.each(liste||[],function(_,p){
        if(offen[String(p.id)])return;   // schon offen
        t+='<button type="button" class="tpv-waehler-plan" data-id="'+p.id+'">'
          +'<span class="tpv-waehler-name">'+esc(p.titel)+'</span>'
          +'<span class="tpv-waehler-meta">'+(p.sessions_anzahl||0)+' Sessions'
          +(p.ersteller_name?' · '+esc(p.ersteller_name):'')+'</span></button>';
      });
      return t?'<div class="tpv-waehler-gruppe">'+esc(titel)+'</div>'+t:'';
    };
    var h=abschnitt('Meine Pläne',TP.eigene)+abschnitt('Freigegeben',TP.freigegeben);
    $l.html(h||'<div class="tpv-waehler-info">Kein weiterer Trainingsplan verfügbar.</div>');
  };
  if((TP.eigene&&TP.eigene.length)||(TP.freigegeben&&TP.freigegeben.length)){bauen();return;}
  ajax('lsv07i_tp_liste').done(function(r){
    if(!r||!r.success){$l.html('<div class="tpv-waehler-info">Die Pläne konnten nicht geladen werden.</div>');return;}
    TP.eigene=r.data.eigene||[];TP.freigegeben=r.data.freigegeben||[];
    bauen();
  }).fail(function(){
    $l.html('<div class="tpv-waehler-info">Die Pläne konnten nicht geladen werden.</div>');
  });
}

function tpvSplitBeenden(){
  if(!tpvGeteilt())return;
  tpvPdfFreigeben(1);
  TPV.spuren[1].pdfLauf++;
  TPV.spuren=[TPV.spuren[0]];
  TPV.aktiv=0;
  tpvRendern();
}

/** Spur schließen; die andere bleibt als einzelner Plan stehen. */
function tpvSpurSchliessen(spurIdx){
  if(!tpvGeteilt()){tpvSchliessen();return;}
  tpvPdfFreigeben(spurIdx);
  TPV.spuren[spurIdx].pdfLauf++;
  TPV.spuren.splice(spurIdx,1);
  TPV.aktiv=0;
  tpvRendern();
}

$(document).on('click','#tp-view-vollbild',function(){
  if(!TP.aktuell){toast('Bitte zuerst einen Trainingsplan öffnen.','err');return;}
  closeModal('m-tp-view');
  tpvOeffnen(TP.aktuell);
});

/* Übung antippen -> nur diese anzeigen.
   Ist die Leiste eingeklappt, dient ein Doppelklick zum Ausklappen. Der
   erste Klick wird deshalb kurz zurückgehalten, damit er den Doppelklick
   nicht überholt. Bei ausgeklappter Leiste passiert alles sofort. */
function tpvKarteAktivieren($el){
  var p=parseInt($el.data('p'),10)||0;
  var sp=tpvSpur(p);
  TPV.aktiv=p;
  if($el.hasClass('tpv-datei')){ sp.pdf=parseInt($el.data('pdf'),10); sp.fokus=-1; }
  else { sp.fokus=parseInt($el.data('i'),10); }
  tpvRendern();
}
$(document).on('click','#tpv-inhalt .tpv-uebung:not(.tpv-gross)',function(){
  var $el=$(this);
  if(!TPV.leisteAus){ tpvKarteAktivieren($el); return; }
  if(TPV.klickTimer)clearTimeout(TPV.klickTimer);
  TPV.klickTimer=setTimeout(function(){ TPV.klickTimer=null; tpvKarteAktivieren($el); },240);
});
$(document).on('keydown','#tpv-inhalt .tpv-uebung',function(e){
  // Tasten in Knöpfen, Videos und Links gehören diesen, nicht der Karte.
  if($(e.target).closest('button,a,input,video,iframe').length)return;
  if(e.key==='Enter'||e.key===' '){e.preventDefault();tpvKarteAktivieren($(this));}
});

$(document).on('click','#tpv-fortschritt .tpv-seg',function(){
  tpvSpur(0).fokus=parseInt($(this).data('i'),10);
  TPV.aktiv=0;
  tpvRendern();
});

$(document).on('click','#tpv-kleiner',function(){tpvSkalaAendern(-1);});
$(document).on('click','#tpv-groesser',function(){tpvSkalaAendern(1);});

$(document).on('click','#tpv-alle',function(){tpvZurueckZurUebersicht(0);});
$(document).on('click','#tpv-zurueck',function(){
  tpvSpur(0).pdf>=0?tpvPdfBlaettern(-1,0):tpvBlaettern(-1,0);
});
$(document).on('click','#tpv-weiter',function(){
  tpvSpur(0).pdf>=0?tpvPdfBlaettern(1,0):tpvBlaettern(1,0);
});
$(document).on('click','#tpv-schliessen',function(){tpvSchliessen();});

// Spur-eigene Bedienung im Splitscreen
$(document).on('click','.tpv-spur-alle',function(e){
  e.stopPropagation();tpvZurueckZurUebersicht(parseInt($(this).data('p'),10)||0);
});
$(document).on('click','.tpv-spur-zurueck',function(e){
  e.stopPropagation();
  var p=parseInt($(this).data('p'),10)||0;
  tpvSpur(p).pdf>=0?tpvPdfBlaettern(-1,p):tpvBlaettern(-1,p);
});
$(document).on('click','.tpv-spur-weiter',function(e){
  e.stopPropagation();
  var p=parseInt($(this).data('p'),10)||0;
  tpvSpur(p).pdf>=0?tpvPdfBlaettern(1,p):tpvBlaettern(1,p);
});
$(document).on('click','.tpv-spur-zu',function(e){
  e.stopPropagation();tpvSpurSchliessen(parseInt($(this).data('p'),10)||0);
});
// Ein Klick in eine Spur macht sie zur aktiven — die Pfeiltasten wirken dort.
$(document).on('click','#tpv-inhalt .tpv-spur',function(){
  var p=parseInt($(this).data('p'),10)||0;
  if(TPV.aktiv===p)return;
  TPV.aktiv=p;
  $('#tpv-inhalt .tpv-spur').removeClass('an').filter('[data-p="'+p+'"]').addClass('an');
});

// Splitscreen an/aus
$(document).on('click','#tpv-split',function(){
  if(tpvGeteilt()){tpvSplitBeenden();return;}
  tpvWaehlerOeffnen();
});
$(document).on('click','#tpv-waehler-zu',function(){$('#tpv-waehler').prop('hidden',true);});
$(document).on('click','.tpv-waehler-plan',function(){
  var id=parseInt($(this).data('id'),10);
  var $b=$(this).prop('disabled',true);
  $b.find('.tpv-waehler-meta').text('Wird geladen…');
  ajax('lsv07i_tp_get',{id:id}).done(function(r){
    if(!r||!r.success){
      $('#tpv-waehler-liste').html('<div class="tpv-waehler-info">'
        +esc((r&&r.data&&r.data.message)||'Der Plan konnte nicht geladen werden.')+'</div>');
      return;
    }
    if(TPV.spuren.length>1)TPV.spuren=[TPV.spuren[0]];
    TPV.spuren.push(tpvSpurFuellen(tpvSpurNeu(),r.data));
    TPV.aktiv=1;
    $('#tpv-waehler').prop('hidden',true);
    tpvRendern();
  }).fail(function(){
    $('#tpv-waehler-liste').html('<div class="tpv-waehler-info">Der Plan konnte nicht geladen werden.</div>');
  });
});

// Menüleiste ein-/ausklappen
$(document).on('click','#tpv-einklappen',function(){tpvLeisteSetzen(true);});
$(document).on('click','#tpv-griff',function(){tpvLeisteSetzen(false);});
$(document).on('dblclick','#tp-vollbild',function(){
  if(TPV.klickTimer){clearTimeout(TPV.klickTimer);TPV.klickTimer=null;}
  if(TPV.leisteAus)tpvLeisteSetzen(false);
});

// In der PDF-Ansicht sind die Knöpfe ausgeblendet — Bewegung/Berührung
// holt sie kurz zurück.
$(document).on('mousemove touchstart','#tp-vollbild',function(){
  if(tpvSpur(0).pdf>=0)tpvChromeZeigen();
});

$(document).on('keydown',function(e){
  if($('#tp-vollbild').prop('hidden'))return;
  if(!$('#tpv-waehler').prop('hidden')){
    if(e.key==='Escape'){e.preventDefault();$('#tpv-waehler').prop('hidden',true);}
    return;
  }
  if(!$('#tpv-presenter').prop('hidden')){
    if(e.key==='Escape'){e.preventDefault();tppHilfe(false);}
    return;
  }
  var pt=tppTaste(e);
  if(pt){ e.preventDefault(); tppAusfuehren(pt); return; }
  var sp=tpvSpur(TPV.aktiv);
  if(e.key==='Escape'){
    e.preventDefault();
    if(TPV.leisteAus){tpvLeisteSetzen(false);return;}
    var offen=false;
    $.each(TPV.spuren,function(_,s2){
      if(s2.pdf>=0&&s2.sessions.length){s2.pdf=-1;offen=true;}
      else if(s2.fokus>=0){s2.fokus=-1;offen=true;}
    });
    if(offen){tpvRendern();return;}
    if(tpvGeteilt()){tpvSplitBeenden();return;}
    /* Hier endet Escape. Geschlossen wird der Trainingsplan nur über
       das ✕ — ausdrücklich so gewollt, damit er am Beckenrand nicht
       durch einen Fehlgriff verschwindet. Das ✕ erreicht man auch mit
       der Tastatur (Tabulator). */
    tpvChromeZeigen();
  }

  else if(e.key==='+'||e.key==='='){ e.preventDefault(); tpvSkalaAendern(1); }
  else if(e.key==='-'||e.key==='_'){ e.preventDefault(); tpvSkalaAendern(-1); }
});

/* Verlässt der Nutzer das echte Vollbild (F11, Escape, Wischgeste am
   Tablet), bleibt der Trainingsplan OFFEN.

   Vorher wurde er hier geschlossen — und das war der häufigste Grund,
   aus dem er „plötzlich weg" war: Am Beckenrand wischt man leicht
   einmal zu weit, der Browser verlässt daraufhin sein Vollbild, und der
   Plan ging mit. Die Ebene liegt ohnehin `position:fixed; inset:0`,
   deckt also auch ohne echtes Vollbild den ganzen Bildschirm ab. Wer
   wirklich hinaus will, nimmt das ✕. */
$(document).on('fullscreenchange',function(){
  if(document.fullscreenElement) return;
  if($('#tp-vollbild').prop('hidden')) return;
  /* Die Bedienleiste wieder hervorholen: Wer gerade aus dem Vollbild
     gefallen ist, soll das ✕ sehen. */
  if(TPV.leisteAus) tpvLeisteSetzen(false);
  tpvChromeZeigen();
});

// Zeilenliste für einen Text, die einzelne Zeilenumbrüche als erzwungenen
// Umbruch UND Leerzeilen als sichtbaren Absatzabstand behält — jsPDFs
// splitTextToSize allein würde eingegebene Absätze zu einem Textblock verschmelzen.
function tpAbsatzZeilen(doc,text,width){
  var zeilen=String(text||'').replace(/\r\n/g,'\n').split('\n');
  var out=[];
  $.each(zeilen,function(_,z){
    if(z===''){out.push('');return;}
    out=out.concat(doc.splitTextToSize(z,width));
  });
  return out;
}

/* ── PDF-Kopf für ALLE PDFs des internen Bereichs ─────────────────────
   Oben links das WordPress-Seitenlogo, daneben Titel und Untertitel in
   dunkler Schrift, darunter eine feine Linie — keine Farbfläche. Das Logo
   wird einmal geladen und dann für jedes PDF wiederverwendet. */
var PDF_LOGO={fertig:false,daten:null,warten:[]};
function pdfLogo(fertig){
  if(PDF_LOGO.fertig){ fertig(PDF_LOGO.daten); return; }
  PDF_LOGO.warten.push(fertig);
  if(PDF_LOGO.warten.length>1)return;
  tpPdfLogo(function(l){
    PDF_LOGO.fertig=true; PDF_LOGO.daten=l;
    var w=PDF_LOGO.warten; PDF_LOGO.warten=[];
    $.each(w,function(_,f){ try{ f(l); }catch(e){ if(window.console)console.error(e); } });
  });
}
/** Zeichnet den Kopf und gibt die y-Position für den Inhalt zurück. */
function pdfKopf(doc,logo,titel,sub,M){
  var W=doc.internal.pageSize.getWidth(), x=M;
  if(logo){
    var lh=14, lw=lh*logo.w/logo.h;
    if(lw>50){ lw=50; lh=lw*logo.h/logo.w; }
    try{ doc.addImage(logo.data,'PNG',M,8,lw,lh); x=M+lw+5; }catch(e){}
  }
  doc.setTextColor(25,25,25);doc.setFontSize(15);doc.setFont(undefined,'bold');
  doc.text(doc.splitTextToSize(String(titel||''),W-M-x)[0]||'',x,14);
  if(sub){
    doc.setFontSize(9);doc.setFont(undefined,'normal');doc.setTextColor(90);
    doc.text(doc.splitTextToSize(String(sub),W-M-x)[0]||'',x,20);
  }
  doc.setDrawColor(210);doc.line(M,25,W-M,25);
  doc.setTextColor(25,25,25);doc.setFont(undefined,'normal');
  return 33;
}

/* Seitenlogo für PDFs laden (als PNG, damit jsPDF es sicher einbettet).
   Liegt das Logo auf einem fremden Server ohne Freigabe oder lädt es nicht,
   bleibt die Ecke leer — das PDF entsteht trotzdem. */
function tpPdfLogo(fertig){
  var url=(window.LSV07I&&LSV07I.logo_url)||'';
  if(!/^https?:\/\//i.test(url)){fertig(null);return;}
  var erledigt=false, img=new Image();
  function ende(x){ if(!erledigt){erledigt=true;fertig(x);} }
  var t=setTimeout(function(){ende(null);},5000);
  img.crossOrigin='anonymous';
  img.onload=function(){
    clearTimeout(t);
    try{
      var w=img.naturalWidth, h=img.naturalHeight;
      if(!w||!h){ende(null);return;}
      var c=document.createElement('canvas'); c.width=w; c.height=h;
      c.getContext('2d').drawImage(img,0,0);
      ende({data:c.toDataURL('image/png'),w:w,h:h});
    }catch(e){ ende(null); }
  };
  img.onerror=function(){clearTimeout(t);ende(null);};
  img.src=url;
}

$('#tp-view-pdf').on('click',function(){
  if(!window.jspdf||!window.jspdf.jsPDF){toast('PDF-Bibliothek nicht geladen. Bitte Seite neu laden.','err');return;}
  if(!TP.aktuell){toast('Kein Trainingsplan geladen.','err');return;}
  var d=TP.aktuell;
  pdfLogo(function(logo){ tpPdfErzeugen(d,logo); });
});

function tpPdfErzeugen(d,logo){
  var doc=new window.jspdf.jsPDF({unit:'mm',format:'a4'});
  var W=210,M=14,y=18;
  /* Kopf ohne Farbfläche: oben links das Seitenlogo, daneben Titel und
     Untertitel in dunkler Schrift, darunter eine feine Linie. */
  function head(){
    var sub='Trainingsplan'+(d.ersteller_name?' · von '+d.ersteller_name:'')+' · erstellt am '+pdfDe(heuteLokal());
    y=pdfKopf(doc,logo,d.titel,sub,M);
  }
  function pageBreak(need){
    if(y+need>283){doc.addPage();y=16;}
  }
  head();
  var pu=tpUmfang(d.sessions);
  if(pu.gesamt){
    var lz=[]; $.each(TP_LAGE_REIHE,function(_,l){ if(pu.lagen[l])lz.push(TP_LAGE[l]+' '+tpMeterText(pu.lagen[l]).replace('\u00a0',' ')); });
    doc.setFontSize(10);doc.setFont(undefined,'bold');
    doc.text('Umfang: '+tpMeterText(pu.gesamt).replace('\u00a0',' ')+(lz.length>1?'  ('+lz.join(' · ')+')':''),M,y);
    doc.setFont(undefined,'normal');y+=7;
  }

  var pgi=tpGliederungInfo(d.sessions);
  $.each(d.sessions,function(i,s){
    if(pgi.abschnittVor[i]!==undefined){
      pageBreak(20);
      doc.setFontSize(13);doc.setFont(undefined,'bold');doc.setTextColor(30,64,175);
      doc.text(pgi.abschnittVor[i]+(pgi.mAbschnittAb[i]?'  ·  '+tpMeterText(pgi.mAbschnittAb[i]).replace('\u00a0',' '):''),M,y);
      doc.setTextColor(25,25,25);y+=7;
    }
    if(pgi.serieVor[i]){
      pageBreak(18);
      doc.setFontSize(11);doc.setFont(undefined,'bold');
      var sm=pgi.mSerie[pgi.serieVor[i].nr];
      doc.text(tpSerieText(pgi.serieVor[i])+(sm?'  ·  '+tpMeterText(sm).replace('\u00a0',' '):''),M,y);
      y+=6;
    }
    var M0=M; if(parseInt(s.serie_nr,10))M=M0+6;
    pageBreak(14);
    doc.setFontSize(12);doc.setFont(undefined,'bold');
    doc.text((i+1)+'. '+[s.anzahl,s.strecke].filter(Boolean).join(' · '),M,y);
    y+=6;
    var pab=parseInt(s.abgang,10)||0, pm=tpSessionMeter(s.anzahl,s.strecke), pz=[];
    if(pab)pz.push('Abgang '+tpSekInZeit(pab));
    if(s.intensitaet)pz.push(TP_INT[s.intensitaet]?TP_INT[s.intensitaet]+(s.intensitaet==='TECH'?'':' ('+s.intensitaet+')'):s.intensitaet);
    if(pm)pz.push(tpMeterText(pm).replace('\u00a0',' '));
    if(pz.length){
      pageBreak(5);
      doc.setFontSize(9.5);doc.setFont(undefined,'bold');doc.setTextColor(30,64,175);
      doc.text(pz.join('  ·  '),M,y);
      doc.setTextColor(25,25,25);doc.setFont(undefined,'normal');y+=5;
    }
    if(s.ausruestung){
      doc.setFontSize(9);doc.setFont(undefined,'italic');doc.setTextColor(90);
      pageBreak(5);
      doc.text('Ausrüstung: '+s.ausruestung,M,y);
      doc.setTextColor(25,25,25);doc.setFont(undefined,'normal');y+=5;
    }
    if(s.beschreibung){
      doc.setFontSize(10);doc.setFont(undefined,'normal');
      var zeilen=tpAbsatzZeilen(doc,s.beschreibung,W-2*M);
      $.each(zeilen,function(_,z){pageBreak(4.6);doc.text(z,M,y);y+=4.6;});
    }
    if(s.kommentar){
      pageBreak(5);
      doc.setFontSize(9);doc.setFont(undefined,'italic');doc.setTextColor(90);
      doc.text('Kommentar:',M,y);y+=4.4;
      doc.setFont(undefined,'normal');
      var kzeilen=tpAbsatzZeilen(doc,s.kommentar,W-2*M);
      $.each(kzeilen,function(_,z){pageBreak(4.4);doc.text(z,M,y);y+=4.4;});
      doc.setTextColor(25,25,25);
    }
    /* Videos: nur der Link, anklickbar. Timer und Startsignal gehören
       ins Vollbild am Beckenrand, nicht aufs Papier. */
    var vids=$.isArray(s.videos)?s.videos.filter(function(u){return /^https?:\/\//i.test(u);}):[];
    if(vids.length){
      pageBreak(5);
      doc.setFontSize(9);doc.setFont(undefined,'bold');doc.setTextColor(25,25,25);
      doc.text(vids.length===1?'Video:':'Videos:',M,y);y+=4.4;
      doc.setFont(undefined,'normal');doc.setTextColor(30,64,175);
      $.each(vids,function(_,u){
        $.each(doc.splitTextToSize(u,W-2*M),function(_,z){
          pageBreak(4.4);
          doc.text(z,M,y);
          doc.link(M,y-3.2,doc.getTextWidth(z),4.2,{url:u});
          y+=4.4;
        });
      });
      doc.setTextColor(25,25,25);
    }
    y+=3;pageBreak(4);doc.setDrawColor(225);doc.line(M,y,W-M0,y);y+=6;
    M=M0;
  });

  doc.setFontSize(8);doc.setTextColor(120);
  doc.text('LSV07 Intern · Trainingsplan',M,290);
  doc.save('Trainingsplan_'+String(d.titel||'plan').replace(/[^a-z0-9äöüß]+/gi,'_')+'.pdf');
  toast('Trainingsplan als PDF erstellt.');
}

/* ══ BENACHRICHTIGUNGEN: Admin erstellt, jeder Nutzer sieht sie über
   die Glocke auf der Startseite und markiert sie als gelesen; Admin
   sieht je Benachrichtigung eine Lesebestätigung. ═══════════════════ */

// ── Nutzer-Ansicht (Glocken-Modal) ───────────────────────────────────
function loadBenListe(){
  skel($('#ben-liste'),'rows',3);
  ajax('lsv07i_ben_liste').done(function(r){
    if(!r||!r.success){$('#ben-liste').html('<span class="i-muted">'+esc((r&&r.data&&r.data.message)||'Fehler.')+'</span>');return;}
    renderBenListe(r.data.benachrichtigungen||[]);
    homeBenBadge();
  }).fail(function(xhr){$('#ben-liste').html('<span class="i-muted">'+esc(errMsg(xhr))+'</span>');});
}

function renderBenListe(liste){
  if(!liste.length){$('#ben-liste').html('<div class="i-hint">Noch keine Benachrichtigungen.</div>');return;}
  var h='';
  $.each(liste,function(_,b){
    var ungelesen=!b.gelesen_am;
    h+='<div class="i-card" style="margin-bottom:10px'+(ungelesen?';border-left:3px solid #ef4444':'')+'">'
      +'<div class="i-card-hd">'+esc(b.titel)+'<span class="i-muted" style="font-size:12px;font-weight:400"> · '+esc(b.ersteller_name||'Admin')+' · '+pdfDe((b.erstellt_am||'').slice(0,10))+'</span></div>'
      +'<div class="i-card-bd">'
      +'<div style="white-space:pre-wrap;font-size:14px;line-height:1.5;margin-bottom:10px">'+esc(b.text)+'</div>'
      +(ungelesen
        ?'<button type="button" class="i-btn i-btn-p i-btn-sm ben-gelesen" data-id="'+b.id+'">Als gelesen markieren</button>'
        :'<span class="i-muted" style="font-size:12px">✓ Gelesen am '+pdfDe((b.gelesen_am||'').slice(0,10))+'</span>')
      +'</div></div>';
  });
  $('#ben-liste').html(h);
}

$(document).on('click','.ben-gelesen',function(){
  var id=$(this).data('id');
  var $btn=$(this).beschaeftigt('Wird markiert…');
  ajax('lsv07i_ben_als_gelesen',{id:id}).done(function(r){
    if(!r||!r.success){toast((r&&r.data&&r.data.message)||'Fehler.','err');$btn.frei('Als gelesen markieren');return;}
    loadBenListe();
  });
});

// ── Admin-Ansicht (Erstellen + Lesebestätigung) ──────────────────────
function loadBenAdmin(){
  skel($('#ben-adm-liste'),'rows',3);
  ajax('lsv07i_ben_admin_liste').done(function(r){
    if(!r||!r.success){$('#ben-adm-liste').html('<span class="i-muted">'+esc((r&&r.data&&r.data.message)||'Fehler.')+'</span>');return;}
    renderBenAdmin(r.data.benachrichtigungen||[]);
  }).fail(function(xhr){$('#ben-adm-liste').html('<span class="i-muted">'+esc(errMsg(xhr))+'</span>');});
}

function renderBenAdmin(liste){
  if(!liste.length){$('#ben-adm-liste').html('<div class="i-hint">Noch keine Benachrichtigungen erstellt.</div>');return;}
  var h='';
  $.each(liste,function(_,b){
    var leser=b.leser||[];
    var leserListe='';
    $.each(leser,function(_,l){
      leserListe+='<div style="font-size:12px;padding:4px 0;border-bottom:1px solid #e2ecf5">'+esc(l.name||'?')+' <span class="i-muted">— '+pdfDe((l.gelesen_am||'').slice(0,10))+' '+esc((l.gelesen_am||'').slice(11,16))+'</span></div>';
    });
    h+='<div class="i-card" style="margin-bottom:10px">'
      +'<div class="i-card-hd">'+esc(b.titel)+'<span class="i-muted" style="font-size:12px;font-weight:400"> · '+pdfDe((b.erstellt_am||'').slice(0,10))
      +' · '+(b.empfaenger_text?'nur an '+esc(b.empfaenger_text):'an alle')+'</span></div>'
      +'<div class="i-card-bd">'
      +'<div style="white-space:pre-wrap;font-size:13px;line-height:1.5;margin-bottom:10px">'+esc(b.text)+'</div>'
      +'<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:6px">'
      +'<button type="button" class="i-btn i-btn-g i-btn-sm ben-leser-toggle">'+leser.length+' gelesen — Lesebestätigung anzeigen</button>'
      +'<button type="button" class="i-btn i-btn-r i-btn-sm ben-loeschen" data-id="'+b.id+'">Löschen</button>'
      +'</div>'
      +'<div class="ben-leser-liste" style="display:none;margin-top:8px">'+(leserListe||'<span class="i-muted" style="font-size:12px">Noch von niemandem gelesen.</span>')+'</div>'
      +'</div></div>';
  });
  $('#ben-adm-liste').html(h);
}

$(document).on('click','.ben-leser-toggle',function(){
  $(this).closest('.i-card-bd').find('.ben-leser-liste').toggle();
});

$('#ben-geschlecht').on('click',function(){
  if(!confirm('Alle Trainer, in deren Mannschaft Schwimmer ohne Geschlecht sind, bekommen eine Benachrichtigung mit den Namen ihrer Schwimmer. Senden?')) return;
  var $b=$(this).beschaeftigt('Wird gesendet…');
  ajax('lsv07i_meld_geschlecht_aufforderung',{}).done(function(r){
    toast((r&&r.data&&r.data.message)||(r&&r.success?'Gesendet.':'Fehler.'),r&&r.success?'':'err');
    if(r&&r.success) loadBenAdmin();
  }).fail(function(xhr){ toast(errMsg(xhr),'err'); }).always(function(){ $b.frei('Geschlecht abfragen'); });
});

$('#ben-neu').on('click',function(){
  $('#ben-titel').val('');
  $('#ben-text').val('');
  openModal('m-ben-neu');
});

$('#ben-save').on('click',function(){
  var titel=$('#ben-titel').val().trim();
  var text=$('#ben-text').val().trim();
  if(!titel){feldFehler('Bitte einen Titel angeben.','#ben-titel');return;}
  if(!text){feldFehler('Bitte einen Text angeben.','#ben-text');return;}
  var $b=$(this).beschaeftigt('Wird gesendet…');
  ajax('lsv07i_ben_admin_save',{titel:titel,text:text}).done(function(r){
    if(r&&r.success){closeModal('m-ben-neu');toast('Benachrichtigung gesendet.');loadBenAdmin();}
    else toast((r&&r.data&&r.data.message)||'Fehler.','err');
  }).always(function(){$b.frei('Senden');});
});

$(document).on('click','.ben-loeschen',function(){
  if(!confirm('Diese Benachrichtigung wirklich löschen?'))return;
  var id=$(this).data('id');
  ajax('lsv07i_ben_admin_delete',{id:id}).done(function(r){
    if(r&&r.success){toast('Benachrichtigung gelöscht.');loadBenAdmin();}
    else toast((r&&r.data&&r.data.message)||'Fehler.','err');
  });
});

/* ══ REFLEXIONS-AUSWERTUNG (Antworten pro Frage gebündelt) ══════════ */
function loadReflAuswertung(){
  var mann=$('#refl-mann').val();
  var $c=$('#refl-ausw-inhalt');
  if(!mann){$c.html('<div class="i-hint">Bitte zuerst oben eine Mannschaft wählen.</div>');$('#refl-ausw-stat').text('');return;}
  skel($c,'block');
  ajax('lsv07i_refl_auswertung',{mannschaft_id:mann}).done(function(r){
    if(!r.success){$c.html('<span class="i-muted">'+esc(r.data&&r.data.message||'Fehler.')+'</span>');return;}
    var d=r.data;
    $('#refl-ausw-stat').text(d.abgegeben+' von '+d.gesamt+' Bögen abgegeben');
    if(!d.fragen.length){$c.html('<div class="i-hint">Noch keine abgegebenen Bögen in dieser Saison.</div>');return;}
    var h='';
    $.each(d.fragen,function(_,f){
      h+='<div class="i-card" style="margin-bottom:12px"><div class="i-card-hd" style="font-size:14px">'+esc(f.frage)+'</div><div class="i-card-bd" style="display:flex;flex-direction:column;gap:8px">';
      $.each(f.antworten,function(_,a){
        h+='<div style="padding:8px 12px;background:rgba(91,148,255,0.08);border-left:3px solid var(--c-blue);border-radius:6px">'
          +'<div style="font-size:11px;color:#6b6e85;margin-bottom:2px">'+esc(a.name)+'</div>'
          +'<div style="font-size:13px;white-space:pre-wrap;line-height:1.5">'+esc(a.text||'(keine Antwort)')+'</div>'
          +'</div>';
      });
      h+='</div></div>';
    });
    $c.html(h);
  }).fail(function(xhr){$c.html('<span class="i-muted">'+esc(errMsg(xhr))+'</span>');});
}

/* ══ SONDERABRECHNUNG (unter Trainer, eigenes Recht) ═══════════════
   Technisch ganz normale lsv07i_abrechnung mit bereich='sonder' — daher
   wird fürs Einreichen bewusst der BESTEHENDE lsv07i_abr_einreichen-
   Endpunkt wiederverwendet (gleiche Genehmiger, gleiche Kassenwart-
   Liste wie bei "Meine Abrechnung"). Nur Laden/Erstellen und die
   Tag+Stunden-Einträge haben eigene, einfachere Endpunkte.            */
var S_sonderAbr = null;

$('#tr-sonder-laden').on('click', function () {
  var $b = $(this).beschaeftigt('Laden…');
  ajax('lsv07i_sonder_get_or_create', { quartal: $('#tr-sonder-quartal').val(), jahr: $('#tr-sonder-jahr').val() })
    .done(function (r) {
      if (!r.success) { toast(r.data && r.data.message ? r.data.message : 'Fehler.', 'err'); return; }
      S_sonderAbr = r.data;
      renderTrSonder(r.data);
    })
    .fail(function (xhr) { toast(errMsg(xhr), 'err'); })
    .always(function () { $b.frei('Laden / Erstellen'); });
});

function renderTrSonder(abr) {
  var ed = abr.abr_status === 'entwurf' || abr.abr_status === 'zurueck';
  $('#tr-sonder-titel').text('Sonderabrechnung ' + abr.quartal + ' ' + abr.jahr);

  var sb = '<div class="i-sb s-' + abr.abr_status + '"><strong>Status:</strong>&nbsp;' + sBdg(abr.abr_status);
  if (abr.abr_status === 'zurueck' && abr.rueckgabe_grund) sb += ' &nbsp;–&nbsp; <span style="color:#b91c1c">' + esc(abr.rueckgabe_grund) + '</span>';
  sb += '</div>';

  var satz = parseFloat(abr.stundensatz || 0);
  sb += '<div class="i-abr-summe">'
    + '<div class="i-abr-summe-item"><span class="i-abr-summe-label">Stundensatz</span><span class="i-abr-summe-val">' + eur(satz) + '/Std.</span></div>'
    + '<div class="i-abr-summe-item"><span class="i-abr-summe-label">Stunden (' + parseFloat(abr.sonder_stunden || 0).toFixed(2).replace('.', ',') + ' Std.)</span><span class="i-abr-summe-val">' + eur(abr.sonder_betrag) + '</span></div>'
    + '<div class="i-abr-summe-item"><span class="i-abr-summe-label">Gesamt</span><span class="i-abr-summe-val total">' + eur(abr.gesamt) + '</span></div>'
    + '</div>';

  $('#tr-sonder-statusbar').html(sb);
  $('#tr-sonder-aktionen').html(ed ? '<button class="i-btn i-btn-p" id="tr-sonder-einreichen">Einreichen</button>' : '');
  $('#tr-sonder-add').css('display', ed ? 'inline-flex' : 'none');
  $('#tr-sonder-detail-card').css('display', 'block');

  var eintraege = abr.sonder || [];
  if (!eintraege.length) {
    $('#tr-sonder-liste').html('<div class="abr-empty">Noch keine Einträge. Über den Button unten einen Tag mit Stunden hinzufügen.</div>');
    return;
  }
  var h = '';
  $.each(eintraege.slice().sort(function (a, b) { return a.datum.localeCompare(b.datum); }), function (i, t) {
    var std = parseFloat(t.stunden).toFixed(2).replace('.', ',');
    var betrag = parseFloat(t.stunden) * satz;
    var acts = ed
      ? '<button class="i-btn i-btn-g i-btn-sm ts-edit" data-id="' + t.id + '" title="Bearbeiten">✏️</button> <button class="i-btn i-btn-r i-btn-sm ts-del" data-id="' + t.id + '" title="Löschen">🗑</button>'
      : '';
    h += '<div class="i-vi" style="margin-bottom:8px"><div class="i-vh" style="cursor:default"><div>'
      + '<div style="font-weight:600;font-size:13px">' + de(t.datum) + ' &middot; ' + std + ' Std. &middot; ' + eur(betrag) + '</div>'
      + (t.beschreibung ? '<div style="font-size:12px;color:#6b6e85">' + esc(t.beschreibung) + '</div>' : '')
      + '</div><div style="display:flex;gap:6px">' + acts + '</div></div></div>';
  });
  $('#tr-sonder-liste').html(h);
}

$('#tr-sonder-add').on('click', function () {
  if (!S_sonderAbr) { toast('Bitte erst Abrechnung laden.', 'err'); return; }
  $('#mts-id').val(''); $('#mts-datum').val(''); $('#mts-stunden').val('1'); $('#mts-beschreibung').val('');
  $('#mts-abr-id').val(S_sonderAbr.id);
  $('#mts-ttl').text('Eintrag hinzufügen');
  openModal('m-tr-sonder');
});

$(document).on('click', '.ts-edit', function () {
  var tid = $(this).data('id'), t = null;
  $.each((S_sonderAbr && S_sonderAbr.sonder) || [], function (i, e) { if (e.id == tid) t = e; });
  if (!t) return;
  $('#mts-id').val(t.id); $('#mts-abr-id').val(S_sonderAbr.id);
  $('#mts-datum').val(t.datum); $('#mts-stunden').val(t.stunden); $('#mts-beschreibung').val(t.beschreibung || '');
  $('#mts-ttl').text('Eintrag bearbeiten');
  openModal('m-tr-sonder');
});

$(document).on('click', '.ts-del', function () {
  if (!confirm('Eintrag löschen?')) return;
  var $b = $(this).prop('disabled', true);
  ajax('lsv07i_sonder_delete_eintrag', { id: $(this).data('id') }).done(function (r) {
    if (r.success) { S_sonderAbr = r.data; renderTrSonder(r.data); toast('Gelöscht.'); }
    else toast(r.data.message, 'err');
  }).fail(function (xhr) { toast(errMsg(xhr), 'err'); }).always(function () { $b.prop('disabled', false); });
});

$('#mts-save').on('click', function () {
  var datum = $('#mts-datum').val(), stunden = $('#mts-stunden').val();
  if (!datum || !stunden || parseFloat(stunden) <= 0) { toast('Bitte Datum und Stunden angeben.', 'err'); return; }
  var $b = $(this).beschaeftigt('Speichern…');
  ajax('lsv07i_sonder_save_eintrag', {
    abrechnung_id: $('#mts-abr-id').val(), id: $('#mts-id').val(),
    datum: datum, stunden: stunden, beschreibung: $('#mts-beschreibung').val().trim(),
  }).done(function (r) {
    if (r.success) { S_sonderAbr = r.data; renderTrSonder(r.data); closeModal('m-tr-sonder'); toast('Gespeichert.'); }
    else toast(r.data.message, 'err');
  }).always(function () { $b.frei('Speichern'); });
});

// Einreichen: bewusst der BESTEHENDE Endpunkt der regulären Abrechnung —
// Status-Übergänge sind bereich-unabhängig (siehe Kommentar oben).
$(document).on('click', '#tr-sonder-einreichen', function () {
  if (!S_sonderAbr) return;
  if (!confirm('Sonderabrechnung ' + S_sonderAbr.quartal + ' ' + S_sonderAbr.jahr + ' jetzt einreichen? Danach sind keine Änderungen mehr möglich, bis sie genehmigt oder zurückgegeben wird.')) return;
  var $b = $(this).beschaeftigt('Wird eingereicht…');
  ajax('lsv07i_abr_einreichen', { abrechnung_id: S_sonderAbr.id }).done(function (r) {
    if (r.success) { S_sonderAbr = r.data; renderTrSonder(r.data); toast('Eingereicht.'); schrittWeiter('Eingereicht'); }
    else { toast(r.data.message, 'err'); $b.frei('Einreichen'); }
  }).fail(function (xhr) { toast(errMsg(xhr), 'err'); $b.frei('Einreichen'); });
});

})(jQuery);

// Erneuter Aufruf hier am Ende des Footers: erfasst auch Theme-Elemente,
// die im HTML NACH unserem App-Container folgen (z.B. Theme-Footer/Sidebar),
// welche beim frühen Aufruf im <head>-nahen Bereich noch nicht existierten.
if (window.lsv07iIsolate) window.lsv07iIsolate();
