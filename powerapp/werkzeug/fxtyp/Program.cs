// Typprüfung der Power-App-Formeln mit Microsofts Power-Fx-Bibliothek.
//   fxtyp <typen.json>
// typen.json schreibt app/gen/bau.py: Listen mit Spaltentypen, Steuerelemente, Formeln (Canvas-Funktionen
// schon neutral umgeschrieben, siehe app/gen/typen.py). Ablauf:
//   1. Alle Variablen, Sammlungen und Kontextvariablen erst „zurückgestellt“ (Deferred).
//   2. Jede Formel prüfen; aus Set/ClearCollect/Collect/UpdateContext/Navigate die Typen ablesen,
//      aus Items die Zeilentypen der Galerien und Auswahlfelder.
//   3. Wiederholen, bis sich nichts mehr ändert; dann die Fehler der letzten Runde ausgeben.
using System.Text.Json;
using Microsoft.PowerFx;
using Microsoft.PowerFx.Syntax;
using Microsoft.PowerFx.Types;

var doc = JsonDocument.Parse(File.ReadAllText(args[0])).RootElement;
var feat = (Features)typeof(object).GetMethod("MemberwiseClone", System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Instance).Invoke(Features.PowerFxV1, null);
typeof(Features).GetField("<PowerFxV1CompatibilityRules>k__BackingField", System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Instance).SetValue(feat, false);   // wie Canvas: Tabelle.Spalte erlaubt
var cfg = new PowerFxConfig(feat);
cfg.EnableSetFunction();
cfg.EnableRegExFunctions();
var engine = new RecalcEngine(cfg);
var opts = new ParserOptions { AllowsSideEffects = true, NumberIsFloat = true };

RecordType Rec(params (string, FormulaType)[] f) { var r = RecordType.Empty(); foreach (var (n, t) in f) r = r.Add(n, t); return r; }
var S = FormulaType.String; var N = FormulaType.Number; var B = FormulaType.Boolean;
var person = Rec(("Claims", S), ("DisplayName", S), ("Email", S), ("Department", S), ("JobTitle", S), ("Picture", S));
var lookup = Rec(("Id", N), ("Value", S));
var wahl = Rec(("Value", S));
FormulaType Spalte(string t) => t switch
{
    "text" or "note" or "url" or "bild" => S,
    "zahl" or "waehrung" => N,
    "janein" => B,
    "datum" => FormulaType.Date,
    "zeitpunkt" => FormulaType.DateTime,
    "wahl" => wahl, "wahl*" => wahl.ToTable(),
    "lookup" => lookup, "lookup*" => lookup.ToTable(),
    "person" => person,
    "anhaenge" => Rec(("DisplayName", S), ("AbsoluteUri", S), ("Id", S)).ToTable(),
    _ => throw new Exception("Spaltentyp " + t)
};

var listen = new Dictionary<string, TableType>();
foreach (var l in doc.GetProperty("listen").EnumerateObject())
{
    var r = RecordType.Empty();
    foreach (var s in l.Value.EnumerateObject()) r = r.Add(new NamedFormulaType(s.Name, Spalte(s.Value.GetString())));
    listen[l.Name] = r.ToTable();
}
var steuer = doc.GetProperty("steuer").EnumerateObject().ToDictionary(x => x.Name, x => x.Value);
var formeln = doc.GetProperty("formeln").EnumerateArray().ToList();
var bildschirme = doc.GetProperty("bildschirme").EnumerateArray().Select(x => x.GetString()).ToList();
var fluesse = doc.GetProperty("fluesse").EnumerateObject().ToDictionary(x => x.Name, x => x.Value.EnumerateArray().Select(y => y.GetString()).ToList());

// Aufzählungen, die die Bibliothek nicht selbst kennt, als Datensätze mit Textfeldern
var aufz = new List<(string, RecordType)>();
foreach (var a in doc.GetProperty("aufzaehlungen").EnumerateObject())
{
    var glieder = a.Value.EnumerateArray().Select(x => x.GetString()).ToList();
    if (glieder.Count > 0 && engine.Check(a.Name + "." + glieder[0], opts).IsSuccess) continue;
    var r = RecordType.Empty(); foreach (var g in glieder) r = r.Add(g, S);
    aufz.Add((a.Name, r));
}
var farbe = RecordType.Empty(); foreach (var f in doc.GetProperty("farben").EnumerateArray()) farbe = farbe.Add(f.GetString(), FormulaType.Color);

