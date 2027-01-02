using System.Diagnostics;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace OpenSpace;

static class Programme
{
    internal static bool DemoIris { get; private set; }
    internal static bool DemoVersions { get; private set; }

    [STAThread]
    static void Main(string[] args)
    {
        if (args is ["--poser", var cible, var pid] && int.TryParse(pid, out int n)) { ApplicationConfiguration.Initialize(); MiseAJour.Poser(cible, n); return; }
        if (args is ["--rouvrir", var avant] && int.TryParse(avant, out int a)) try { using var p = Process.GetProcessById(a); p.WaitForExit(30_000); } catch (ArgumentException) { /* déjà fermée */ }
        DemoIris = args.Contains("--demo-iris") || args.Contains("--demo-jeu"); // un ancien raccourci de démo doit rester isolé
        DemoVersions = !DemoIris && args.Contains("--demo-versions");
        if (DemoIris || DemoVersions)
        {
            // Les essais ont une sauvegarde indépendante et aucun journal d'agent réel.
            var profil = Directory.CreateTempSubdirectory(DemoVersions ? "OpenSpace-Versions-" : "OpenSpace-Iris-").FullName;
            Environment.SetEnvironmentVariable("BUREAU_DONNEES", profil);
            Environment.SetEnvironmentVariable("CODEX_HOME", Path.Combine(profil, "codex"));
            Environment.SetEnvironmentVariable("CLAUDE_CONFIG_DIR", Path.Combine(profil, "claude"));
            Environment.SetEnvironmentVariable("BUREAU_ANTIGRAVITY", Path.Combine(profil, "antigravity"));
            Environment.SetEnvironmentVariable("GEMINI_CLI_HOME", Path.Combine(profil, "gemini"));
        }
        // Une seule fenêtre : un deuxième lancement ramène la première devant.
        using var reveil = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\LeBureau.Reveil" + (Environment.GetEnvironmentVariable("BUREAU_DONNEES") is { } essai ? "." + essai.Replace('\\', '_') : ""), out bool premier); // une copie d'essai peut tourner à côté de la vraie
        if (!premier) { reveil.Set(); return; }
        var temoin = args is ["--apres-maj", var nom] ? nom : null; // première ouverture d'une version qui vient de se poser
        if (temoin == null && !DemoIris && !DemoVersions && !args.Contains("--sans-maj") && MiseAJour.AuDemarrage()) return;
        AppDomain.CurrentDomain.UnhandledException += (_, e) => Pannes.Noter("App arrêtée : " + (e.ExceptionObject as Exception)?.GetType().Name);
        Identite.Declarer();
        ApplicationConfiguration.Initialize(); if (temoin != null) Application.SetUnhandledExceptionMode(UnhandledExceptionMode.ThrowException); // une panne arrête l'app au lieu d'ouvrir une fenêtre d'erreur : l'ancienne version revient
        using var f = new Fenetre(temoin);
        var attente = ThreadPool.RegisterWaitForSingleObject(reveil, (_, _) => { if (f.IsHandleCreated) f.BeginInvoke(f.Montrer); }, null, -1, false);
        Application.Run(f);
        attente.Unregister(null);
    }
}

// Une copie d'essai avec BUREAU_DISCRET=1 s'ouvre hors de l'écran, sans prendre la main ni notifier. Il faut aussi BUREAU_DONNEES : la vraie app reste toujours visible.
static class Discretion
{
    internal static readonly bool Active = Environment.GetEnvironmentVariable("BUREAU_DISCRET") == "1" && Environment.GetEnvironmentVariable("BUREAU_DONNEES") is not null;
    internal static void Ecarter(Form f) { var e = SystemInformation.VirtualScreen; f.StartPosition = FormStartPosition.Manual; f.Location = new Point(e.Right + 200, e.Top); f.ShowInTaskbar = false; } // pas réduite ni cachée : sa page s'arrêterait de dessiner
    internal static CreateParams Retenir(CreateParams p) { if (Active) p.ExStyle |= 0x08000000; return p; } // WS_EX_NOACTIVATE : quand une autre fenêtre se ferme, Windows ne met pas celle-ci devant
}

// Le nom et l'icône que Windows montre en tête de nos notifications. Sans cette fiche, il écrit l'identifiant de l'app, sans image.
static class Identite
{
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern int SetCurrentProcessExplicitAppUserModelID(string id);

