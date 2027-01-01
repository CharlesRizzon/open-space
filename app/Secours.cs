using System.Diagnostics;
using Microsoft.Web.WebView2.Core;

namespace OpenSpace;

// Personne ne doit rester coincé : l'app prend le pouls de sa page, et la relance si elle se fige ou tombe en panne.
// Première fois : la page repart comme elle était. Si ça recommence, ou si les deux ouvertures d'avant ont mal fini, elle repart avec un thème sobre, et l'app cherche une mise à jour.
// Une mise à jour prête est revérifiée avant installation. Juste après une mise à jour, c'est l'ancienne version qui revient (MiseAJour.Poser).
sealed partial class Fenetre
{
    static readonly string FichierOuverture = Path.Combine(Donnees, "ouverture.txt"); // combien d'ouvertures de suite ont mal fini
    const int Sain = 10_000, Lent = 30_000, Oubli = 600_000, Patient = 120_000; // en ms : une page qui répond depuis Sain va bien ; pas chargée après Lent, elle est bloquée ; après Oubli sans panne, on repart de zéro ; un moteur muet qui a des agents au travail a Patient pour revenir, car le relancer les couperait
    readonly System.Windows.Forms.Timer pouls = new() { Interval = 500 };
    long pageDepuis, charge, demande, tic, dernierePanne, dernierMoteur, muet; int numero, pannes, mauvaises; bool saine, secours; string debloque = "";

