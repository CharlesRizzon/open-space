using System.Diagnostics;
using System.Runtime.InteropServices;
using Microsoft.Web.WebView2.Core;

namespace OpenSpace;

// Ce qui s'est arrêté, quand et pourquoi, dans pannes.txt, à côté des réglages. Une panne de mémoire efface ses propres traces : on garde donc ce que l'app occupait dans la minute d'avant.
// Rien sur les conversations, et rien ne part du PC.
static class Pannes
{
    static readonly string Fichier = Path.Combine(Fenetre.Donnees, "pannes.txt");
    const int Lignes = 200;
    static string occupe = "";

    [StructLayout(LayoutKind.Sequential)] struct MEMORYSTATUSEX { public uint Longueur, Charge; public ulong Total, Libre, TotalPages, LibrePages, TotalVirtuel, LibreVirtuel, LibreEtendu; }
    [DllImport("kernel32.dll")] static extern bool GlobalMemoryStatusEx(ref MEMORYSTATUSEX m);
    static string Libre() { var m = new MEMORYSTATUSEX { Longueur = (uint)Marshal.SizeOf<MEMORYSTATUSEX>() }; return GlobalMemoryStatusEx(ref m) ? $"libre sur le PC : {m.Libre >> 20} Mo, {m.LibrePages >> 20} Mo avec le fichier d'échange" : ""; }

    /// Une fois par minute : ce qu'occupe chaque partie de l'app.
    internal static void Relever(CoreWebView2 c, Process? moteur)
    {
        var poids = new SortedDictionary<string, long>();
        void Peser(string nom, int id) { try { using var p = Process.GetProcessById(id); poids[nom] = poids.GetValueOrDefault(nom) + (p.PrivateMemorySize64 >> 20); } catch (Exception e) when (e is ArgumentException or InvalidOperationException or System.ComponentModel.Win32Exception) { /* fermé entre-temps */ } }
        Peser("app", Environment.ProcessId);
        try { if (moteur is { HasExited: false }) Peser("moteur", moteur.Id); } catch (InvalidOperationException) { /* pas encore parti */ }
        try { foreach (var i in c.Environment.GetProcessInfos()) Peser(i.Kind switch { CoreWebView2ProcessKind.Renderer => "page", CoreWebView2ProcessKind.Gpu => "graphique", _ => "navigateur" }, i.ProcessId); } catch (Exception e) when (e is InvalidOperationException or COMException) { /* l'affichage s'arrête */ }
        occupe = $"occupé à {DateTime.Now:HH:mm} : {string.Join(", ", poids.Select(x => $"{x.Key} {x.Value} Mo"))} ; {Libre()}";
    }

    internal static void Noter(string quoi)
    {
        try
        {
            Directory.CreateDirectory(Fenetre.Donnees); quoi = string.Join(' ', SansCitation(quoi).Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries)); if (quoi.Length > 400) quoi = quoi[..400] + "…";
            var avant = File.Exists(Fichier) ? File.ReadAllLines(Fichier) : [];
            File.WriteAllLines(Fichier, [.. avant.TakeLast(Lignes - 1), $"{DateTime.Now:yyyy-MM-dd HH:mm:ss} · {quoi} · {Libre()}{(occupe == "" ? "" : " · " + occupe)}"]);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { /* sans gravité */ }
    }

    /// Une erreur du moteur cite parfois le texte qu'il lisait, entre accents graves : on garde l'endroit, pas la citation.
    static string SansCitation(string erreur) { var i = erreur.IndexOf('`'); return i < 0 ? erreur : erreur[..i] + "…"; }

    internal static string Raison(CoreWebView2ProcessFailedEventArgs e) => $"{e.ProcessFailedKind}, raison {e.Reason}, code {e.ExitCode}{(e.ProcessDescription is { Length: > 0 } d ? $" ({d})" : "")}";
}