    internal static void Declarer()
    {
        var id = Environment.GetEnvironmentVariable("BUREAU_DONNEES") is null ? "OpenSpace.App" : "OpenSpace.Essai"; // une copie d'essai ne touche pas à la fiche de la vraie
        try
        {
            using var ico = typeof(Identite).Assembly.GetManifestResourceStream("icone.ico")!; var dessin = new byte[ico.Length]; ico.ReadExactly(dessin); ico.Position = 0;
            // Windows garde l'ancienne image d'un fichier de même nom : celui-ci change avec le dessin.
            var image = Path.Combine(Fenetre.Donnees, $"icone-{Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(dessin))[..8]}.png");
            if (!File.Exists(image))
            {
                Directory.CreateDirectory(Fenetre.Donnees); foreach (var vieille in Directory.GetFiles(Fenetre.Donnees, "icone-*.png")) File.Delete(vieille);
                File.WriteAllBytes(image, dessin[BitConverter.ToInt32(dessin, 6 + 16 * (BitConverter.ToUInt16(dessin, 4) - 1) + 12)..]); // le dernier dessin du fichier, le plus grand, est déjà un PNG
            }
            using var fiche = Microsoft.Win32.Registry.CurrentUser.CreateSubKey(@"Software\Classes\AppUserModelId\" + id);
            fiche.SetValue("DisplayName", "Open Space"); fiche.SetValue("IconUri", image);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or System.Security.SecurityException) { /* la notification part quand même */ }
        SetCurrentProcessExplicitAppUserModelID(id);
    }
}

sealed partial class Fenetre : Form
{
    static readonly Color Fond = Color.FromArgb(7, 6, 15);
    internal static readonly string Donnees = Environment.GetEnvironmentVariable("BUREAU_DONNEES") ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "LeBureau"); // ancien nom de l'app, gardé pour ne pas perdre les réglages
    static readonly string FichierFenetre = Path.Combine(Donnees, "fenetre.txt");
    readonly WebView2 vue = new() { Dock = DockStyle.Fill, DefaultBackgroundColor = Fond };
    Process? moteur;
    bool fermeture; string theme = "geek";
    readonly NotifyIcon notif = new() { Text = "Open Space" };
    int relances, attendent; long dernierArret;
    string origine = "";
    readonly string cle = Convert.ToHexString(System.Security.Cryptography.RandomNumberGenerator.GetBytes(32)); // sans elle, le moteur ne répond pas : un autre programme du PC ne peut ni lire tes conversations, ni accepter à ta place

    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr h, int attribut, ref int valeur, int taille);
    [StructLayout(LayoutKind.Sequential)] struct FLASHWINFO { public uint cbSize; public IntPtr hwnd; public uint dwFlags, uCount, dwTimeout; }
    [DllImport("user32.dll")] static extern bool FlashWindowEx(ref FLASHWINFO f);

    // Juste après une mise à jour, tant que la page n'a pas répondu dix secondes de suite, la version est à l'essai : au premier échec elle se ferme avec un code d'erreur, et MiseAJour.Poser remet l'ancienne.
    string? temoin; readonly long ouverte = Environment.TickCount64; // une fenêtre restée vide dix secondes, que tu fermes toi-même, compte aussi comme un échec
    void Vivante() { if (temoin == null) return; try { using var e = EventWaitHandle.OpenExisting(temoin); e.Set(); } catch (Exception x) when (x is WaitHandleCannotBeOpenedException or UnauthorizedAccessException or IOException) { /* personne n'attend plus */ } temoin = null; }
    void Renoncer(string message)
    {
        if (fermeture) return; if (message != "") Pannes.Noter("L'app se ferme : " + message); if (temoin == null && !Discretion.Active) MessageBox.Show(this, message, "Open Space", MessageBoxButtons.OK, MessageBoxIcon.Error); else Environment.ExitCode = MiseAJour.Ratee; Close();
    }

    public Fenetre(string? temoin)
    {
        this.temoin = temoin;
        Text = Programme.DemoIris ? "Open Space · agents fictifs" : "Open Space"; BackColor = Fond; MinimumSize = new Size(760, 520);
        using (var ico = typeof(Fenetre).Assembly.GetManifestResourceStream("icone.ico")!) Icon = new Icon(ico, SystemInformation.IconSize); // toutes les tailles, pour une barre des tâches nette
        StartPosition = FormStartPosition.CenterScreen; ClientSize = LogicalToDeviceUnits(new Size(1500, 860));
        if (Discretion.Active) Discretion.Ecarter(this); else Restaurer();
        boutons = new Boutons(this); Controls.Add(vue); Controls.Add(boutons); boutons.BringToFront(); vue.ZoomFactorChanged += (_, _) => Ranger();
        notif.Icon = Icon; notif.Visible = !Discretion.Active; notif.MouseClick += (_, _) => Montrer(); notif.BalloonTipClicked += (_, _) => { if (Cible() is { } id) Traiter(id, "ouvrir"); else Montrer(); };
        Load += async (_, _) => await Demarrer(); if (temoin != null) Load += async (_, _) => { await Task.Delay(MiseAJour.Patience); if (this.temoin != null) Renoncer(""); };
        presence.Tick += (_, _) => Presence(); presence.Start();
        Resize += (_, _) => { if (vue.CoreWebView2 is { } c) c.MemoryUsageTargetLevel = WindowState == FormWindowState.Minimized ? CoreWebView2MemoryUsageTargetLevel.Low : CoreWebView2MemoryUsageTargetLevel.Normal; }; // réduite, elle rend sa mémoire
        FormClosing += (_, e) => { if (e.CloseReason != CloseReason.WindowsShutDown && !FermerQuandMeme("Fermer")) { e.Cancel = true; return; } if (this.temoin != null && Environment.TickCount64 - ouverte > 10_000) Environment.ExitCode = MiseAJour.Ratee;  FinirOuverture(); fermeture = true; notif.Visible = false; notif.Dispose(); Memoriser(); ArreterMoteur(); };
    }

    protected override bool ShowWithoutActivation => Discretion.Active;
    protected override CreateParams CreateParams => Discretion.Retenir(base.CreateParams);

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e); Habiller(theme);
        SetWindowPos(Handle, IntPtr.Zero, 0, 0, 0, 0, 0x37); // Windows relit le cadre : sa barre de titre disparaît
        raccourci = !Discretion.Active && RegisterHotKey(Handle, 1, 0x4000 | 2 | 1, (uint)Keys.N); // sans effet s'il est déjà pris par une autre app : le bouton de la page suffit
    }

    // Barre de titre, bord et fond de la fenêtre, selon le thème choisi dans la page
    void Habiller(string choix)
    {
        theme = choix;
        var (fond, trait, clair) = choix switch // fond : la couleur --barre du thème
        {
            "iris" => (Color.FromArgb(12, 13, 20), Color.FromArgb(89, 84, 125), false),
            "nacre" => (Color.FromArgb(247, 248, 254), Color.FromArgb(173, 174, 206), true),
            "lagon" => (Color.FromArgb(6, 20, 24), Color.FromArgb(32, 63, 69), false),
            "argile" => (Color.FromArgb(251, 245, 237), Color.FromArgb(230, 216, 204), true),
            "fjord" => (Color.FromArgb(7, 17, 38), Color.FromArgb(36, 59, 93), false),
            "sauge" => (Color.FromArgb(245, 248, 242), Color.FromArgb(213, 223, 211), true),
            "velours" => (Color.FromArgb(22, 15, 27), Color.FromArgb(72, 48, 68), false),
            "office" => (Color.FromArgb(7, 9, 14), Color.FromArgb(86, 97, 130), false),
            "taverne" => (Color.FromArgb(14, 4, 6), Color.FromArgb(138, 59, 42), false),
            "station" => (Color.FromArgb(3, 5, 18), Color.FromArgb(35, 82, 168), false),
            "jardin" => (Color.FromArgb(4, 13, 11), Color.FromArgb(110, 90, 80), false),
            "ile" => (Color.FromArgb(8, 7, 28), Color.FromArgb(124, 58, 146), false),
            "usine" => (Color.FromArgb(7, 7, 14), Color.FromArgb(83, 90, 120), false),
            "labo" => (Color.FromArgb(3, 13, 19), Color.FromArgb(42, 127, 146), false),
            "planque" => (Color.FromArgb(11, 5, 15), Color.FromArgb(109, 47, 102), false),
            _ => (Fond, Color.FromArgb(143, 91, 255), false),
        };
        BackColor = fond; vue.DefaultBackgroundColor = fond;
        int sombre = clair ? 0 : 1, barre = ColorTranslator.ToWin32(fond), bord = ColorTranslator.ToWin32(trait);
        DwmSetWindowAttribute(Handle, 20, ref sombre, 4); DwmSetWindowAttribute(Handle, 35, ref barre, 4); DwmSetWindowAttribute(Handle, 34, ref bord, 4);
    }

    // ---------- Barre du haut ----------
    // La page dessine la barre : nom, outils, zone à saisir pour déplacer la fenêtre. Ici restent une fine bande au-dessus, pour redimensionner, et les trois boutons,
    // qui marchent même si la page ne répond pas. Le cadre de Windows garde ses bords, son ombre, ses animations et l'ancrage.
    internal const int Bande = 4, Page = 36, Bouton = 46; // Page : --haut dans index.html
    readonly Boutons boutons;
    [StructLayout(LayoutKind.Sequential)] struct RECT { public int Left, Top, Right, Bottom; }
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr apres, int x, int y, int l, int t, uint options);
    [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr h);
    [DllImport("user32.dll")] static extern int GetSystemMetricsForDpi(int mesure, uint dpi);

    void Ranger()
    {
        int bande = plein ? 0 : LogicalToDeviceUnits(Bande); if (Padding.Top != bande) Padding = new Padding(0, bande, 0, 0);
        double z = vue.ZoomFactor; boutons.Visible = !plein; // un zoom de la page agrandit aussi sa barre
        int l = (int)Math.Round(LogicalToDeviceUnits(Bouton * 3) * z), h = bande + (int)Math.Round(LogicalToDeviceUnits(Page) * z) - 1; // le trait sous la barre reste visible
        boutons.Bounds = new Rectangle(ClientSize.Width - l, 0, l, h); boutons.Invalidate();
    }
    protected override void OnLayout(LayoutEventArgs e) { base.OnLayout(e); if (boutons != null) Ranger(); }

    // La page occupe la place de la barre de titre. Agrandie, la fenêtre déborde de l'écran de l'épaisseur du cadre : on la retire.
    bool RetirerTitre(ref Message m)
    {
        if (m.Msg != 0x0083 || m.WParam == IntPtr.Zero || FormBorderStyle == FormBorderStyle.None) return false;
        int haut = Marshal.PtrToStructure<RECT>(m.LParam).Top; base.WndProc(ref m); var r = Marshal.PtrToStructure<RECT>(m.LParam); uint dpi = (uint)DeviceDpi;
        r.Top = haut + (IsZoomed(Handle) ? GetSystemMetricsForDpi(33, dpi) + GetSystemMetricsForDpi(92, dpi) : 0);
        Marshal.StructureToPtr(r, m.LParam, false); m.Result = IntPtr.Zero; return true;
    }

    // Sur la bande du haut : redimensionner, ou déplacer si la fenêtre est agrandie.
    void Viser(ref Message m)
    {
        if (m.Msg != 0x0084 || m.Result != 1 || plein) return; var p = PointToClient(Point(m.LParam)); if (p.Y >= Padding.Top) return;
        int coin = LogicalToDeviceUnits(12); m.Result = IsZoomed(Handle) ? 2 : p.X < coin ? 13 : p.X >= ClientSize.Width - coin ? 14 : 12;
    }
    internal static Point Point(IntPtr l) => new((short)(l.ToInt64() & 0xFFFF), (short)(l.ToInt64() >> 16 & 0xFFFF)); // négatif sur un écran à gauche

    async Task Demarrer()
    {
        try
        {
            var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Donnees, "WebView2"));
            await vue.EnsureCoreWebView2Async(env);
        }
        catch (Exception e)
        {
            Renoncer("Le composant WebView2 de Windows ne démarre pas.\n\n" + e.Message); return;
        }
        var c = vue.CoreWebView2;
        if (Discretion.Active) c.IsMuted = true;
        c.Settings.AreDefaultContextMenusEnabled = false; c.Settings.IsStatusBarEnabled = false; c.Settings.AreDevToolsEnabled = false; c.Settings.AreBrowserAcceleratorKeysEnabled = false; c.Settings.IsNonClientRegionSupportEnabled = true; // « app-region: drag » déplace la fenêtre
        c.NewWindowRequested += (_, e) => e.Handled = true;
        c.NavigationStarting += (_, e) => { if (origine == "" || !e.Uri.StartsWith(origine, StringComparison.Ordinal)) e.Cancel = true; };
        c.DocumentTitleChanged += (_, _) => Titre(c.DocumentTitle);
        c.NavigationCompleted += (_, e) => { if (e.IsSuccess && raccourci) c.PostWebMessageAsString("raccourci Ctrl + Alt + N"); };
        c.WebMessageReceived += (_, e) =>
        {
            if (origine == "" || !e.Source.StartsWith(origine, StringComparison.Ordinal)) return;
            var m = e.TryGetWebMessageAsString();
            if (m == "fini") Rendre();
            else if (Programme.DemoIris && m.StartsWith("themeDemo ", StringComparison.Ordinal)) Habiller(m[10..]); // en démo, seule la page connaît le thème
            else if (m == "dicterIdee" && !DicterIdee()) c.PostWebMessageAsString("dicteeManuelle");
        };
        c.ContainsFullScreenElementChanged += (_, _) => PleinEcran(c.ContainsFullScreenElement);
        Surveiller(c); LancerMoteur();
    }

    void LancerMoteur()
    {
        var dossier = Path.Combine(AppContext.BaseDirectory, "moteur");
        var p = new Process
        {
            EnableRaisingEvents = true,
            StartInfo = new ProcessStartInfo(Path.Combine(dossier, "moteur.exe"))
            {
                WorkingDirectory = dossier, UseShellExecute = false, CreateNoWindow = true,
                RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true,
                StandardOutputEncoding = System.Text.Encoding.UTF8,
            },
        };
        p.StartInfo.Environment["BUREAU_APP"] = "1"; p.StartInfo.Environment["BUREAU_CLE"] = "1"; // la clé elle-même passe par l'entrée, que personne d'autre ne lit
        if (Programme.DemoIris || Programme.DemoVersions)
        {
            // Claude et Codex ont aussi des journaux de bureau en dehors de leurs dossiers de configuration.
            foreach (var nom in new[] { "LOCALAPPDATA", "APPDATA", "USERPROFILE" }) p.StartInfo.Environment[nom] = Path.Combine(Donnees, nom);
            p.StartInfo.Environment.Remove("BUREAU_SUIVI");
        }
        var erreurs = "";
        p.ErrorDataReceived += (_, e) => { if (e.Data != null && erreurs.Length < 1500) erreurs += e.Data + "\n"; };
        p.OutputDataReceived += (_, e) =>
        {
            var d = e.Data ?? ""; if (d.StartsWith("NOTIF ")) { SurFenetre(() => Notifier(d[6..])); return; } if (d.StartsWith("THEME ")) { SurFenetre(() => Habiller(d[6..])); return; } if (d.StartsWith("SON ")) { SurFenetre(() => Ecouter(d[4..])); return; } if (d == "CHOISIRSON") { SurFenetre(ChoisirSon); return; } if (d == "CHOISIRPROJET") { SurFenetre(ChoisirProjet); return; } if (d.StartsWith("PROJET ")) { SurFenetre(() => vue.CoreWebView2?.PostWebMessageAsString("projet " + d[7..])); return; } if (d.StartsWith("OUVRIR ")) { SurFenetre(() => Ouvrir(d[7..])); return; }
            if (d.StartsWith("REDEMARRER ")) { SurFenetre(() => { if (!FermerQuandMeme("Mettre à jour")) return; entendu = MiseAJour.Lancer(d[11..]); if (entendu) Close(); }); return; }
            if (d.StartsWith("SECOURS ")) { SurFenetre(() => { if (!fermeture && vivants == 0 && MiseAJour.Lancer(d[8..])) Close(); }); return; }
            if (d.StartsWith("VIVANTS ")) { if (int.TryParse(d[8..], out var n)) SurFenetre(() => vivants = n); return; }
            var m = Regex.Match(d, @"^PORT (\d+)$");
            if (m.Success) SurFenetre(async () => { absent = false; origine = $"http://localhost:{m.Groups[1].Value}/"; DonnerCle(vue.CoreWebView2.CookieManager); if (mauvaises > 1 && !saine && temoin == null) { mauvaises = 0; await Sobre(); } vue.CoreWebView2.Navigate(origine + (Programme.DemoVersions ? "?demo=calme&theme=geek&replie&versions" : Programme.DemoIris ? "?demo=charge&choix&theme=iris" : "")); });
        };
        p.Exited += (_, _) => SurFenetre(async () =>
        {
            if (fermeture) return; vivants = 0; pageDepuis = 0; long t = Environment.TickCount64; if (t - dernierArret > Oubli) relances = 0; dernierArret = t;
            string code; try { code = "0x" + p.ExitCode.ToString("X"); } catch (InvalidOperationException) { code = "inconnu"; } Pannes.Noter($"Moteur arrêté, code {code} {erreurs}");
            if (++relances > 3) { Renoncer("Le moteur du bureau s'est arrêté.\n\n" + erreurs); return; }
            await Task.Delay(1000); if (!fermeture) LancerMoteur();
        });
        try { p.Start(); p.StandardInput.WriteLine(cle); p.StandardInput.Flush(); p.BeginOutputReadLine(); p.BeginErrorReadLine(); moteur = p; try { p.PriorityClass = ProcessPriorityClass.BelowNormal; } catch { /* sans gravité */ } }
        catch (Exception e) { Renoncer("Le moteur du bureau est introuvable.\n\n" + e.Message); }
    }

    // Les agents lancés d'ici s'arrêtent avec l'app : on le dit avant. Windows qui s'éteint n'attend pas de réponse.
    int vivants; bool entendu; // entendu : tu as déjà dit oui
    bool FermerQuandMeme(string action)
    {
        if (vivants == 0 || entendu) return true; Montrer(); bool seul = vivants == 1;
        var oui = new TaskDialogButton(action); var non = new TaskDialogButton("Annuler");
        var page = new TaskDialogPage { Caption = "Open Space", Icon = TaskDialogIcon.Warning, AllowCancel = true, Buttons = { oui, non }, DefaultButton = non,
            Heading = seul ? "Un agent travaille encore" : $"{vivants} agents travaillent encore",
            Text = seul ? "Fermer Open Space l'arrête. Ce qu'il a déjà fait reste, et sa conversation pourra reprendre." : "Fermer Open Space les arrête. Ce qu'ils ont déjà fait reste, et leurs conversations pourront reprendre." };
        return TaskDialog.ShowDialog(this, page) == oui;
    }

    // Un cookie de session, invisible pour la page elle-même : il part avec chacune de ses demandes, et disparaît avec l'app.
    void DonnerCle(CoreWebView2CookieManager m) { var c = m.CreateCookie("cle", cle, "localhost", "/"); c.IsHttpOnly = true; c.SameSite = CoreWebView2CookieSameSiteKind.Strict; m.AddOrUpdateCookie(c); }

    void ArreterMoteur()
    {
        try { moteur?.StandardInput.Close(); if (moteur is { HasExited: false } && !moteur.WaitForExit(1500)) moteur.Kill(); } catch { /* déjà arrêté */ }
    }

    void SurFenetre(Action a) { if (!fermeture && IsHandleCreated) try { BeginInvoke(a); } catch (InvalidOperationException) { } }

    // Windows ne dit pas laquelle de nos notifications a été cliquée. On n'ouvre donc une conversation que si le doute est exclu :
    // elle est la seule, ou elle vient de s'afficher sans en suivre une autre de près. Sinon, par exemple depuis le centre de notifications, c'est la liste.
    [DllImport("user32.dll")] static extern bool SystemParametersInfo(uint action, uint p, out int valeur, uint options);
    string cible = ""; long envoyee, precedenteEnvoi; int envois;
    void Noter(string id) { cible = id; precedenteEnvoi = envoyee; envoyee = Environment.TickCount64; envois++; }
    static long Affichage() => (SystemParametersInfo(0x2016, 0, out int s, 0) && s > 0 ? s : 5) * 1000L + 5000; // durée réglée dans Windows, plus une marge
    string? Cible() => Choisir(cible, envois, Environment.TickCount64 - envoyee, envoyee - precedenteEnvoi, Affichage());
    internal static string? Choisir(string id, int envois, long age, long ecart, long duree) => id != "" && (envois == 1 || age < duree && ecart > duree) ? id : null;

    // Notification Windows : un clic ouvre la conversation ; s'il y en a plusieurs d'un coup, il ouvre la liste.
    void Notifier(string json)
    {
        if (Discretion.Active) return;
        try
        {
            using var doc = System.Text.Json.JsonDocument.Parse(json); var l = doc.RootElement.GetProperty("taches").EnumerateArray().ToArray(); if (l.Length == 0) return;
            string S(int i, string n) => l[i].GetProperty(n).GetString() ?? ""; string Coupe(string t, int n) => t.Length > n ? t[..(n - 1)] + "…" : t;
            var son = doc.RootElement.GetProperty("son").GetString() ?? "windows"; var groupe = doc.RootElement.GetProperty("titre").GetString() is { Length: > 0 } g ? g : $"{l.Length} tâches à traiter"; var titre = l.Length == 1 ? Coupe(S(0, "titre"), 63) : groupe; var texte = l.Length == 1 ? Coupe(S(0, "texte"), 250) : Coupe(string.Join("\n", l.Select((_, i) => S(i, "titre"))), 250);
            Noter(l.Length == 1 ? S(0, "id") : "");
            // Notre son remplace celui de Windows. S'il est illisible, la notification garde le son de Windows.
            bool disponible = SHQueryUserNotificationState(out int e) != 0 || e == 5;
            if (son == "windows" || son != "aucun" && disponible && !Jouer(son) || !BulleMuette(titre, texte)) notif.ShowBalloonTip(10000, titre, texte, ToolTipIcon.None);
        }
        catch (Exception x) when (x is System.Text.Json.JsonException or KeyNotFoundException or InvalidOperationException) { /* la liste reste juste */ }
    }

    // ---------- Sons ----------
    [DllImport("winmm.dll", CharSet = CharSet.Unicode)] static extern int mciSendString(string commande, System.Text.StringBuilder? retour, int taille, IntPtr rappel);
    [DllImport("shell32.dll")] static extern int SHQueryUserNotificationState(out int etat); // 5 : rien n'empêche les notifications
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct NOTIFYICONDATA
    {
        public int cbSize; public IntPtr hWnd; public uint uID, uFlags, uCallbackMessage; public IntPtr hIcon;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string szTip; public uint dwState, dwStateMask;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)] public string szInfo; public uint uTimeoutOrVersion;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 64)] public string szInfoTitle; public uint dwInfoFlags; public Guid guidItem; public IntPtr hBalloonIcon;
    }
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern bool Shell_NotifyIconW(uint message, ref NOTIFYICONDATA d);

    // NotifyIcon ne sait pas se taire : on envoie la même notification à Windows, avec l'option « sans son ».
    bool BulleMuette(string titre, string texte)
    {
        const BindingFlags prive = BindingFlags.Instance | BindingFlags.NonPublic; var t = typeof(NotifyIcon);
        if (t.GetField("_window", prive)?.GetValue(notif) is not NativeWindow w || t.GetField("_id", prive)?.GetValue(notif) is not { } id) return false;
        var d = new NOTIFYICONDATA { hWnd = w.Handle, uID = Convert.ToUInt32(id), uFlags = 0x10, szTip = "", szInfo = texte, szInfoTitle = titre, uTimeoutOrVersion = 10000, dwInfoFlags = 0x10 }; d.cbSize = Marshal.SizeOf<NOTIFYICONDATA>();
        return Shell_NotifyIconW(1, ref d);
    }

    static string? FichierSon(string son) =>
        son == "windows" ? Microsoft.Win32.Registry.GetValue(@"HKEY_CURRENT_USER\AppEvents\Schemes\Apps\.Default\Notification.Default\.Current", "", null) as string
        : son == "perso" ? (Directory.Exists(Donnees) ? Directory.GetFiles(Donnees, "son.*").FirstOrDefault() : null)
        : Regex.IsMatch(son, "^[a-z]+$") ? Path.Combine(AppContext.BaseDirectory, "moteur", "sons", son + ".wav") : null;

    static bool Jouer(string son) => JouerFichier(FichierSon(son));

    static bool JouerFichier(string? f)
    {
        if (Discretion.Active) return false; // même la préécoute des réglages doit rester silencieuse
        if (string.IsNullOrEmpty(f) || !File.Exists(f)) return false;
        mciSendString("close bureau", null, 0, IntPtr.Zero);
        return mciSendString($"open \"{f}\" type mpegvideo alias bureau", null, 0, IntPtr.Zero) == 0 && mciSendString("play bureau", null, 0, IntPtr.Zero) == 0;
    }

    void Ecouter(string son) { if (son == "aucun") mciSendString("close bureau", null, 0, IntPtr.Zero); else Jouer(son); }

    // Le fichier choisi est copié : le son marche encore si l'original est déplacé.
    void ChoisirSon()
    {
        if (Discretion.Active) return;
        using var d = new OpenFileDialog { Title = "Choisir le son des notifications", Filter = "Sons (*.wav;*.mp3;*.m4a;*.wma)|*.wav;*.mp3;*.m4a;*.wma" }; if (d.ShowDialog(this) != DialogResult.OK) return;
        try
        {
            mciSendString("close bureau", null, 0, IntPtr.Zero); Directory.CreateDirectory(Donnees); var neuf = Path.Combine(Donnees, "nouveau" + Path.GetExtension(d.FileName).ToLowerInvariant()); File.Copy(d.FileName, neuf, true);
            if (!JouerFichier(neuf)) { mciSendString("close bureau", null, 0, IntPtr.Zero); File.Delete(neuf); MessageBox.Show(this, "Windows n'arrive pas à lire ce fichier. Essaie un .wav ou un .mp3.", "Open Space", MessageBoxButtons.OK, MessageBoxIcon.Warning); return; }
            mciSendString("close bureau", null, 0, IntPtr.Zero); foreach (var v in Directory.GetFiles(Donnees, "son.*")) File.Delete(v); File.Move(neuf, Path.Combine(Donnees, "son" + Path.GetExtension(neuf)));
            Jouer("perso");
            moteur?.StandardInput.WriteLine(System.Text.Json.JsonSerializer.Serialize(new { geste = "fichierSon", valeur = Path.GetFileName(d.FileName) })); moteur?.StandardInput.Flush();
        }
        catch (Exception x) when (x is IOException or UnauthorizedAccessException or InvalidOperationException) { MessageBox.Show(this, "Ce fichier n'a pas pu être copié.\n\n" + x.Message, "Open Space", MessageBoxButtons.OK, MessageBoxIcon.Warning); }
    }

    // Le moteur vérifie le dossier, l'ajoute, et répond par « PROJET », transmis à la page.
    bool choixProjet;
    void ChoisirProjet()
    {
        if (choixProjet) return; choixProjet = true;
        try
        {
            using var d = new FolderBrowserDialog { Description = "Choisir le dossier du projet", UseDescriptionForTitle = true, ShowNewFolderButton = true }; if (d.ShowDialog(this) != DialogResult.OK) return;
            moteur?.StandardInput.WriteLine(System.Text.Json.JsonSerializer.Serialize(new { geste = "ajouterProjet", valeur = d.SelectedPath })); moteur?.StandardInput.Flush();
        }
        catch (Exception x) when (x is IOException or InvalidOperationException) { MessageBox.Show(this, "Ce projet n'a pas pu être ajouté. Réessaie.\n\n" + x.Message, "Open Space", MessageBoxButtons.OK, MessageBoxIcon.Warning); }
        finally { choixProjet = false; vue.Focus(); }
    }

    // ---------- Nouvelle tâche, depuis n'importe où ----------
    [DllImport("user32.dll")] static extern bool RegisterHotKey(IntPtr h, int id, uint touches, uint touche);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
    bool raccourci, reduite; IntPtr precedente;

    // INPUT et sa variante clavier sur Windows x64. Un seul raccourci, jamais de touches fournies par la page.
    [StructLayout(LayoutKind.Explicit, Size = 40)]
    struct EntreeClavier
    {
        [FieldOffset(0)] public uint type;
        [FieldOffset(8)] public ushort touche;
        [FieldOffset(12)] public uint drapeaux;
    }
    [DllImport("user32.dll")] static extern uint SendInput(uint nombre, EntreeClavier[] entrees, int taille);
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int touche);
    bool DicterIdee()
    {
        if (Discretion.Active || fermeture || ModifierKeys != Keys.None || GetForegroundWindow() != Handle) return false;
        if (GetAsyncKeyState((int)Keys.LWin) < 0 || GetAsyncKeyState((int)Keys.RWin) < 0 || GetAsyncKeyState((int)Keys.H) < 0) return false;
        static EntreeClavier Touche(Keys touche, bool relacher = false) => new()
        {
            type = 1, touche = (ushort)touche, drapeaux = (touche == Keys.LWin ? 1u : 0u) | (relacher ? 2u : 0u)
        };
        EntreeClavier[] touches = [Touche(Keys.LWin), Touche(Keys.H), Touche(Keys.H, true), Touche(Keys.LWin, true)];
        return SendInput((uint)touches.Length, touches, Marshal.SizeOf<EntreeClavier>()) == touches.Length;
    }

    void NouvelleTache()
    {
        if (origine == "" || vue.CoreWebView2 is not { } c) { Montrer(); return; }
        reduite = WindowState == FormWindowState.Minimized; precedente = GetForegroundWindow(); if (precedente == Handle) precedente = IntPtr.Zero;
        Montrer(); SetForegroundWindow(Handle); vue.Focus(); c.PostWebMessageAsString("nouvelle");
    }

    // Fermée sans rien ouvrir : on rend la main à la fenêtre d'avant.
    void Rendre()
    {
        if (reduite) WindowState = FormWindowState.Minimized; if (precedente != IntPtr.Zero) SetForegroundWindow(precedente);
        reduite = false; precedente = IntPtr.Zero;
    }

    // ---------- Absence ----------
    // Dix minutes entre deux gestes au clavier ou à la souris, veille comprise : au retour, le moteur prépare le résumé.
    [StructLayout(LayoutKind.Sequential)] struct LASTINPUTINFO { public uint cbSize, dwTime; }
    [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LASTINPUTINFO i);
    const long Absence = 10 * 60_000;
    readonly System.Windows.Forms.Timer presence = new() { Interval = 5000 };
    long dernierGeste; bool absent; // absent : déjà dit au moteur

    void Presence()
    {
        var i = new LASTINPUTINFO { cbSize = (uint)Marshal.SizeOf<LASTINPUTINFO>() }; if (!GetLastInputInfo(ref i)) return;
        long geste = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() - unchecked((uint)Environment.TickCount - i.dwTime), avant = dernierGeste; dernierGeste = geste;
        if (!absent && origine != "" && DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() - geste >= Absence) { absent = true; try { moteur?.StandardInput.WriteLine("{\"geste\":\"absent\"}"); moteur?.StandardInput.Flush(); } catch { /* le moteur redémarre */ } } // les rappels attendront le retour
        if (avant == 0 || geste - avant < Absence) return; absent = false;
        try { moteur?.StandardInput.WriteLine(System.Text.Json.JsonSerializer.Serialize(new { geste = "retour", valeur = new { de = avant, a = geste } })); moteur?.StandardInput.Flush(); } catch { /* le moteur redémarre */ }
    }

    void Traiter(string id, string geste) { try { moteur?.StandardInput.WriteLine(System.Text.Json.JsonSerializer.Serialize(new { id, geste })); moteur?.StandardInput.Flush(); } catch { Montrer(); } }

    // Seuls les liens de conversation de Claude, de Codex et d'Antigravity sont ouverts : une conversation existante, ou une neuve, avec son dossier et un message à envoyer soi-même. Gemini n'a pas de lien : on ouvre son app, sinon son site.
    void Ouvrir(string lien)
    {
        if (lien == MiseAJour.Page) { try { Process.Start(new ProcessStartInfo(lien) { UseShellExecute = true })?.Dispose(); } catch { Montrer(); } return; }
        if (lien == "https://gemini.google.com/app")
        {
            var gemini = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Google", "Gemini", "Gemini.exe");
            try { Process.Start(new ProcessStartInfo(File.Exists(gemini) ? gemini : lien) { UseShellExecute = true })?.Dispose(); } catch { Montrer(); }
            return;
        }
        if (!Regex.IsMatch(lien, @"^(claude://claude\.ai/epitaxy/local_[\w-]+|claude://resume\?session=[0-9a-f-]{36}|codex://threads/[0-9a-fA-F-]{36}|claude://code/new(\?(q|folder)=[\w%.~!'()*-]+(&folder=[\w%.~!'()*-]+)?)?|codex://threads/new(\?(prompt|path)=[\w%.~!'()*-]+(&path=[\w%.~!'()*-]+)?)?|antigravity://focus|antigravity://open(\?(prompt|project)=[\w%.~!'()*-]+(&project=[\w-]+)?)?)$")) return;
        if (lien == "codex://threads/new" || lien == "claude://code/new" || lien.StartsWith("claude://code/new?q=") && !lien.Contains("&folder="))
        {
            _ = SansProjet(lien);
            return;
        }
        try { Process.Start(new ProcessStartInfo(lien) { UseShellExecute = true })?.Dispose(); } catch { Montrer(); }
    }

    // Le titre de la page porte le nombre de tâches à traiter ; ici, il devient la pastille de la barre des tâches.
    void Titre(string t)
    {
        if (Discretion.Active || Programme.DemoIris) return; // aucune alerte Windows pour les agents fictifs
        var m = Regex.Match(t, @"^\((\d+)\)"); int n = m.Success ? int.Parse(m.Groups[1].Value) : 0;
        if (n > attendent && ActiveForm != this) { var f = new FLASHWINFO { cbSize = (uint)Marshal.SizeOf<FLASHWINFO>(), hwnd = Handle, dwFlags = 2 | 12, uCount = 4 }; FlashWindowEx(ref f); }
        if (n != attendent) { attendent = n; Pastille(); }
    }

    // ---------- Pastille de la barre des tâches ----------
    [ComImport, Guid("ea1afb91-9e28-4b86-90e9-9e9f8a5eefaf"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface ITaskbarList3 // l'ordre compte : c'est celui de Windows
    {
        void HrInit(); void AddTab(); void DeleteTab(); void ActivateTab(); void SetActiveAlt(); void MarkFullscreenWindow(); void SetProgressValue(); void SetProgressState();
        void RegisterTab(); void UnregisterTab(); void SetTabOrder(); void SetTabActive(); void ThumbBarAddButtons(); void ThumbBarUpdateButtons(); void ThumbBarSetImageList();
        void SetOverlayIcon(IntPtr fenetre, IntPtr icone, [MarshalAs(UnmanagedType.LPWStr)] string? description);
    }
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int RegisterWindowMessage(string nom);
    [DllImport("user32.dll")] static extern bool DestroyIcon(IntPtr icone);
    static readonly int BoutonCree = RegisterWindowMessage("TaskbarButtonCreated");
    ITaskbarList3? barre;

    void Pastille()
    {
        if (!IsHandleCreated) return;
        var icone = IntPtr.Zero;
        try
        {
            if (barre == null) { barre = (ITaskbarList3)Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("56FDF344-FD6D-11d0-958A-006097C9A090"))!)!; barre.HrInit(); }
            if (attendent > 0) icone = DessinerPastille(attendent > 9 ? "9+" : attendent.ToString());
            barre.SetOverlayIcon(Handle, icone, attendent > 0 ? $"{attendent} à traiter" : null);
        }
        catch (Exception x) when (x is COMException or InvalidCastException or ExternalException) { barre = null; /* sans pastille, la liste reste juste */ }
        finally { if (icone != IntPtr.Zero) DestroyIcon(icone); } // Windows garde sa propre copie
    }

    static IntPtr DessinerPastille(string texte)
    {
        int c = SystemInformation.SmallIconSize.Width; using var image = new Bitmap(c, c); using var g = Graphics.FromImage(image);
        g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias; g.PixelOffsetMode = System.Drawing.Drawing2D.PixelOffsetMode.HighQuality;
        using var rouge = new SolidBrush(Color.FromArgb(226, 28, 62)); g.FillEllipse(rouge, 0, 0, c, c);
        using var trace = new System.Drawing.Drawing2D.GraphicsPath(); using var police = new FontFamily("Segoe UI");
        trace.AddString(texte, police, (int)FontStyle.Bold, c * (texte.Length > 1 ? .68f : .82f), PointF.Empty, StringFormat.GenericTypographic);
        var b = trace.GetBounds(); g.TranslateTransform((c - b.Width) / 2 - b.X, (c - b.Height) / 2 - b.Y); g.FillPath(Brushes.White, trace);
        return image.GetHicon();
    }

    protected override void WndProc(ref Message m)
    {
        if (RetirerTitre(ref m)) return;
        base.WndProc(ref m); Viser(ref m);
        if (m.Msg == 0x0312) NouvelleTache(); // le raccourci clavier
        if (m.Msg == BoutonCree && BoutonCree != 0) { barre = null; Pastille(); } // au lancement, et quand l'Explorateur redémarre
    }

    FormWindowState avant; Rectangle normales; bool plein; // changer le cadre change aussi la taille : on la remet au retour
    void PleinEcran(bool oui)
    {
        if (oui == plein) return; plein = oui;
        if (oui) { avant = WindowState; normales = avant == FormWindowState.Normal ? Bounds : RestoreBounds; WindowState = FormWindowState.Normal; FormBorderStyle = FormBorderStyle.None; WindowState = FormWindowState.Maximized; }
        else { WindowState = FormWindowState.Normal; FormBorderStyle = FormBorderStyle.Sizable; Bounds = normales; WindowState = avant; }
        Ranger();
    }

    public void Montrer() { if (Discretion.Active) return; if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal; Activate(); BringToFront(); }

    void Memoriser()
    {
        try { var b = plein ? normales : WindowState == FormWindowState.Normal ? Bounds : RestoreBounds; Directory.CreateDirectory(Donnees); File.WriteAllText(FichierFenetre, $"{b.X} {b.Y} {b.Width} {b.Height} {(WindowState == FormWindowState.Maximized && !plein ? 1 : 0)}"); } catch { /* sans gravité */ }
    }

    void Restaurer()
    {
        try
        {
            var v = File.ReadAllText(FichierFenetre).Split(' ').Select(int.Parse).ToArray(); var b = new Rectangle(v[0], v[1], v[2], v[3]);
            if (!Screen.AllScreens.Any(s => { var i = Rectangle.Intersect(s.WorkingArea, b); return i.Width > 200 && i.Height > 100; })) return;
            StartPosition = FormStartPosition.Manual; Bounds = b; if (v[4] == 1) WindowState = FormWindowState.Maximized;
        }
        catch { /* premier lancement */ }
    }
}