var varTyp = new Dictionary<string, FormulaType>();      // Variablen, Sammlungen, Kontextvariablen
var itemsTyp = new Dictionary<string, TableType>();       // Steuerelement → Typ von Items

RecordType Zeile(string st) => itemsTyp.TryGetValue(st, out var t) ? t.ToRecord() : null;

FormulaType SteuerTyp(string name, JsonElement s)
{
    var typ = s.GetProperty("typ").GetString();
    var r = Rec(("Height", N), ("Width", N), ("X", N), ("Y", N), ("Visible", B), ("DisplayMode", S), ("Fill", FormulaType.Color), ("Color", FormulaType.Color), ("Size", N));
    var zeile = Zeile(name);
    switch (typ)
    {
        case "Label": case "Button": r = r.Add("Text", S); break;
        case "TextInput": r = r.Add("Text", S).Add("Default", S); break;
        case "DatePicker": r = r.Add("SelectedDate", FormulaType.Date); break;
        case "Toggle": case "CheckBox": r = r.Add("Value", B); break;
        case "AddMedia": r = r.Add("Media", S).Add("FileName", S); break;
        case "Timer": r = r.Add("Value", N); break;
        case "DropDown":
            r = r.Add("SelectedText", wahl); if (zeile != null) r = r.Add("Selected", zeile); break;
        case "ComboBox":
            r = r.Add("SearchText", S); if (zeile != null) r = r.Add("Selected", zeile).Add("SelectedItems", zeile.ToTable()); break;
        case "Gallery":
            {
                var alle = zeile;
                if (alle != null)
                    foreach (var k in steuer.Where(k => k.Value.GetProperty("galerie").ValueKind == JsonValueKind.String && k.Value.GetProperty("galerie").GetString() == name))
                        if (!alle.FieldNames.Contains(k.Key)) alle = alle.Add(k.Key, SteuerTyp(k.Key, k.Value));
                r = r.Add("TemplateHeight", N).Add("TemplateWidth", N).Add("WrapCount", N).Add("AllItemsCount", N);
                if (zeile != null) r = r.Add("Selected", zeile).Add("AllItems", alle.ToTable());
                break;
            }
    }
    return r;
}