    void Surveiller(CoreWebView2 c)
    {
        try { mauvaises = int.TryParse(File.ReadAllText(FichierOuverture), out int n) ? n : 0; } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { /* la dernière ouverture s'est bien passée */ }
        NoterOuverture(mauvaises + 1);
        c.ProcessFailed += (_, e) =>
        {
            Pannes.Noter("Affichage : " + Pannes.Raison(e));
            if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited) SurFenetre(Rouvrir);
            else if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) SurFenetre(() => { if (!secours) Debloquer(); });
        };
        c.NavigationStarting += (_, e) => { if (!e.Cancel) charge = Environment.TickCount64; };
        c.NavigationCompleted += (_, e) => { if (!e.IsSuccess) return; charge = demande = 0; pageDepuis = Environment.TickCount64; numero++; if (debloque != "") { c.PostWebMessageAsString("debloque " + debloque); debloque = ""; } };
        var releve = new System.Windows.Forms.Timer { Interval = 60_000 }; releve.Tick += (_, _) => { if (fermeture) releve.Dispose(); else Pannes.Relever(c, moteur); }; releve.Start();
        pouls.Tick += async (_, _) => await Pouls(c); pouls.Start();
    }

    async Task Pouls(CoreWebView2 c)
    {
        long t = Environment.TickCount64; bool dormait = t - tic > 5000; tic = t; // le PC se réveille, ou l'app elle-même était occupée : on laisse sa chance à la page
        if (secours || fermeture) return; if (dormait) { if (demande != 0) demande = t; if (charge != 0) charge = t; }
        if (charge != 0 && t - charge > Lent) { Pannes.Noter("Page pas chargée"); Debloquer(); return; } if (pageDepuis == 0) return;
        if (demande != 0) { if (t - demande > (temoin == null && t - pageDepuis < 60_000 ? 8_000 : 20_000)) { Pannes.Noter("Page figée"); Debloquer(); } return; }
        demande = t; int moi = ++numero; string r; try { r = await c.ExecuteScriptAsync("typeof etatPage === 'function' ? etatPage() : 0"); } catch (Exception e) when (e is InvalidOperationException or System.Runtime.InteropServices.COMException) { return; } // la page s'arrête : ProcessFailed le dira
        if (moi != numero || fermeture) return; demande = 0; if (r != "2") muet = 0; else if (muet == 0) muet = t;
        if (r == "1") { Pannes.Noter("La page ne se dessine plus"); Debloquer(); } else if (r == "2") { if (vivants == 0 || t - muet > Patient) RelancerMoteur(); } else if (!saine && t - pageDepuis > Sain) { saine = true; NoterOuverture(0); Vivante(); }
    }

    async void Debloquer()
    {
        if (secours || fermeture) return; if (temoin != null) { Renoncer(""); return; }
        secours = true; numero++; demande = pageDepuis = charge = 0; long t = Environment.TickCount64; if (t - dernierePanne > Oubli) pannes = 0; dernierePanne = t; pannes++;
        if (vivants == 0 && MiseAJour.Prete() != null) Dire("majSecours", null);
        if (pannes > 4) { Renoncer("Open Space n'arrive pas à s'afficher. Rouvre-le dans quelques minutes : il cherche une mise à jour à chaque ouverture."); return; }
        if (pannes > 1) await Sobre();
        try { foreach (var i in vue.CoreWebView2.Environment.GetProcessInfos()) if (i.Kind == CoreWebView2ProcessKind.Renderer) try { using var p = Process.GetProcessById(i.ProcessId); p.Kill(); } catch (Exception e) when (e is ArgumentException or InvalidOperationException or System.ComponentModel.Win32Exception) { /* déjà arrêté */ } } catch (InvalidOperationException) { Rouvrir(); return; } // figée, elle n'écouterait aucun ordre
        await Task.Delay(1000); if (fermeture) return; vue.CoreWebView2.Navigate(origine); secours = false; // l'arrêt de la page a eu le temps d'arriver, et n'est pas compté deux fois
    }

    // Un thème sans pièce ni carte, ou l'inverse si c'est lui qui bloque. Le choix d'avant reste dans les réglages.
    async Task Sobre()
    {
        var choix = theme is "light" or "dark" or "brume" or "brume-sombre" or "iris" or "nacre" ? "geek" : "light"; Dire("theme", choix); Dire("majVerifier", null);
        for (int i = 0; i < 40 && theme != choix; i++) await Task.Delay(50); debloque = choix;
    }
    void Dire(string geste, string? valeur) { try { moteur?.StandardInput.WriteLine(System.Text.Json.JsonSerializer.Serialize(new { geste, valeur })); moteur?.StandardInput.Flush(); } catch (Exception e) when (e is IOException or InvalidOperationException) { /* il s'arrête : l'app le relance */ } }

    void RelancerMoteur() // il répondait, et ne répond plus : arrêté, il repart (LancerMoteur)
    {
        long t = Environment.TickCount64; if (dernierMoteur != 0 && t - dernierMoteur < Oubli) return; dernierMoteur = t; Pannes.Noter("Moteur sans réponse, relancé"); pageDepuis = charge = muet = 0;
        try { moteur?.Kill(); } catch (Exception e) when (e is InvalidOperationException or System.ComponentModel.Win32Exception) { /* déjà arrêté */ }
    }

    void Rouvrir() // l'affichage de Windows s'est arrêté en entier : seule une nouvelle fenêtre le ramène
    {
        if (fermeture || !FermerQuandMeme("Rouvrir")) return; entendu = true;
        try { MiseAJour.Demarrer(Path.Combine(AppContext.BaseDirectory, "Open Space.exe"), "--rouvrir", Environment.ProcessId.ToString()); } catch (Exception e) when (e is IOException or System.ComponentModel.Win32Exception) { /* elle se rouvrira à la main */ } Close();
    }

    static void NoterOuverture(int n)
    {
        try { if (n > 0) { Directory.CreateDirectory(Donnees); File.WriteAllText(FichierOuverture, n.ToString()); } else File.Delete(FichierOuverture); } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { /* sans gravité */ }
    }
    // Fermée avant d'avoir fait ses preuves : une page qui répondait encore n'est pas une mauvaise ouverture.
    void FinirOuverture() { pouls.Stop(); if (saine) return; if (pageDepuis == 0 && !secours && charge == 0) NoterOuverture(mauvaises); else if (!secours && pageDepuis != 0 && (demande == 0 || Environment.TickCount64 - demande < 700)) NoterOuverture(0); }
}
