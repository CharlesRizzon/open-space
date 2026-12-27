# Mesure le CPU et le GPU de chaque programme, toutes les trois secondes, pour conso.mjs. Une ligne de JSON par relevé.
# Lecture seule. S'arrête avec le moteur, dont il reçoit le numéro de processus.
param([int]$Moteur, [int]$Pas = 3000)
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Text;

public static class Mesure {
  [DllImport("ntdll.dll")] static extern int NtQuerySystemInformation(int c, IntPtr p, int n, out int r);
  [DllImport("ntdll.dll")] static extern int NtQueryInformationProcess(IntPtr h, int c, IntPtr[] p, int n, out int r);
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(int a, bool b, int pid);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32.dll")] static extern bool ReadProcessMemory(IntPtr h, IntPtr a, byte[] b, IntPtr n, out IntPtr lu);
  [DllImport("pdh.dll", CharSet = CharSet.Unicode)] static extern int PdhOpenQueryW(string s, IntPtr u, out IntPtr q);
  [DllImport("pdh.dll", CharSet = CharSet.Unicode)] static extern int PdhAddEnglishCounterW(IntPtr q, string c, IntPtr u, out IntPtr k);
  [DllImport("pdh.dll")] static extern int PdhCollectQueryData(IntPtr q);
  [DllImport("pdh.dll", CharSet = CharSet.Unicode)] static extern int PdhGetFormattedCounterArrayW(IntPtr k, int f, ref int n, out int c, IntPtr b);

  class Prog { public int pid, pere, session; public long debut, temps; public string nom; }
  class Vu { public long debut, temps; public string marque; }

  // Tous les programmes en un seul appel : numéro, père, départ, temps de calcul. Rien n'est ouvert.
  static List<Prog> Lister() {
    int n = 1 << 20, r; IntPtr b = Marshal.AllocHGlobal(n);
    try {
      while (NtQuerySystemInformation(5, b, n, out r) == unchecked((int)0xC0000004)) { Marshal.FreeHGlobal(b); b = IntPtr.Zero; n = Math.Max(n * 2, r + 65536); b = Marshal.AllocHGlobal(n); }
      var l = new List<Prog>(); long p = b.ToInt64();
      while (true) {
        IntPtr q = new IntPtr(p); int suite = Marshal.ReadInt32(q), t = Marshal.ReadInt16(q, 56) / 2; IntPtr nom = Marshal.ReadIntPtr(q, 64);
        l.Add(new Prog { debut = Marshal.ReadInt64(q, 32), temps = Marshal.ReadInt64(q, 40) + Marshal.ReadInt64(q, 48), nom = nom == IntPtr.Zero ? "" : Marshal.PtrToStringUni(nom, t), pid = (int)Marshal.ReadInt64(q, 80), pere = (int)Marshal.ReadInt64(q, 88), session = Marshal.ReadInt32(q, 100) });
        if (suite == 0) return l; p += suite;
      }
    } finally { if (b != IntPtr.Zero) Marshal.FreeHGlobal(b); }
  }

  static byte[] Lire(IntPtr h, long a, int n) { var b = new byte[n]; IntPtr lu; return ReadProcessMemory(h, new IntPtr(a), b, new IntPtr(n), out lu) ? b : null; }
  // Claude, Codex et Antigravity donnent à chaque commande le numéro de sa conversation. On ne retient que ce numéro, rien d'autre de l'environnement.
  static string Marque(int pid) {
    IntPtr h = OpenProcess(0x0410, false, pid); if (h == IntPtr.Zero) return "";
    try {
      var i = new IntPtr[6]; int r; if (NtQueryInformationProcess(h, 0, i, 48, out r) != 0) return "";
      var b = Lire(h, i[1].ToInt64() + 0x20, 8); if (b == null) return ""; long p = BitConverter.ToInt64(b, 0);
      b = Lire(h, p + 0x80, 8); var t = Lire(h, p + 0x3F0, 8); if (b == null || t == null) return "";
      long n = BitConverter.ToInt64(t, 0); if (n <= 0 || n > 1 << 20) return "";
      b = Lire(h, BitConverter.ToInt64(b, 0), (int)n); if (b == null) return ""; string s = "\0" + Encoding.Unicode.GetString(b);
      foreach (var c in new[] { new[] { "CODEX_THREAD_ID=", "codex:" }, new[] { "CLAUDE_CODE_SESSION_ID=", "claude:" }, new[] { "ANTIGRAVITY_CONVERSATION_ID=", "antigravity:" } }) {
        int d = s.IndexOf("\0" + c[0], StringComparison.Ordinal); if (d < 0) continue; d += c[0].Length + 1; int f = s.IndexOf('\0', d); if (f < 0) continue;
        string v = s.Substring(d, f - d); foreach (char x in v) if (!char.IsLetterOrDigit(x) && x != '-' && x != '_') { v = ""; break; } if (v != "") return c[1] + v;
      }
      return "";
    } catch { return ""; } finally { CloseHandle(h); }
  }