var eltern = Rec(("Width", N), ("Height", N), ("X", N), ("Y", N), ("TemplateWidth", N), ("TemplateHeight", N), ("Visible", B));
List<string> fehlerListe = null;
int vorher = -1;
for (int runde = 1; runde <= 20; runde++)
{
    var st = new SymbolTable();
    st.EnableMutationFunctions();
    foreach (var (n, t) in listen) st.AddVariable(n, t, mutable: true);
    foreach (var b in bildschirme) st.AddVariable(b, S);
    st.AddVariable("App", Rec(("ActiveScreen", S), ("Width", N), ("Height", N)));
    foreach (var (n, r) in aufz) st.AddVariable(n, r);
    st.AddVariable("Farbe", farbe);
    st.AddVariable("gBenutzer", Rec(("Email", S), ("FullName", S), ("Image", S)));
    st.AddVariable("gUntyped", FormulaType.UntypedObject);
    st.AddVariable("gFehlerListe", Rec(("Message", S), ("Kind", N)).ToTable());
    st.AddVariable("gO365Liste", Rec(("DisplayName", S), ("Mail", S), ("Id", S), ("UserPrincipalName", S), ("JobTitle", S), ("Department", S)).ToTable());
    st.AddVariable("FirstError", Rec(("Message", S), ("Kind", N)));
    foreach (var (n, aus) in fluesse) { var r = RecordType.Empty(); foreach (var a in aus) r = r.Add(a, S); st.AddVariable("gFluss_" + n, r); }
    foreach (var (n, s) in steuer) st.AddVariable(n, SteuerTyp(n, s));
    foreach (var (n, t) in varTyp) if (!(t is DeferredType)) st.AddVariable(n, t, mutable: true);

    var neu = new Dictionary<string, FormulaType>(varTyp);
    var neuItems = new Dictionary<string, TableType>(itemsTyp);
    var unbekannt = new HashSet<string>();
    fehlerListe = new List<string>();
    foreach (var f in formeln)
    {
        var ort = f.GetProperty("ort").GetString();
        var text = f.GetProperty("formel").GetString();
        var stName = f.GetProperty("steuer").GetString();
        var param = RecordType.Empty().Add("ParentX", eltern);
        if (stName != null && steuer.TryGetValue(stName, out var sj)) param = param.Add("SelfX", SteuerTyp(stName, sj));
        var gal = f.GetProperty("galerie");
        var eig = f.GetProperty("eigenschaft").GetString();
        if (f.GetProperty("typ").GetString() == "Gallery" && eig != "Items" && Zeile(stName) is RecordType zg) param = param.Add("ThisItem", zg);   // OnSelect, TemplateFill … je Zeile
        else if (gal.ValueKind == JsonValueKind.String && Zeile(gal.GetString()) is RecordType z) param = param.Add("ThisItem", z);
        var symbole = ReadOnlySymbolTable.Compose(st, ReadOnlySymbolTable.NewFromRecord(param));
        CheckResult chk;
        try { chk = engine.Check(text, opts, symbole); }
        catch (Exception e) { fehlerListe.Add($"ABBRUCH {ort}: {e.Message}"); continue; }

        // Typen ablesen
        var v = new Sammler();
        chk.Parse.Root.Accept(v);
        FormulaType T(TexlNode n) { try { return chk.GetNodeType(n); } catch { return null; } }
        foreach (var (name, knoten) in v.Zuweisungen)
        {
            var t = T(knoten);
            if (t == null || t is DeferredType || t is BlankType || t == FormulaType.Void || IstFehler(t)) { if (!neu.ContainsKey(name)) neu[name] = FormulaType.Deferred; continue; }
            if (!neu.TryGetValue(name, out var alt) || IstFehler(alt)) neu[name] = t;
        }
        foreach (var (name, knoten, einzeln) in v.Sammlungen)
        {
            var t = T(knoten);
            if (t is RecordType rt) t = rt.ToTable();
            if (t == null || t is not TableType || IstFehler(t)) { if (!neu.ContainsKey(name)) neu[name] = FormulaType.Deferred; continue; }
            if (!neu.TryGetValue(name, out var alt) || IstFehler(alt)) neu[name] = t;
        }
        foreach (var name in v.Unbekannte) if (!neu.ContainsKey(name)) { neu[name] = FormulaType.Deferred; unbekannt.Add(name); }
        var echte = chk.Errors.Where(e => !e.IsWarning && Relevant(e.Message)).ToList();
        if (f.GetProperty("eigenschaft").GetString() == "Items" && stName != null && echte.Count == 0 && chk.ReturnType is TableType it)
            neuItems[stName] = it;
        else if (f.GetProperty("eigenschaft").GetString() == "Items" && Environment.GetEnvironmentVariable("FXTYP_ITEMS") != null)
            Console.Error.WriteLine($"ITEMS {ort}: ok={chk.IsSuccess} typ={(chk.ReturnType == null ? "-" : Zeig(chk.ReturnType))} {string.Join(" | ", chk.Errors.Select(e => e.Message))}");

        // Fehler (nur echte, keine Warnungen; Folgefehler zurückgestellter Typen fallen weg)
        foreach (var e in echte)
            fehlerListe.Add($"TYP {ort}: {e.Message}  ┆ {Ausschnitt(text, e.Span?.Min ?? 0)}");
        if (echte.Count == 0 && chk.ReturnType != null && f.TryGetProperty("erwartet", out var erw) && erw.ValueKind == JsonValueKind.String && !Passt(erw.GetString(), chk.ReturnType))
            fehlerListe.Add($"ERGEBNIS {ort}: erwartet {erw.GetString()}, ist {Name(chk.ReturnType)}");
    }
    bool gleich = neu.Count == varTyp.Count && neu.All(kv => varTyp.TryGetValue(kv.Key, out var a) && a.Equals(kv.Value))
               && neuItems.Count == itemsTyp.Count && neuItems.All(kv => itemsTyp.TryGetValue(kv.Key, out var a) && a.Equals(kv.Value));
    varTyp = neu; itemsTyp = neuItems;
    Console.Error.WriteLine($"Runde {runde}: {fehlerListe.Count} Fehler, {varTyp.Count(x => x.Value is DeferredType)} Typen offen");
    if (gleich && fehlerListe.Count == vorher) break;
    vorher = fehlerListe.Count;
}
foreach (var f in fehlerListe.Distinct()) Console.WriteLine(f);
if (Environment.GetEnvironmentVariable("FXTYP_TYPEN") is string zeige)
    foreach (var (n, t) in varTyp.Where(x => zeige == "*" || zeige.Split(',').Contains(x.Key))) Console.WriteLine($"VAR {n}: {Zeig(t)}");