// Le moteur télécharge et vérifie la nouvelle version (moteur/reseau/src/maj.rs). Elle se pose elle-même : lancée depuis les réglages, elle attend que l'ancienne se ferme, prend sa place, puis la rouvre.
static class MiseAJour
{
    internal const string Page = "https://github.com/CharlesRizzon/open-space/releases/latest"; // la même adresse que dans maj.rs
    internal const int Ratee = 3; // le code de sortie d'une version qui n'a pas pu s'ouvrir
    internal static readonly TimeSpan Patience = TimeSpan.FromSeconds(90); // au-delà, sans page qui répond, elle est jugée en panne
    const string Exe = "Open Space.exe";
    static readonly string Dossier = Path.Combine(Fenetre.Donnees, "maj"), FichierPrete = Path.Combine(Dossier, "prete.txt");
    static string Ici => Path.TrimEndingDirectorySeparator(AppContext.BaseDirectory);

    internal static string? Prete()
    {
        try
        {
            var v = File.ReadAllText(FichierPrete).Trim(); if (!Regex.IsMatch(v, @"^\d{1,6}\.\d{1,6}\.\d{1,6}$")) return null;
            var moi = typeof(MiseAJour).Assembly.GetName().Version!; var exe = Path.Combine(Dossier, v, "Open Space", Exe);
            return Version.Parse(v) > new Version(moi.Major, moi.Minor, moi.Build) && File.Exists(exe) ? v : null;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return null; } // le plus souvent : rien n'attend
    }

