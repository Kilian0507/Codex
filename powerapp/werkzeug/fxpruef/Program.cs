// Prüft die Formeln der Power App mit Microsofts Power-Fx-Bibliothek.
//   fxpruef <formeln.json> <namen.json>
// formeln.json: [{ort, formel, verhalten}]   namen.json: {namen:[…], funktionen:[…]}
// Stufe 1: Syntax (echter Parser, Verhaltensformeln mit ';').
// Stufe 2: Jeder Name und jede Funktion muss bekannt sein (Tippfehler in
// Spalten, Steuerelementen, Variablen, Funktionen fallen auf).
using System.Text.Json;
using Microsoft.PowerFx;
using Microsoft.PowerFx.Syntax;

var formeln = JsonDocument.Parse(File.ReadAllText(args[0])).RootElement;
var namenDoc = JsonDocument.Parse(File.ReadAllText(args[1])).RootElement;
var namen = new HashSet<string>(namenDoc.GetProperty("namen").EnumerateArray().Select(x => x.GetString()), StringComparer.Ordinal);
var funktionen = new HashSet<string>(namenDoc.GetProperty("funktionen").EnumerateArray().Select(x => x.GetString()), StringComparer.Ordinal);
var engine = new Engine(new PowerFxConfig());
int fehler = 0, n = 0;
var unbekannt = new Dictionary<string, List<string>>();
foreach (var f in formeln.EnumerateArray())
{
    n++;
    var ort = f.GetProperty("ort").GetString();
    var text = f.GetProperty("formel").GetString();
    var verhalten = f.GetProperty("verhalten").GetBoolean();
    var opt = new ParserOptions { AllowsSideEffects = true, NumberIsFloat = true };
    var pr = engine.Parse(text, opt);
    if (!pr.IsSuccess)
    {
        fehler++;
        foreach (var e in pr.Errors.Take(2)) Console.WriteLine($"SYNTAX {ort}: {e.Message} @{e.Span?.Min}  ┆ {Ausschnitt(text, e.Span?.Min ?? 0)}");
        continue;
    }
    var v = new Sammler();
    pr.Root.Accept(v);
    foreach (var name in v.Namen)
        if (!namen.Contains(name)) { if (!unbekannt.ContainsKey(name)) unbekannt[name] = new(); unbekannt[name].Add(ort); }
    foreach (var fn in v.Funktionen)
        if (!funktionen.Contains(fn)) { var k = "Funktion " + fn; if (!unbekannt.ContainsKey(k)) unbekannt[k] = new(); unbekannt[k].Add(ort); }
    if (!verhalten && v.HatVerkettung) { fehler++; Console.WriteLine($"VERHALTEN {ort}: ';' nur in Verhaltensformeln (On…)"); }
}
foreach (var (name, orte) in unbekannt.OrderBy(x => x.Key))
{
    fehler++;
    Console.WriteLine($"UNBEKANNT {name}  ({orte.Count}×, z. B. {orte[0]})");
}
Console.WriteLine($"{n} Formeln geprüft, {fehler} Fehler");
return fehler == 0 ? 0 : 1;

static string Ausschnitt(string t, int p) { var a = Math.Max(0, p - 40); return t.Substring(a, Math.Min(80, t.Length - a)).Replace("\n", " "); }

class Sammler : IdentityTexlVisitor
{
    public HashSet<string> Namen = new(); public HashSet<string> Funktionen = new(); public bool HatVerkettung;
    public override void Visit(FirstNameNode node) { Namen.Add(node.Ident.Name.Value); }
    public override bool PreVisit(CallNode node) { Funktionen.Add((node.Head.Namespace.Length == 0 ? "" : node.Head.Namespace.ToDottedSyntax() + ".") + node.Head.Name.Value); return true; }
    public override bool PreVisit(VariadicOpNode node) { if (node.Op == VariadicOp.Chain) HatVerkettung = true; return true; }
    // Datensatz-Felder ({a: 1}) sind keine Namen; Punkt-Zugriffe (x.Feld) prüft die Liste der Spalten
    public override bool PreVisit(DottedNameNode node) { var rechts = node.Right.Name.Value; Namen.Add("." + rechts); return true; }
}
