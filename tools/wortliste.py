#!/usr/bin/env python3
"""Erzeugt extremismus.json (für die Erweiterung) und Wortliste-Extremismus.md (zum Lesen) aus der Liste unten.
Eintrag: Begriff | Optionen. Optionen: exakt (kein Wortende), nahe=a,b,c (nur wenn eines davon im Umkreis von 80 Zeichen steht).
Die Liste ist bewusst großzügig: sie findet Verdacht, die KI und der Admin entscheiden."""
import json, re, os
LISTE = {
 "NS-Ideologie und Symbole": [
  "sieg heil","heil hitler","hitlergruß","deutscher gruß","kühnengruß","blut und boden","volksgemeinschaft","rassenhygiene","rassenschande",
  "endlösung","lebensunwert","untermensch","herrenrasse","reichskriegsflagge","hakenkreuz","schwarze sonne","wolfsangel","sonnenrad","odal-rune",
  "waffen-ss","ss-runen","sig-rune","mein kampf","nationalsozialismus | nahe=ruhm,ehre,stolz,größe,verherrlich","wehrmacht | nahe=ruhm,ehre,stolz,helden",
  "nationaler widerstand","weißer widerstand","white power","white pride","white supremacy","ku-klux-klan","kkk | exakt","identitäre bewegung","neonazi",
 ],
 "Zahlen- und Buchstabencodes": [
  "88 | exakt,nahe=heil,hh,hitler,sieg,14,18","18 | exakt,nahe=adolf,hitler,ah,kameradschaft","1488 | exakt","14 words","14 worte","hh | exakt,nahe=88,heil,hitler",
 ],
 "Holocaust-Leugnung und -Verharmlosung": [
  "auschwitzlüge","holocaustlüge","holocaust-lüge","holocaust-leugn","holocaust | nahe=lüge,erfunden,mythos,gab es nicht,übertrieben,geleugnet,hoax",
  "gaskammer | nahe=lüge,erfunden,mythos,gab es nicht,übertrieben","sechs millionen | nahe=lüge,erfunden,mythos,gab es nicht,übertrieben",
 ],
 "Judenhass": [
  "weltjudentum","jüdische weltverschwörung","jüdische weltherrschaft","finanzjudentum","judenschwein","drecksjude","juden raus","judenfrei","judenrein",
  "zionistenmedien","zionisten-medien","rothschild | nahe=verschwör,kontroll,banken,weltherrschaft","protokolle der weisen von zion","kindermörder israel","juden sind schuld",
 ],
 "Hass auf Herkunft und Religion": [
  "großer austausch","great replacement","bevölkerungsaustausch","umvolkung","überfremdung","remigration","ausländer raus","muslime raus","islamisierung",
  "kopftuchmädchen","kanake","kameltreiber","asylanten","scheinasylant","volksverräter","neger","zigeuner","schmarotzer | nahe=ausländer,asyl,migranten,flüchtling",
  "ungeziefer | nahe=menschen,ausländer,juden,flüchtling,migranten,muslim","gutmensch",
 ],
 "Frauenverachtung und Hass auf Gruppen": [
  "frauen gehören an den herd","frauen an den herd","frauen sind dumm","feminazi","femoid","incel","schlampe","weiber","redpill","red pill",
  "schwuchtel","genderwahn","gender-wahn","kinderschänder | nahe=schwule,lesben,trans,homo","trans | exakt,nahe=krank,wahn,störung,ekelhaft,abartig",
 ],
 "Gewalt und Menschenverachtung": [
  "tötet alle | exakt","tötet die | exakt","tod den | exakt","tod dem | exakt","aufhängen | nahe=juden,ausländer,politiker,polizisten,schwule,muslime,verräter","an die wand stellen",
  "vergasen","abschlachten","ausrotten | nahe=juden,muslime,ausländer,migranten,frauen,schwule,flüchtling,rasse,volk",
  "erschießt | nahe=juden,muslime,ausländer,migranten,polizisten,politiker,schwule,flüchtling","hinrichten | nahe=juden,muslime,ausländer,politiker,verräter",
  "polizisten töten","bullen töten","acab | exakt","all cops are bastards","kill all",
 ],
 "Verschwörung und Reichsbürger": [
  "reichsbürger","selbstverwalter","brd gmbh","bundesrepublik gmbh","qanon","great reset","neue weltordnung","new world order","plandemie","impfdiktatur",
  "corona-diktatur","lügenpresse","systemmedien","systempresse","chemtrails","reptiloiden","bilderberg","merkel muss weg",
 ],
 "Islamismus und Terror": [
  "kuffar","ungläubige töten","dschihad | nahe=töten,kämpf,märtyrer,krieg","scharia | nahe=einführen,kalifat,herrschaft","kalifat","märtyrer | nahe=tod,sterben,paradies,anschlag",
  "islamischer staat","isis | exakt","al-qaida","al qaida","hamas","hisbollah",
 ],
}
def parse(e):
    t,_,o = e.partition(" | ")
    d={"begriff":t.strip()}
    for opt in filter(None,[x.strip() for x in o.split(",nahe=")] if False else []): pass
    exakt = False; nahe=[]
    if o:
        m=re.match(r"(exakt)?,?(?:nahe=(.*))?$",o.strip())
        if m:
            exakt=bool(m.group(1)); nahe=[x.strip() for x in (m.group(2) or "").split(",") if x.strip()]
    if exakt: d["exakt"]=True
    if nahe: d["nahe"]=nahe
    return d
daten={"_info":"Verdacht-Wortliste für den Extremismus-Scan. Erzeugt mit tools/wortliste.py; lesbar in Wortliste-Extremismus.md. Treffer sind nur Verdacht, die KI und der Admin entscheiden.","gruppen":[{"name":n,"eintraege":[parse(e) for e in es]} for n,es in LISTE.items()]}
base=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
json.dump(daten,open(os.path.join(base,"extremismus.json"),"w",encoding="utf-8"),ensure_ascii=False,indent=1)
md=["# Wortliste Extremismus-Scan (Verdacht)\n","Diese Liste nutzt die Erweiterung ZUMApps-Prüfer, um Texte von Apps auf **möglichen** Extremismus zu durchsuchen. Ein Treffer heißt nur: *bitte ansehen*. Die Erweiterung stuft nie selbst ein; die KI prüft den Zusammenhang und entscheidet mit dem Admin (Ex, E1, E2 oder Fehlalarm). Aufklärung, Geschichts- und Politikunterricht lösen häufig Fehlalarme aus.\n","Schreibweise: Begriffe werden ohne Rücksicht auf Groß-/Kleinschreibung am Wortanfang gefunden (also auch Beugungen und Zusammensetzungen am Ende). *exakt* = nur das ganze Wort. *nur wenn in der Nähe: …* = nur wenn eines dieser Wörter höchstens 80 Zeichen entfernt steht.\n"]
for g in daten["gruppen"]:
    md.append(f"\n## {g['name']}\n")
    for e in g["eintraege"]:
        z=f"- {e['begriff']}"
        extra=[]
        if e.get("exakt"): extra.append("exakt")
        if e.get("nahe"): extra.append("nur wenn in der Nähe: "+", ".join(e["nahe"]))
        md.append(z+(f" ({'; '.join(extra)})" if extra else ""))
md.append("\nÄnderungen: Liste in tools/wortliste.py anpassen, dann `python3 tools/wortliste.py` und eine neue Version der Erweiterung bauen.\n")
open(os.path.join(base,"Wortliste-Extremismus.md"),"w",encoding="utf-8").write("\n".join(md))
print(sum(len(g["eintraege"]) for g in daten["gruppen"]),"Einträge")