    // Ne jamais poser le cache sur la seule foi de prete.txt. En cas de réseau lent,
    // ouvrir la version installée : le moteur reprendra le téléchargement en arrière-plan.
    internal static bool AuDemarrage()
    {
        if (Prete() == null) return false;
        var dossier = Path.Combine(Ici, "moteur");
        var info = new ProcessStartInfo(Path.Combine(dossier, "moteur.exe"), "--verifier-maj")
        {
            WorkingDirectory = dossier, UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true
        };
        info.Environment["BUREAU_APP"] = "1";
        try
        {
            using var p = Process.Start(info);
            if (p == null) return false;
            if (!p.WaitForExit(12_000)) { p.Kill(true); p.WaitForExit(1000); return false; }
            return p.ExitCode == 0 && Lancer(p.StandardOutput.ReadToEnd().Trim());
        }
        catch (Exception e) when (e is IOException or InvalidOperationException or System.ComponentModel.Win32Exception) { return false; }
    }

    internal static bool Lancer(string version)
    {
        if (Prete() != version) return false;
        var exe = Path.Combine(Dossier, version, "Open Space", Exe);
        try { Demarrer(exe, "--poser", Ici, Environment.ProcessId.ToString()); return true; }
        catch (Exception e) when (e is System.ComponentModel.Win32Exception or IOException) { return false; }
    }