var offen = varTyp.Where(x => x.Value is DeferredType).Select(x => x.Key).OrderBy(x => x).ToList();
if (offen.Count > 0) Console.WriteLine($"OFFEN (Typ nicht ermittelt, dort ungeprüft): {string.Join(", ", offen)}");
Console.WriteLine($"{formeln.Count} Formeln typgeprüft, {fehlerListe.Distinct().Count()} Fehler");
return fehlerListe.Count == 0 ? 0 : 1;

static bool Relevant(string m) => !m.Contains("Deprecated use of '.'")
    && !m.Contains("'DateTime' type and you're using a 'Date' type") && !m.Contains("'Date' type and you're using a 'DateTime' type");
static string Zeig(FormulaType t) => t switch
{
    TableType tt => "[" + Zeig(tt.ToRecord()) + "]",
    RecordType r => "{" + string.Join(", ", r.FieldNames.Select(n => n + ": " + Zeig(r.GetFieldType(n)))) + "}",
    _ => t.GetType().Name.Replace("Type", "")
};
static bool IstFehler(FormulaType t) => t switch
{
    TableType tt => IstFehler(tt.ToRecord()),
    RecordType r => !r.FieldNames.Any() || r.FieldNames.Any(n => IstFehler(r.GetFieldType(n))),
    _ => t is DeferredType || t.GetType().Name.Contains("BindingError") || t.GetType().Name.Contains("Unknown")
};
static string Name(FormulaType t) => t?.GetType().Name.Replace("Type", "") ?? "?";
static bool Passt(string e, FormulaType t)
{
    if (t is BlankType || t is DeferredType || t is UntypedObjectType) return true;
    return e switch
    {
        "b" => t is BooleanType,
        "n" => t is NumberType || t is DecimalType,
        "t" => t is StringType || t is NumberType || t is DecimalType || t is DateType || t is DateTimeType || t is BooleanType || t is HyperlinkType || t is GuidType,
        "c" => t is ColorType,
        "tab" => t is TableType,
        "d" => t is DateType || t is DateTimeType,
        _ => true
    };
}
static string Ausschnitt(string t, int p) { var a = Math.Max(0, p - 50); return t.Substring(a, Math.Min(100, t.Length - a)).Replace("\n", " "); }

class Sammler : IdentityTexlVisitor
{
    public List<(string, TexlNode)> Zuweisungen = new();
    public List<(string, TexlNode, bool)> Sammlungen = new();
    public HashSet<string> Unbekannte = new();
    public override bool PreVisit(CallNode node)
    {
        var name = node.Head.Name.Value;
        var a = node.Args.ChildNodes;
        if (name == "Set" && a.Count == 2 && a[0] is FirstNameNode v) { Zuweisungen.Add((v.Ident.Name.Value, a[1])); Unbekannte.Add(v.Ident.Name.Value); }
        if ((name == "ClearCollect" || name == "Collect") && a.Count >= 2 && a[0] is FirstNameNode c)
        { Sammlungen.Add((c.Ident.Name.Value, a[1], name == "Collect")); Unbekannte.Add(c.Ident.Name.Value); }
        if (name == "Clear" && a.Count == 1 && a[0] is FirstNameNode c2) Unbekannte.Add(c2.Ident.Name.Value);
        return true;
    }
    public override bool PreVisit(RecordNode node)
    {
        for (int i = 0; i < node.Ids.Count; i++)
            if (node.Ids[i].Name.Value == "__ctx" && node.ChildNodes[i] is RecordNode r)
                for (int j = 0; j < r.Ids.Count; j++) { Zuweisungen.Add((r.Ids[j].Name.Value, r.ChildNodes[j])); Unbekannte.Add(r.Ids[j].Name.Value); }
        return true;
    }
}