  // pid -> moteur du GPU -> part, comme le Gestionnaire des tâches.
  static IntPtr requete, compteur;
  static Dictionary<int, Dictionary<string, double>> Gpu() {
    var r = new Dictionary<int, Dictionary<string, double>>(); if (compteur == IntPtr.Zero || PdhCollectQueryData(requete) != 0) return r;
    int n = 0, c; PdhGetFormattedCounterArrayW(compteur, 0x200, ref n, out c, IntPtr.Zero); if (n <= 0) return r;
    IntPtr b = Marshal.AllocHGlobal(n);
    try {
      if (PdhGetFormattedCounterArrayW(compteur, 0x200, ref n, out c, b) != 0) return r;
      for (int i = 0; i < c; i++) {
        IntPtr e = new IntPtr(b.ToInt64() + i * 24); double v = BitConverter.Int64BitsToDouble(Marshal.ReadInt64(e, 16)); if (Marshal.ReadInt32(e, 8) > 1 || !(v >= .05)) continue;
        string s = Marshal.PtrToStringUni(Marshal.ReadIntPtr(e)); int f = s.IndexOf('_', 4), pid, t = s.IndexOf("_engtype"); if (f < 0 || t < f || !int.TryParse(s.Substring(4, f - 4), out pid)) continue;
        Dictionary<string, double> d; if (!r.TryGetValue(pid, out d)) r[pid] = d = new Dictionary<string, double>(); string k = s.Substring(f + 1, t - f - 1); double a; d.TryGetValue(k, out a); d[k] = a + v;
      }
      return r;
    } finally { Marshal.FreeHGlobal(b); }
  }

  static string Net(string s) { var b = new StringBuilder(); foreach (char c in s) if (c >= ' ' && c != '"' && c != '\\') b.Append(c); return b.ToString(); }
  public static void Tourner(int moteur, int pas) {
    var pere = System.Diagnostics.Process.GetProcessById(moteur); int ici = System.Diagnostics.Process.GetCurrentProcess().SessionId;
    if (PdhOpenQueryW(null, IntPtr.Zero, out requete) != 0 || PdhAddEnglishCounterW(requete, "\\GPU Engine(*)\\Utilization Percentage", IntPtr.Zero, out compteur) != 0) compteur = IntPtr.Zero; // sans GPU mesurable, le CPU reste
    var sortie = new System.IO.StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)) { AutoFlush = false };
    var vus = new Dictionary<int, Vu>(); long avant = 0; CultureInfo K = CultureInfo.InvariantCulture; var montre = System.Diagnostics.Stopwatch.StartNew();
    do {
      var l = Lister(); long t = montre.ElapsedTicks; double duree = (t - avant) / (double)System.Diagnostics.Stopwatch.Frequency * 1e7 * Environment.ProcessorCount; var gpu = Gpu();
      var suite = new Dictionary<int, Vu>(); var s = new StringBuilder("{\"gpu\":" + (compteur == IntPtr.Zero ? "false" : "true") + ",\"p\":[");
      foreach (var p in l) {
        if (p.pid == 0) continue; Vu v; bool connu = vus.TryGetValue(p.pid, out v) && v.debut == p.debut; if (!connu) v = new Vu { debut = p.debut, temps = avant == 0 ? p.temps : 0, marque = p.session == ici ? Marque(p.pid) : "" };
        double cpu = avant == 0 ? 0 : Math.Min(100, Math.Max(0, (p.temps - v.temps) / duree * 100)); v.temps = p.temps; suite[p.pid] = v;
        if (s[s.Length - 1] != '[') s.Append(','); s.Append("[" + p.pid + "," + p.pere + "," + p.debut / 10000 + ",\"" + Net(p.nom) + "\",\"" + v.marque + "\"," + cpu.ToString("0.##", K));
        Dictionary<string, double> d; if (gpu.TryGetValue(p.pid, out d)) { s.Append(",{"); bool un = true; foreach (var e in d) { s.Append((un ? "" : ",") + "\"" + e.Key + "\":" + e.Value.ToString("0.#", K)); un = false; } s.Append('}'); }
        s.Append(']');
      }
      vus = suite; if (avant != 0) { sortie.WriteLine(s.Append("]}")); sortie.Flush(); } avant = t;
    } while (!pere.WaitForExit(pas));
  }
}
'@
[Mesure]::Tourner($Moteur, $Pas)