    internal static void Demarrer(string exe, params string[] args) => Ouvrir(exe, args)?.Dispose();
    static Process? Ouvrir(string exe, params string[] args)
    {
        var i = new ProcessStartInfo(exe) { WorkingDirectory = Path.GetDirectoryName(exe)!, UseShellExecute = false }; foreach (var a in args) i.ArgumentList.Add(a); return Process.Start(i);
    }

    internal static void Poser(string cible, int pid)
    {
        cible = Path.TrimEndingDirectorySeparator(Path.GetFullPath(cible)); if (cible == Ici || !File.Exists(Path.Combine(cible, Exe))) return;
        using var seul = new Mutex(false, @"Local\LeBureau.Pose." + Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(cible.ToLowerInvariant())))[..16], out bool premier); if (!premier) return; // l'app rouverte pendant la pose
        string? erreur = null; Pose? pose = null; using var f = new Attente { Text = "Open Space", ClientSize = new Size(300, 90), FormBorderStyle = FormBorderStyle.FixedDialog, ControlBox = false, StartPosition = FormStartPosition.CenterScreen };
        if (Discretion.Active) Discretion.Ecarter(f);
        f.Controls.Add(new Label { Text = "Mise à jour d'Open Space…", Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleCenter });
        f.Shown += async (_, _) => { try { pose = await Task.Run(() => Remplacer(cible, pid)); } catch (Exception e) { erreur = e.Message; } f.Close(); };
        Application.Run(f);
        if (erreur == null) { Oublier(null); if (Demarre(Path.Combine(cible, Exe))) { pose?.Garder(); return; } erreur = "La nouvelle version ne s'est pas ouverte."; try { pose?.Annuler(); } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { erreur += " " + e.Message; } }
        Oublier(erreur); Demarrer(Path.Combine(cible, Exe), "--sans-maj");
    }

    sealed class Attente : Form { protected override bool ShowWithoutActivation => Discretion.Active; protected override CreateParams CreateParams => Discretion.Retenir(base.CreateParams); }

    // Plus rien n'attend. Avec une erreur, la page dira que cette version n'a pas pu s'installer : son numéro est celui du dossier, « maj\1.2.0\Open Space ».
    static void Oublier(string? erreur)
    {
        try { if (erreur != null) File.WriteAllText(Path.Combine(Dossier, "echec.txt"), Path.GetFileName(Path.GetDirectoryName(Ici)) + "\n" + erreur); File.Delete(FichierPrete); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { /* « --sans-maj » et « --apres-maj » évitent de tourner en rond */ }
    }

    // Ouvre la version posée et attend que sa page réponde. Fermée avant sans erreur, c'est toi qui l'as fermée tout de suite : elle reste.
    static bool Demarre(string exe)
    {
        var nom = @"Local\LeBureau.Vivante." + Guid.NewGuid().ToString("N"); using var vivante = new EventWaitHandle(false, EventResetMode.ManualReset, nom);
        try
        {
            using var p = Ouvrir(exe, "--apres-maj", nom); if (p == null) return false;
            while (!vivante.WaitOne(200)) if (p.HasExited) return p.ExitCode == 0 || vivante.WaitOne(0);
            return true;
        }
        catch (Exception e) when (e is System.ComponentModel.Win32Exception or IOException) { return false; }
    }

    // Une version posée, tant que l'ancienne est encore à côté.
    sealed class Pose(string cible, string travail, Stack<(string Nom, bool Avait, bool Pose)> faits)
    {
        internal void Garder() { try { Directory.Delete(travail, true); } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { /* à la prochaine mise à jour */ } }
        internal void Annuler()
        {
            foreach (var (n, avait, pose) in faits)
            {
                var vers = Path.Combine(cible, n); if (pose) { var refuse = Path.Combine(travail, "refuse", n); Directory.CreateDirectory(Path.GetDirectoryName(refuse)!); Deplacer(vers, refuse); } // déplacé, pas effacé : Windows l'accepte même s'il sert encore
                if (avait) Deplacer(Path.Combine(travail, "ancien", n), vers);
            }
            Garder();
        }
    }

    // La copie, longue, se fait à côté. Ensuite chaque fichier change de place en un instant. Au premier refus, tout revient comme avant.
    static Pose Remplacer(string cible, int pid)
    {
        try { using var ancienne = Process.GetProcessById(pid); if (!ancienne.WaitForExit(30_000)) throw new IOException("L'ancienne version ne s'est pas fermée."); } catch (ArgumentException) { /* déjà fermée */ }
        string travail = Path.Combine(cible, ".maj"), neuf = Path.Combine(travail, "neuf"), ancien = Path.Combine(travail, "ancien"); if (Directory.Exists(travail)) Directory.Delete(travail, true);
        var fichiers = Directory.GetFiles(Ici, "*", SearchOption.AllDirectories).Select(x => Path.GetRelativePath(Ici, x)).ToArray(); var faits = new Stack<(string Nom, bool Avait, bool Pose)>(); var pose = new Pose(cible, travail, faits);
        try
        {
            foreach (var n in fichiers) { var vers = Path.Combine(neuf, n); Directory.CreateDirectory(Path.GetDirectoryName(vers)!); File.Copy(Path.Combine(Ici, n), vers); }
            foreach (var n in fichiers)
            {
                var vers = Path.Combine(cible, n); Directory.CreateDirectory(Path.GetDirectoryName(vers)!); bool avait = File.Exists(vers);
                if (avait) { var garde = Path.Combine(ancien, n); Directory.CreateDirectory(Path.GetDirectoryName(garde)!); Deplacer(vers, garde); }
                faits.Push((n, avait, false)); Deplacer(Path.Combine(neuf, n), vers); faits.Pop(); faits.Push((n, avait, true));
            }
        }
        catch { pose.Annuler(); throw; }
        return pose;
    }

    static void Deplacer(string de, string vers) // un antivirus tient parfois un fichier un court instant
    {
        for (int i = 0; ; i++) try { File.Move(de, vers); return; } catch (Exception e) when (i < 10 && e is IOException or UnauthorizedAccessException) { Thread.Sleep(200); }
    }
}

