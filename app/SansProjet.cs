using System.Diagnostics;
using System.Text.RegularExpressions;
using System.Runtime.InteropServices;
using System.Windows.Automation;

namespace OpenSpace;

sealed partial class Fenetre
{
    // Sans chemin, les deux liens ordinaires peuvent reprendre le projet précédent.
    const string Claude = "Claude_pzs8sxrjxfjjc!Claude";
    const string Codex = "OpenAI.Codex_2p2nqsd0c76g0!App";
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr fenetre, out int pid);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
    static extern int GetApplicationUserModelId(IntPtr processus, ref uint taille, System.Text.StringBuilder id);

    static bool Devant(IntPtr fenetre, string application)
    {
        if (fenetre == IntPtr.Zero || GetWindowThreadProcessId(fenetre, out var pid) == 0) return false;
        try
        {
            using var p = Process.GetProcessById(pid);
            var id = new System.Text.StringBuilder(130); uint taille = (uint)id.Capacity;
            return p.MainWindowHandle == fenetre && GetApplicationUserModelId(p.Handle, ref taille, id) == 0 && id.ToString() == application;
        }
        catch (Exception e) when (e is ArgumentException or InvalidOperationException or System.ComponentModel.Win32Exception) { return false; }
    }

    bool ouvertureSansProjet;
    async Task SansProjet(string lien)
    {
        if (ouvertureSansProjet) return;
        ouvertureSansProjet = true;
        bool codex = lien == "codex://threads/new";
        try
        {
            var cible = codex ? @"shell:AppsFolder\" + Codex : lien;
            using var lancement = Process.Start(new ProcessStartInfo(cible) { UseShellExecute = true });
            for (int i = 0; i < 80 && !fermeture; ++i)
            {
                await Task.Delay(100);
                var fenetre = GetForegroundWindow();
                if (!Devant(fenetre, codex ? Codex : Claude)) continue;
                await Task.Delay(350);
                if (fermeture || GetForegroundWindow() != fenetre) break;
                if (!codex)
                {
                    if (await Task.Run(() => PartirDeZero(fenetre))) return;
                    break;
                }
                if (ModifierKeys != Keys.None || !Devant(fenetre, Codex) || GetForegroundWindow() != fenetre) break;
                SendKeys.SendWait("^%o");
                return;
            }
        }
        catch (Exception e) when (e is InvalidOperationException or System.ComponentModel.Win32Exception or COMException or ElementNotAvailableException or TimeoutException or ArgumentException) { /* Le message indique comment terminer dans l’app. */ }
        finally { ouvertureSansProjet = false; }
        if (!fermeture) MessageBox.Show(this, codex
            ? "Dans Codex, fais Ctrl + Alt + O pour ouvrir une conversation sans dossier."
            : "Dans Claude, ouvre le menu du dossier et choisis « Partir de zéro » avant d’écrire.",
            "Sans projet", MessageBoxButtons.OK, MessageBoxIcon.Information);
    }

    // On ne touche qu'au menu du dossier de la nouvelle session au premier plan.
    static bool PartirDeZero(IntPtr fenetre)
    {
        var racine = AutomationElement.FromHandle(fenetre);
        var boutons = new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Button);
        var menus = new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Menu);
        var choix = new OrCondition(new PropertyCondition(AutomationElement.NameProperty, "Partir de zéro"), new PropertyCondition(AutomationElement.NameProperty, "Start from scratch"));
        var titre = new OrCondition(new PropertyCondition(AutomationElement.NameProperty, "Nouvelle session"), new PropertyCondition(AutomationElement.NameProperty, "New session"));
        bool ouvert = false, choisi = false;
        for (int i = 0; i < 24 && GetForegroundWindow() == fenetre; ++i)
        {
            if (i != 0) Thread.Sleep(150);
            if (racine.FindFirst(TreeScope.Descendants, titre) == null) continue;
            var bouton = racine.FindAll(TreeScope.Descendants, boutons).Cast<AutomationElement>().FirstOrDefault(b =>
                Regex.IsMatch(b.Current.Name, @"^(Dossier|Folder)\s*:"));
            if (bouton == null) continue;
            if (Regex.IsMatch(bouton.Current.Name, @":\s*(Partir de zéro|Start from scratch)$")) return true;
            if (GetForegroundWindow() != fenetre) return false;
            if (!ouvert)
            {
                if (bouton.TryGetCurrentPattern(ExpandCollapsePattern.Pattern, out var liste)) ((ExpandCollapsePattern)liste).Expand();
                else if (bouton.TryGetCurrentPattern(InvokePattern.Pattern, out var clic)) ((InvokePattern)clic).Invoke();
                else return false;
                ouvert = true;
            }
            else if (!choisi)
            {
                var menu = racine.FindFirst(TreeScope.Descendants, menus);
                var option = menu?.FindFirst(TreeScope.Descendants, choix);
                if (option == null) continue;
                if (GetForegroundWindow() != fenetre) return false;
                if (option.TryGetCurrentPattern(InvokePattern.Pattern, out var clic)) ((InvokePattern)clic).Invoke();
                else if (option.TryGetCurrentPattern(SelectionItemPattern.Pattern, out var radio)) ((SelectionItemPattern)radio).Select();
                else return false;
                choisi = true;
            }
        }
        return false;
    }
}