// Réduire, agrandir, fermer. Windows sait lequel est sous la souris : il montre donc ses propositions d'ancrage au survol d'« agrandir ».
sealed class Boutons : Control
{
    static readonly int[] Zones = [8, 9, 20]; // réduire, agrandir, fermer, pour Windows
    static readonly string Police = FontFamily.Families.Any(f => f.Name == "Segoe Fluent Icons") ? "Segoe Fluent Icons" : "Segoe MDL2 Assets";
    [StructLayout(LayoutKind.Sequential)] struct TRACKMOUSEEVENT { public int cbSize; public uint dwFlags; public IntPtr hwnd; public uint dwHoverTime; }
    [DllImport("user32.dll")] static extern bool TrackMouseEvent(ref TRACKMOUSEEVENT t);
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, int message, IntPtr w, IntPtr l);
    readonly Form fenetre; int survol = -1, appui = -1;

    public Boutons(Form f)
    {
        fenetre = f; TabStop = false; AccessibleName = "Réduire, agrandir, fermer";
        SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true); SetStyle(ControlStyles.Selectable, false);
    }

    bool Agrandie => fenetre.WindowState == FormWindowState.Maximized;
    void Etat(int s, int a) { if (s == survol && a == appui) return; survol = s; appui = a; Invalidate(); }

    protected override void WndProc(ref Message m)
    {
        int i = Array.IndexOf(Zones, (int)m.WParam);
        switch (m.Msg)
        {
            case 0x0084: // où est la souris ? La bande du haut revient à la fenêtre.
                var p = PointToClient(Fenetre.Point(m.LParam)); m.Result = !Agrandie && p.Y < LogicalToDeviceUnits(Fenetre.Bande) ? -1 : Zones[Math.Clamp(p.X * 3 / Math.Max(1, Width), 0, 2)]; return;
            case 0x00A0: // elle bouge
                var t = new TRACKMOUSEEVENT { cbSize = Marshal.SizeOf<TRACKMOUSEEVENT>(), dwFlags = 0x12, hwnd = Handle }; TrackMouseEvent(ref t); Etat(i, appui); return;
            case 0x02A2: Etat(-1, -1); return; // elle sort
            case 0x00A1: case 0x00A3: Etat(i, i); return;
            case 0x00A2:
                bool clic = i >= 0 && i == appui; Etat(clic ? -1 : i, -1); // réduite, la fenêtre ne verrait pas la souris sortir
                if (clic) PostMessage(fenetre.Handle, 0x0112, i == 0 ? 0xF020 : i == 2 ? 0xF060 : Agrandie ? 0xF120 : 0xF030, 0); // comme les boutons de Windows, animations comprises
                return;
        }
        base.WndProc(ref m);
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics; var fond = fenetre.BackColor; bool clair = fond.GetBrightness() > .5f; g.Clear(fond); g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;
        int bande = fenetre.Padding.Top; using var police = new Font(Police, (Height - bande) * 10f / Fenetre.Page, GraphicsUnit.Pixel); using var centre = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center };
        for (int i = 0; i < 3; i++)
        {
            var r = Rectangle.FromLTRB(Width * i / 3, 0, Width * (i + 1) / 3, Height); bool vise = i == survol, rouge = vise && i == 2;
            if (vise) { using var b = new SolidBrush(rouge ? Color.FromArgb(appui == 2 ? 200 : 255, 196, 43, 28) : Color.FromArgb(appui == i ? 18 : 30, clair ? Color.Black : Color.White)); g.FillRectangle(b, r); }
            using var trait = new SolidBrush(rouge ? Color.White : clair ? Color.FromArgb(29, 39, 51) : Color.FromArgb(244, 241, 255));
            g.DrawString(i == 0 ? "\uE921" : i == 2 ? "\uE8BB" : Agrandie ? "\uE923" : "\uE922", police, trait, r, centre);
        }
    }
}
