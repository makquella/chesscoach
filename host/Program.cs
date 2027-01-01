// Оболочка: окно WebView2 + процесс Stockfish. Сетевого сервера нет, интерфейс отдаётся из ресурсов exe.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Net.Http;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("Chess Coach")]
[assembly: AssemblyProduct("Chess Coach")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: System.Runtime.Versioning.TargetFramework(".NETFramework,Version=v4.6.2")]

static class Program
{
    public static string DataDir;
    public static bool RestartRequested = false;
    static string[] LaunchArgs = new string[0];

    [STAThread]
    static void Main(string[] args)
    {
        bool isRestarting = false;
        var kept = new List<string>();
        DataDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "ChessCoach");
        for (int i = 0; i < args.Length; i++)
        {
            if (args[i] == "--restarting") { isRestarting = true; continue; }
            kept.Add(args[i]);
            if (args[i] == "--data" && i + 1 < args.Length)
            {
                kept.Add(args[i + 1]);
                DataDir = Path.GetFullPath(args[i + 1]);
                i++;
            }
        }
        LaunchArgs = kept.ToArray();

        AppDomain.CurrentDomain.AssemblyResolve += delegate(object s, ResolveEventArgs e)
        {
            using (Stream r = Res(new AssemblyName(e.Name).Name + ".dll"))
            {
                if (r == null) return null;
                var m = new MemoryStream(); r.CopyTo(m);
                return Assembly.Load(m.ToArray());
            }
        };
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);

        // Две копии с одной папкой данных затирали бы сохранения друг друга.
        Lang.Init(DataDir);
        string key = "ChessCoach-" + DataDir.ToLowerInvariant().Replace('\\', '/');
        bool createdNew;
        using (var mutex = new Mutex(false, key, out createdNew))
        {
            bool acquired = false;
            try
            {
                try { acquired = mutex.WaitOne(isRestarting ? 5000 : 0, false); }
                catch (AbandonedMutexException) { acquired = true; }
                if (!acquired) { MessageBox.Show(Lang.T("Chess Coach уже запущен.", "Chess Coach is already running.", "Chess Coach уже запущено."), "Chess Coach"); return; }

                Directory.CreateDirectory(DataDir);
                string curVer = Updater.GetCurrentVersion();
                BootCheckInfo boot = Updater.PrepareBoot(DataDir, Application.ExecutablePath, curVer);
                if (boot.Result == BootCheckResult.OfferRollback)
                {
                    string prevLabel = string.IsNullOrEmpty(boot.PrevVersion) ? Lang.T("предыдущей версии", "the previous version", "попередньої версії") : Lang.T("версии ", "version ", "версії ") + boot.PrevVersion;
                    DialogResult dr = MessageBox.Show(
                        Lang.T("Новая версия Chess Coach (", "The new version of Chess Coach (", "Нова версія Chess Coach (") + curVer + Lang.T(") три раза подряд не смогла запуститься.\n\nОткатиться к ", ") failed to start three times in a row.\n\nRoll back to ", ") тричі поспіль не змогла запуститися.\n\nПовернутися до ") + prevLabel + "?",
                        Lang.T("Chess Coach: восстановление", "Chess Coach: recovery", "Chess Coach: відновлення"),
                        MessageBoxButtons.YesNo,
                        MessageBoxIcon.Warning);
                    if (dr == DialogResult.Yes)
                    {
                        string rbErr;
                        if (Updater.RollbackAndSaveState(DataDir, Application.ExecutablePath, curVer, out rbErr))
                        {
                            RestartRequested = true;
                        }
                        else
                        {
                            MessageBox.Show(rbErr + Lang.T("\n\nМожно вручную заменить ChessCoach.exe файлом ChessCoach.exe.old.", "\n\nYou can replace ChessCoach.exe with ChessCoach.exe.old manually.", "\n\nМожна вручну замінити ChessCoach.exe файлом ChessCoach.exe.old."), "Chess Coach", MessageBoxButtons.OK, MessageBoxIcon.Error);
                            Updater.ResetBootFailsAfterDecline(DataDir, curVer);
                        }
                    }
                    else
                    {
                        Updater.ResetBootFailsAfterDecline(DataDir, curVer);
                    }
                }
                if (!RestartRequested) Run();
            }
            catch (Exception ex) { MessageBox.Show(ex.Message, Lang.T("Chess Coach: ошибка запуска", "Chess Coach: startup error", "Chess Coach: помилка запуску"), MessageBoxButtons.OK, MessageBoxIcon.Error); }
            finally
            {
                if (acquired) { try { mutex.ReleaseMutex(); } catch { } }
            }
        }

        if (RestartRequested)
        {
            try
            {
                var psi = new ProcessStartInfo
                {
                    FileName = Application.ExecutablePath,
                    Arguments = BuildRestartArguments(),
                    WorkingDirectory = Path.GetDirectoryName(Application.ExecutablePath) ?? Environment.CurrentDirectory,
                    UseShellExecute = false
                };
                Process.Start(psi);
            }
            catch (Exception ex)
            {
                MessageBox.Show(Lang.T("Не удалось перезапустить Chess Coach: ", "Couldn't restart Chess Coach: ", "Не вдалося перезапустити Chess Coach: ") + ex.Message, "Chess Coach", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }
    }

    static string BuildRestartArguments()
    {
        var sb = new StringBuilder();
        for (int i = 0; i < LaunchArgs.Length; i++)
        {
            if (sb.Length > 0) sb.Append(' ');
            sb.Append(QuoteArg(LaunchArgs[i]));
        }
        if (sb.Length > 0) sb.Append(' ');
        sb.Append("--restarting");
        return sb.ToString();
    }

    static string QuoteArg(string arg)
    {
        if (string.IsNullOrEmpty(arg)) return "\"\"";
        if (arg.IndexOfAny(new[] { ' ', '\t', '"' }) < 0) return arg;
        var sb = new StringBuilder();
        sb.Append('"');
        int backslashes = 0;
        for (int i = 0; i < arg.Length; i++)
        {
            char c = arg[i];
            if (c == '\\') backslashes++;
            else if (c == '"')
            {
                sb.Append('\\', backslashes * 2 + 1);
                sb.Append('"');
                backslashes = 0;
            }
            else
            {
                if (backslashes > 0) { sb.Append('\\', backslashes); backslashes = 0; }
                sb.Append(c);
            }
        }
        if (backslashes > 0) sb.Append('\\', backslashes * 2);
        sb.Append('"');
        return sb.ToString();
    }

    // Отдельный метод, чтобы JIT искал сборки WebView2 уже после подписки на AssemblyResolve.
    [System.Runtime.CompilerServices.MethodImpl(System.Runtime.CompilerServices.MethodImplOptions.NoInlining)]
    static void Run() { Application.Run(new MainForm()); }

    public static Stream Res(string name) { return Assembly.GetExecutingAssembly().GetManifestResourceStream(name); }
}


// Язык окон самой программы: тот же, что выбран в интерфейсе (файл lang.txt в папке данных),
// а до первого выбора берётся язык Windows.
static class Lang
{
    public static bool En, Uk;
    static bool Known(string l) { return l == "ru" || l == "en" || l == "uk"; }
    public static void Init(string dataDir)
    {
        string l = null;
        try { string f = Path.Combine(dataDir, "lang.txt"); if (File.Exists(f)) l = File.ReadAllText(f).Trim(); } catch { }
        if (!Known(l))
        {
            string sys = System.Globalization.CultureInfo.CurrentUICulture.TwoLetterISOLanguageName;
            l = sys == "uk" ? "uk" : (sys == "ru" || sys == "be" || sys == "kk") ? "ru" : "en";
        }
        En = l == "en"; Uk = l == "uk";
    }
    public static void Save(string dataDir, string l)
    {
        if (!Known(l)) return;
        En = l == "en"; Uk = l == "uk";
        try { Directory.CreateDirectory(dataDir); File.WriteAllText(Path.Combine(dataDir, "lang.txt"), l); } catch { }
    }
    public static string T(string ru, string en, string uk) { return En ? en : Uk ? uk : ru; }
}

class MainForm : Form
{
    [DllImport("dwmapi.dll")]
    static extern int DwmSetWindowAttribute(IntPtr h, int attr, ref int v, int size);
    [DllImport("dwmapi.dll")]
    static extern int DwmExtendFrameIntoClientArea(IntPtr hWnd, ref MARGINS pMarInset);
    [DllImport("user32.dll")]
    static extern bool IsZoomed(IntPtr hWnd);
    [DllImport("user32.dll")]
    static extern int GetSystemMetrics(int nIndex);
    [DllImport("user32.dll")]
    static extern int GetSystemMetricsForDpi(int nIndex, uint dpi);
    [DllImport("user32.dll")]
    static extern uint GetDpiForWindow(IntPtr hWnd);

    [StructLayout(LayoutKind.Sequential)]
    struct MARGINS
    {
        public int cxLeftWidth;
        public int cxRightWidth;
        public int cyTopHeight;
        public int cyBottomHeight;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct RECT
    {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct NCCALCSIZE_PARAMS
    {
        public RECT rgrc0;
        public RECT rgrc1;
        public RECT rgrc2;
        public IntPtr lppos;
    }

    const int WM_SIZE = 0x0005;
    const int WM_NCCALCSIZE = 0x0083;
    const int WM_NCHITTEST = 0x0084;
    const int HTCLIENT = 1;
    const int HTCAPTION = 2;
    const int HTTOP = 12;
    const int HTTOPLEFT = 13;
    const int HTTOPRIGHT = 14;
    const int SM_CXSIZEFRAME = 32;
    const int SM_CYSIZEFRAME = 33;
    const int SM_CXPADDEDBORDER = 92;
    const int DWMWA_USE_IMMERSIVE_DARK_MODE = 20;
    const int DWMWA_WINDOW_CORNER_PREFERENCE = 33;
    const int DWMWA_CAPTION_COLOR = 35;
    const int DWMWA_TEXT_COLOR = 36;
    const int DWMWCP_ROUND = 2;

    // Win32 Job Object с KILL_ON_JOB_CLOSE: при любом падении или снятии ChessCoach.exe ОС сама завершает все движки.
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    static extern IntPtr CreateJobObject(IntPtr lpJobAttributes, string lpName);
    [DllImport("kernel32.dll")]
    static extern bool SetInformationJobObject(IntPtr hJob, int infoType, IntPtr lpJobObjectInfo, uint cbJobObjectInfoLength);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool AssignProcessToJobObject(IntPtr hJob, IntPtr hProcess);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool CloseHandle(IntPtr hObject);

    const int JobObjectExtendedLimitInformation = 9;
    const uint JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE = 0x2000;

    [StructLayout(LayoutKind.Sequential)]
    struct JOBOBJECT_BASIC_LIMIT_INFORMATION
    {
        public long PerProcessUserTimeLimit;
        public long PerJobUserTimeLimit;
        public uint LimitFlags;
        public UIntPtr MinimumWorkingSetSize;
        public UIntPtr MaximumWorkingSetSize;
        public uint ActiveProcessLimit;
        public UIntPtr Affinity;
        public uint PriorityClass;
        public uint SchedulingClass;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct IO_COUNTERS
    {
        public ulong ReadOperationCount;
        public ulong WriteOperationCount;
        public ulong OtherOperationCount;
        public ulong ReadTransferCount;
        public ulong WriteTransferCount;
        public ulong OtherTransferCount;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct JOBOBJECT_EXTENDED_LIMIT_INFORMATION
    {
        public JOBOBJECT_BASIC_LIMIT_INFORMATION BasicLimitInformation;
        public IO_COUNTERS IoInfo;
        public UIntPtr ProcessMemoryLimit;
        public UIntPtr JobMemoryLimit;
        public UIntPtr PeakProcessMemoryUsed;
        public UIntPtr PeakJobMemoryUsed;
    }

    static IntPtr MakeKillOnCloseJob()
    {
        IntPtr job = CreateJobObject(IntPtr.Zero, null);
        if (job == IntPtr.Zero) return IntPtr.Zero;
        var info = new JOBOBJECT_EXTENDED_LIMIT_INFORMATION();
        info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
        int len = Marshal.SizeOf(typeof(JOBOBJECT_EXTENDED_LIMIT_INFORMATION));
        IntPtr ptr = Marshal.AllocHGlobal(len);
        try
        {
            Marshal.StructureToPtr(info, ptr, false);
            if (!SetInformationJobObject(job, JobObjectExtendedLimitInformation, ptr, (uint)len))
            {
                CloseHandle(job);
                return IntPtr.Zero;
            }
        }
        finally
        {
            Marshal.FreeHGlobal(ptr);
        }
        return job;
    }

    static readonly Regex MultiPvRegex = new Regex("\\bmultipv (\\d+)\\b", RegexOptions.Compiled);
    const string Origin = "https://chesscoach.invalid/";
    readonly WebView2 view = new WebView2();
    readonly string bin = Path.Combine(Program.DataDir, "bin");
    readonly string dataFile = Path.Combine(Program.DataDir, "data.json");
    readonly string gamesDir = Path.Combine(Program.DataDir, "games");
    readonly string themeFile = Path.Combine(Program.DataDir, "theme.txt");
    readonly Dictionary<string, Process> engines = new Dictionary<string, Process>();
    readonly Dictionary<string, List<string>> pendingStdin = new Dictionary<string, List<string>>();
    readonly Dictionary<string, int> startSeq = new Dictionary<string, int>();
    int stopAllEpoch = 0;
    readonly object saveLock = new object();
    readonly Dictionary<string, string> pendingGames = new Dictionary<string, string>();
    readonly Updater updater;
    readonly System.Windows.Forms.Timer updTimer = new System.Windows.Forms.Timer();
    bool updStarted = false;
    IntPtr jobHandle = IntPtr.Zero;
    Task unpackTask = null;
    string pendingJson = null;
    bool saving = false;
    Task saveTask = null;
    string mode = "auto"; bool dark;
    bool startMaximized = false;
    bool boundsReady = false;
    bool lastMaximizedSent = false;
    bool winStateInit = false;
    int lastTopPadSent = -1;
    Rectangle lastNormalBounds = Rectangle.Empty;

    public MainForm()
    {
        updater = new Updater(Program.DataDir, Application.ExecutablePath);
        updater.OnStatusChanged += delegate { if (!IsDisposed) PostRaw("upd " + updater.BuildStatusJson()); };
        updTimer.Interval = 15 * 60 * 1000;
        updTimer.Tick += delegate { Task ignored = updater.CheckAsync(false); };

        SetStyle(ControlStyles.ResizeRedraw, true);
        Text = "Chess Coach";
        if (File.Exists(themeFile)) mode = File.ReadAllText(themeFile).Trim();
        dark = mode == "black" || (mode != "white" && SystemDark());
        BackColor = PageColor();
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        Rectangle wa = Screen.PrimaryScreen.WorkingArea;
        float k; using (Graphics g = CreateGraphics()) k = g.DpiX / 96f;
        MinimumSize = new Size(Math.Min((int)(940 * k), wa.Width), Math.Min((int)(620 * k), wa.Height));

        Screen[] screens = Screen.AllScreens;
        var workAreas = new Rectangle[screens.Length];
        for (int i = 0; i < screens.Length; i++) workAreas[i] = screens[i].WorkingArea;
        WindowPlacement saved;
        if (WindowBoundsStore.TryLoad(Program.DataDir, workAreas, MinimumSize, out saved))
        {
            StartPosition = FormStartPosition.Manual;
            Bounds = new Rectangle(saved.X, saved.Y, saved.Width, saved.Height);
            lastNormalBounds = Bounds;
            startMaximized = saved.Maximized;
        }
        else
        {
            Size = new Size(Math.Min((int)(1360 * k), wa.Width), Math.Min((int)(860 * k), wa.Height));
            StartPosition = FormStartPosition.CenterScreen;
        }

        UpdateTopResizePadding();
        view.Dock = DockStyle.Fill;
        view.DefaultBackgroundColor = BackColor;
        Controls.Add(view);
        Load += async delegate
        {
            try { await Init(); }
            catch (WebView2RuntimeNotFoundException) { Fatal(Lang.T("Не найден Microsoft Edge WebView2 Runtime. Установите его с сайта Microsoft и запустите программу снова.", "Microsoft Edge WebView2 Runtime wasn't found. Install it from the Microsoft website and start the app again.", "Не знайдено Microsoft Edge WebView2 Runtime. Встановіть його з сайту Microsoft і запустіть програму знову.")); }
            catch (Exception ex) { Fatal(ex.Message); }
        };
        Shown += delegate
        {
            boundsReady = true;
            if (startMaximized) WindowState = FormWindowState.Maximized;
            else lastNormalBounds = Bounds;
            UpdateTopResizePadding();
            SendWindowState();
        };
        ResizeEnd += delegate
        {
            if (boundsReady && WindowState == FormWindowState.Normal) lastNormalBounds = Bounds;
        };
        Move += delegate
        {
            if (boundsReady && WindowState == FormWindowState.Normal) lastNormalBounds = Bounds;
        };
        FormClosing += delegate
        {
            updTimer.Stop();
            Rectangle saveBounds = (WindowState == FormWindowState.Normal) ? Bounds : lastNormalBounds;
            WindowBoundsStore.Save(Program.DataDir, saveBounds, WindowState == FormWindowState.Maximized);
            Task t;
            lock (saveLock) { t = saveTask; }
            if (t != null) try { t.Wait(5000); } catch { }
        };
        jobHandle = MakeKillOnCloseJob();
        FormClosed += delegate
        {
            updTimer.Dispose();
            StopAllEngines();
            if (jobHandle != IntPtr.Zero) { try { CloseHandle(jobHandle); } catch { } jobHandle = IntPtr.Zero; }
        };
    }

    static bool SystemDark()
    {
        object v = Microsoft.Win32.Registry.GetValue(@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize", "AppsUseLightTheme", 1);
        return v is int && (int)v == 0;
    }
    Color PageColor() { return dark ? Color.FromArgb(13, 13, 14) : Color.FromArgb(251, 251, 250); }
    Color InkColor() { return dark ? Color.FromArgb(251, 251, 250) : Color.FromArgb(13, 13, 14); }

    uint GetWindowDpi()
    {
        if (IsHandleCreated)
        {
            try
            {
                uint d = GetDpiForWindow(Handle);
                if (d >= 72 && d <= 480) return d;
            }
            catch (EntryPointNotFoundException) { }
            catch (DllNotFoundException) { }
        }
        try { return (uint)Math.Max(96, DeviceDpi); }
        catch { return 96; }
    }

    int GetMetricForDpi(int index, uint dpi)
    {
        try { return GetSystemMetricsForDpi(index, dpi); }
        catch (EntryPointNotFoundException) { return GetSystemMetrics(index); }
        catch (DllNotFoundException) { return GetSystemMetrics(index); }
    }

    int GetFrameX()
    {
        uint dpi = GetWindowDpi();
        return GetMetricForDpi(SM_CXSIZEFRAME, dpi) + GetMetricForDpi(SM_CXPADDEDBORDER, dpi);
    }

    int GetFrameY()
    {
        uint dpi = GetWindowDpi();
        return GetMetricForDpi(SM_CYSIZEFRAME, dpi) + GetMetricForDpi(SM_CXPADDEDBORDER, dpi);
    }

    bool IsNativeMaximized()
    {
        return IsHandleCreated ? IsZoomed(Handle) : startMaximized;
    }

    int GetTopResizePadPx()
    {
        if (IsNativeMaximized()) return 0;
        return Math.Max(4, (int)Math.Round(5f * (GetWindowDpi() / 96f)));
    }

    int GetTopResizePadCss()
    {
        int px = GetTopResizePadPx();
        if (px <= 0) return 0;
        return Math.Max(4, (int)Math.Round(px / (GetWindowDpi() / 96f)));
    }

    void UpdateTopResizePadding()
    {
        int top = GetTopResizePadPx();
        if (Padding.Top != top || Padding.Left != 0 || Padding.Right != 0 || Padding.Bottom != 0)
        {
            Padding = new Padding(0, top, 0, 0);
            Invalidate();
        }
    }

    void SendWindowState()
    {
        if (view.CoreWebView2 == null) return;
        bool isMax = IsNativeMaximized();
        int topCss = GetTopResizePadCss();
        lastMaximizedSent = isMax;
        lastTopPadSent = topCss;
        winStateInit = true;
        Send("winstate " + (isMax ? "max " : "normal ") + topCss);
    }

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        PaintFrame();
        UpdateTopResizePadding();
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        base.OnPaint(e);
        int top = Padding.Top;
        if (top <= 0) return;
        float scale = GetWindowDpi() / 96f;
        using (var bg = new SolidBrush(PageColor()))
            e.Graphics.FillRectangle(bg, 0, 0, ClientSize.Width, top);
        if (ClientSize.Width > 700 * scale)
        {
            int logoW = (int)Math.Round(56f * scale);
            using (var ink = new SolidBrush(InkColor()))
                e.Graphics.FillRectangle(ink, 0, 0, logoW, top);
        }
    }

    protected override void OnResize(EventArgs e)
    {
        base.OnResize(e);
        UpdateTopResizePadding();
        if (boundsReady && WindowState == FormWindowState.Normal) lastNormalBounds = Bounds;
        bool isMax = IsNativeMaximized();
        int topCss = GetTopResizePadCss();
        if (!winStateInit || isMax != lastMaximizedSent || topCss != lastTopPadSent)
            SendWindowState();
    }

    protected override void WndProc(ref Message m)
    {
        if (m.Msg == WM_NCCALCSIZE && m.WParam != IntPtr.Zero)
        {
            var nc = (NCCALCSIZE_PARAMS)Marshal.PtrToStructure(m.LParam, typeof(NCCALCSIZE_PARAMS));
            int fx = GetFrameX();
            int fy = GetFrameY();
            if (IsZoomed(Handle))
            {
                nc.rgrc0.Left += fx;
                nc.rgrc0.Right -= fx;
                nc.rgrc0.Top += fy;
                nc.rgrc0.Bottom -= fy;
            }
            else
            {
                nc.rgrc0.Left += fx;
                nc.rgrc0.Right -= fx;
                nc.rgrc0.Bottom -= fy;
            }
            Marshal.StructureToPtr(nc, m.LParam, false);
            m.Result = IntPtr.Zero;
            return;
        }
        if (m.Msg == WM_SIZE)
        {
            base.WndProc(ref m);
            UpdateTopResizePadding();
            return;
        }
        if (m.Msg == WM_NCHITTEST)
        {
            base.WndProc(ref m);
            if ((int)m.Result == HTCLIENT)
            {
                long lp = m.LParam.ToInt64();
                int sx = (short)(lp & 0xFFFF);
                int sy = (short)((lp >> 16) & 0xFFFF);
                Point pt = PointToClient(new Point(sx, sy));
                float scale = GetWindowDpi() / 96f;
                if (!IsZoomed(Handle))
                {
                    int topPad = Padding.Top;
                    int corner = Math.Max(10, (int)Math.Round(12f * scale));
                    if (pt.Y >= 0 && pt.Y < topPad)
                    {
                        if (pt.X < corner) m.Result = (IntPtr)HTTOPLEFT;
                        else if (pt.X >= ClientSize.Width - corner) m.Result = (IntPtr)HTTOPRIGHT;
                        else m.Result = (IntPtr)HTTOP;
                        return;
                    }
                }
                int headerH = (int)Math.Round(56f * scale);
                if (pt.Y >= 0 && pt.Y < headerH)
                {
                    m.Result = (IntPtr)HTCAPTION;
                    return;
                }
            }
            return;
        }
        base.WndProc(ref m);
    }

    // Заголовок окна и рамка красятся в цвет страницы (Windows 11; на старых версиях лишние атрибуты игнорируются).
    void PaintFrame()
    {
        Color c = PageColor(), t = dark ? Color.White : Color.Black;
        int d = dark ? 1 : 0, bg = ColorTranslator.ToWin32(c), fg = ColorTranslator.ToWin32(t), round = DWMWCP_ROUND;
        DwmSetWindowAttribute(Handle, DWMWA_USE_IMMERSIVE_DARK_MODE, ref d, 4);
        DwmSetWindowAttribute(Handle, DWMWA_WINDOW_CORNER_PREFERENCE, ref round, 4);
        DwmSetWindowAttribute(Handle, DWMWA_CAPTION_COLOR, ref bg, 4);
        DwmSetWindowAttribute(Handle, DWMWA_TEXT_COLOR, ref fg, 4);
        var margins = new MARGINS { cxLeftWidth = 0, cxRightWidth = 0, cyTopHeight = 1, cyBottomHeight = 0 };
        DwmExtendFrameIntoClientArea(Handle, ref margins);
    }
    void SetTheme(string arg)
    {
        string[] p = arg.Split(' ');
        if (p.Length != 2) return;
        dark = p[1] == "black";
        if (p[0] != mode || !File.Exists(themeFile)) { mode = p[0]; File.WriteAllText(themeFile, mode); }
        BackColor = PageColor(); view.DefaultBackgroundColor = BackColor; PaintFrame(); Invalidate();
    }

    void Fatal(string msg) { MessageBox.Show(this, msg, "Chess Coach", MessageBoxButtons.OK, MessageBoxIcon.Error); Close(); }

    async Task Init()
    {
        // До показа WebView2 распаковываем только маленький WebView2Loader.dll; движки и сети идут в фоне.
        Directory.CreateDirectory(bin);
        string mvidFile = Path.Combine(bin, ".mvid");
        string curMvid = Assembly.GetExecutingAssembly().ManifestModule.ModuleVersionId.ToString();
        bool sameBuild = File.Exists(mvidFile) && File.ReadAllText(mvidFile).Trim() == curMvid;
        await Task.Run((Action)delegate { Unpack("WebView2Loader.dll", Path.Combine(bin, "WebView2Loader.dll"), sameBuild); });
        unpackTask = Task.Run((Action)delegate { UnpackHeavyResources(mvidFile, curMvid, sameBuild); });

        CoreWebView2Environment.SetLoaderDllFolderPath(bin);
        var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Program.DataDir, "webview"));
        await view.EnsureCoreWebView2Async(env);
        var core = view.CoreWebView2;
        core.Settings.AreDefaultContextMenusEnabled = false;
        core.Settings.IsStatusBarEnabled = false;
        core.Settings.AreBrowserAcceleratorKeysEnabled = false;
        core.Settings.IsReputationCheckingRequired = false;
        try { core.Settings.IsNonClientRegionSupportEnabled = true; } catch { }
        core.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All);
        core.WebResourceRequested += delegate(object s, CoreWebView2WebResourceRequestedEventArgs e) { e.Response = Serve(env, e.Request.Uri); };
        core.NavigationStarting += delegate(object s, CoreWebView2NavigationStartingEventArgs e) { if (!e.Uri.StartsWith(Origin)) e.Cancel = true; };
        core.NewWindowRequested += delegate(object s, CoreWebView2NewWindowRequestedEventArgs e) { e.Handled = true; };
        core.WebMessageReceived += delegate(object s, CoreWebView2WebMessageReceivedEventArgs e) { OnMessage(e.TryGetWebMessageAsString()); };
        core.Navigate(Origin + "index.html?" + (dark ? "black" : "white") + (startMaximized ? "&max" : ""));
    }

    void UnpackHeavyResources(string mvidFile, string curMvid, bool sameBuild)
    {
        Unpack("stockfish.exe", Path.Combine(bin, "stockfish-19.exe"), sameBuild);
        string lc = Path.Combine(bin, "lc0");
        Directory.CreateDirectory(lc);
        foreach (string res in Assembly.GetExecutingAssembly().GetManifestResourceNames())
        {
            if (res.StartsWith("lc0/")) Unpack(res, Path.Combine(lc, res.Substring(4)), sameBuild);
            if (res.StartsWith("maia/")) UnpackRaw(res, Path.Combine(lc, res.Substring(5)), sameBuild);
        }
        if (!sameBuild) File.WriteAllText(mvidFile, curMvid, new UTF8Encoding(false));
    }

    static CoreWebView2WebResourceResponse Serve(CoreWebView2Environment env, string uri)
    {
        Stream body = null;
        if (uri.StartsWith(Origin)) body = Program.Res("web/" + new Uri(uri).AbsolutePath.TrimStart('/'));
        if (body == null) return env.CreateWebResourceResponse(null, 404, "Not Found", "");
        string ext = Path.GetExtension(new Uri(uri).AbsolutePath);
        string mime = ext == ".js" ? "text/javascript" : ext == ".css" ? "text/css" : ext == ".json" ? "application/json" : ext == ".html" ? "text/html" : ext == ".svg" ? "image/svg+xml" : ext == ".woff2" ? "font/woff2" : ext == ".ogg" ? "audio/ogg" : ext == ".wasm" ? "application/wasm" : ext == ".webmanifest" ? "application/manifest+json" : ext == ".png" ? "image/png" : "text/plain";
        bool binary = ext == ".woff2" || ext == ".ogg" || ext == ".wasm" || ext == ".png";
        return env.CreateWebResourceResponse(body, 200, "OK", "Content-Type: " + mime + (binary ? "" : "; charset=utf-8") + "\r\nCache-Control: no-store\r\n" +
            "Content-Security-Policy: default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'");
    }

    static Stream EnsureSeekable(Stream r)
    {
        if (r.CanSeek) return r;
        var ms = new MemoryStream();
        r.CopyTo(ms);
        ms.Position = 0;
        r.Dispose();
        return ms;
    }

    static string ComputeStreamSha256(Stream s)
    {
        using (var sha = SHA256.Create())
        {
            byte[] hash = sha.ComputeHash(s);
            var sb = new StringBuilder(hash.Length * 2);
            for (int i = 0; i < hash.Length; i++) sb.Append(hash[i].ToString("x2"));
            return sb.ToString();
        }
    }

    static bool FileMatchesHash(string target, long expectedSize, string shaHex)
    {
        string hashFile = target + ".sha256";
        if (!File.Exists(target) || new FileInfo(target).Length != expectedSize) return false;
        if (!File.Exists(hashFile)) return false;
        try { return File.ReadAllText(hashFile, Encoding.ASCII).Trim() == shaHex; }
        catch { return false; }
    }

    static void UnpackRaw(string res, string target, bool sameBuild)
    {
        using (Stream r = EnsureSeekable(Program.Res(res)))
        {
            string hashFile = target + ".sha256";
            if (sameBuild && File.Exists(target) && new FileInfo(target).Length == r.Length && File.Exists(hashFile)) return;
            r.Position = 0;
            string shaHex = ComputeStreamSha256(r);
            if (FileMatchesHash(target, r.Length, shaHex)) return;
            r.Position = 0;
            string tmp = target + ".tmp";
            using (var f = File.Create(tmp)) r.CopyTo(f);
            ReplaceFile(tmp, target);
            File.WriteAllText(hashFile, shaHex, Encoding.ASCII);
        }
    }

    static void Unpack(string res, string target, bool sameBuild)
    {
        string tmp = target + ".tmp";
        string hashFile = target + ".sha256";
        using (Stream r = EnsureSeekable(Program.Res(res)))
        {
            var br = new BinaryReader(r);
            long size = br.ReadInt64();
            if (sameBuild && File.Exists(target) && new FileInfo(target).Length == size && File.Exists(hashFile)) return;
            r.Position = 0;
            string shaHex = ComputeStreamSha256(r);
            if (FileMatchesHash(target, size, shaHex)) return;
            r.Position = 8;
            using (var gz = new GZipStream(r, CompressionMode.Decompress))
            using (var f = File.Create(tmp)) gz.CopyTo(f);
        }
        ReplaceFile(tmp, target);
        // Пишем контрольную сумму уже после успешной замены целевого файла.
        using (Stream r2 = EnsureSeekable(Program.Res(res)))
            File.WriteAllText(hashFile, ComputeStreamSha256(r2), Encoding.ASCII);
    }

    static void ReplaceFile(string tmp, string target)
    {
        try
        {
            if (File.Exists(target)) File.Delete(target);
            File.Move(tmp, target);
        }
        catch (IOException ex)
        {
            throw new IOException(Lang.T("Не удалось обновить файл ", "Couldn't update the file ", "Не вдалося оновити файл ") + Path.GetFileName(target) + Lang.T(". Закрой другие копии программы и повтори запуск.", ". Close other copies of the app and start it again.", ". Закрий інші копії програми й запусти знову."), ex);
        }
    }

    void Send(string s) { if (view.CoreWebView2 != null) view.CoreWebView2.PostWebMessageAsString(s); }

    void OnMessage(string m)
    {
        int sp = m.IndexOf(' ');
        string cmd = sp < 0 ? m : m.Substring(0, sp), arg = sp < 0 ? "" : m.Substring(sp + 1);
        try
        {
            if (cmd == "hello")
            {
                int pool = Math.Min(8, Math.Max(1, Environment.ProcessorCount - 2));
                Send("env " + Environment.ProcessorCount + " " + pool);
                SendWindowState();
                updater.MarkBootSucceeded();
                Send("upd " + updater.BuildStatusJson());
                if (!updStarted)
                {
                    updStarted = true;
                    updTimer.Start();
                    Task.Run((Action)async delegate
                    {
                        try { await Task.Delay(5000).ConfigureAwait(false); if (!IsDisposed) await updater.CheckAsync(false).ConfigureAwait(false); }
                        catch { }
                    });
                }
                Task.Run((Action)LoadAndSendInitialData);
            }
            else if (cmd == "updmode") updater.SetMode(arg.Trim());
            else if (cmd == "updcheck") { Task ignored = updater.CheckAsync(true); }
            else if (cmd == "updinstall") { Task ignored = updater.InstallPendingAsync(); }
            else if (cmd == "updrestart")
            {
                if (updater.IsReadyToRestart)
                {
                    Program.RestartRequested = true;
                    Close();
                }
            }
            else if (cmd == "updrollback")
            {
                string rbErr;
                if (updater.RollbackCurrent(out rbErr))
                {
                    Program.RestartRequested = true;
                    Close();
                }
            }
            else if (cmd == "updopen")
            {
                string url = updater.ReleaseUrl;
                if (Updater.IsAllowedReleasePageUrl(url))
                    try { Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); } catch { }
            }
            else if (cmd == "openlink")
            {
                // Только две ссылки из окна «О программе»: исходный код ChessCoach и сайт Stockfish.
                if (arg == "https://github.com/makquella/chesscoach" || arg == "https://stockfishchess.org")
                    try { Process.Start(new ProcessStartInfo(arg) { UseShellExecute = true }); } catch { }
            }
            else if (cmd == "engine") StartEngineAsync("sf", Path.Combine(bin, "stockfish-19.exe"), "", "uci ", "exit", true, false);
            else if (cmd == "uci") Write("sf", arg);
            else if (cmd == "enginew") StartPoolWorker(arg);
            else if (cmd == "uciw") WritePoolWorker(arg);
            else if (cmd == "stopw") StopPoolWorker(arg);
            else if (cmd == "maia") StartMaia(arg);
            else if (cmd == "maianet") Write("maia", "setoption name WeightsFile value " + Net(arg));
            else if (cmd == "maiauci") Write("maia", arg);
            else if (cmd == "winmin") WindowState = FormWindowState.Minimized;
            else if (cmd == "winmax") WindowState = (WindowState == FormWindowState.Maximized) ? FormWindowState.Normal : FormWindowState.Maximized;
            else if (cmd == "winclose") Close();
            else if (cmd == "theme") SetTheme(arg);
            else if (cmd == "lang") Lang.Save(Program.DataDir, arg.Trim());
            else if (cmd == "cc") FetchChessCom(arg);
            else if (cmd == "li") FetchLichess(arg);
            else if (cmd == "ai") FetchAi(arg);
            else if (cmd == "save") QueueSave(arg);
            else if (cmd == "savegame") QueueGameSave(arg);
            else if (cmd == "delgame") QueueGameDelete(arg);
        }
        catch (Exception ex)
        {
            string pref = (cmd == "save" || cmd == "savegame" || cmd == "delgame") ? "savefail "
                : cmd.StartsWith("maia") ? "maiaexit "
                : cmd == "enginew" ? "enginefailw " + arg.Trim() + " "
                : "enginefail ";
            Send(pref + ex.Message);
        }
    }

    // Обращения в интернет: открытые API chess.com и Lichess, только чтение и только по нику игрока.
    static readonly HttpClient http = MakeHttp();
    static HttpClient MakeHttp()
    {
        var c = new HttpClient(new HttpClientHandler { AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate });
        c.DefaultRequestHeaders.UserAgent.ParseAdd("ChessCoach/1.0");
        c.DefaultRequestHeaders.CacheControl = new System.Net.Http.Headers.CacheControlHeaderValue { NoCache = true };
        c.Timeout = TimeSpan.FromSeconds(40);
        return c;
    }
    async void FetchChessCom(string arg)
    {
        string id = arg.Substring(0, arg.IndexOf(' ')), path = arg.Substring(id.Length + 1), reply;
        try
        {
            if (!Regex.IsMatch(path, "^[A-Za-z0-9_-]{1,40}/games/(archives|\\d{4}/\\d{2})$")) throw new ArgumentException(Lang.T("неверный ник", "invalid username", "неправильний нік"));
            using (HttpResponseMessage r = await http.GetAsync("https://api.chess.com/pub/player/" + path.ToLowerInvariant()))
                reply = (int)r.StatusCode + " " + (r.IsSuccessStatusCode ? await r.Content.ReadAsStringAsync() : "");
        }
        catch (Exception ex) { reply = "0 " + ex.Message; }
        if (!IsDisposed) Send("cc " + id + " " + reply);
    }

    // Lichess: выгрузка партий игрока в NDJSON. Пропускаем только ник и нужные параметры.
    static readonly Regex liParam = new Regex("^(since|until|max)=\\d{1,15}\\z|^perfType=[A-Za-z,]{1,80}\\z|^(pgnInJson|clocks|opening)=(true|false)\\z|^evals=false\\z");
    async void FetchLichess(string arg)
    {
        string id = arg.Substring(0, arg.IndexOf(' ')), path = arg.Substring(id.Length + 1), reply;
        try
        {
            int q = path.IndexOf('?');
            string nick = q < 0 ? path : path.Substring(0, q), query = q < 0 ? "" : path.Substring(q + 1);
            if (!Regex.IsMatch(nick, "^[A-Za-z0-9_-]{2,30}\\z")) throw new ArgumentException(Lang.T("неверный ник", "invalid username", "неправильний нік"));
            foreach (string p in query.Split(new[] { '&' }, StringSplitOptions.RemoveEmptyEntries))
                if (!liParam.IsMatch(p)) throw new ArgumentException(Lang.T("неверный параметр запроса", "invalid request parameter", "неправильний параметр запиту"));
            using (var req = new HttpRequestMessage(HttpMethod.Get, "https://lichess.org/api/games/user/" + nick + (query.Length > 0 ? "?" + query : "")))
            {
                req.Headers.Accept.ParseAdd("application/x-ndjson");
                using (HttpResponseMessage r = await http.SendAsync(req))
                    reply = (int)r.StatusCode + " " + (r.IsSuccessStatusCode ? await r.Content.ReadAsStringAsync() : "");
            }
        }
        catch (Exception ex) { reply = "0 " + ex.Message; }
        if (!IsDisposed) Send("li " + id + " " + reply);
    }

    // Опциональный прокси для ИИ-тренера: разрешены только https:// и локальный http:// (localhost / 127.0.0.1).
    static bool IsAllowedAiUrl(Uri uri)
    {
        if (uri == null || !uri.IsAbsoluteUri) return false;
        if (uri.Scheme == "https") return true;
        if (uri.Scheme == "http")
        {
            string h = uri.Host.ToLowerInvariant();
            return h == "localhost" || h == "127.0.0.1";
        }
        return false;
    }
    async void FetchAi(string arg)
    {
        int i1 = arg.IndexOf(' ');
        if (i1 <= 0) return;
        string id = arg.Substring(0, i1);
        int i2 = arg.IndexOf(' ', i1 + 1);
        if (i2 <= i1) { if (!IsDisposed) Send("ai " + id + Lang.T(" 0 неверный запрос", " 0 invalid request", " 0 неправильний запит")); return; }
        string urlStr = arg.Substring(i1 + 1, i2 - i1 - 1);
        int i3 = arg.IndexOf(' ', i2 + 1);
        if (i3 <= i2) { if (!IsDisposed) Send("ai " + id + Lang.T(" 0 неверный запрос", " 0 invalid request", " 0 неправильний запит")); return; }
        string authB64 = arg.Substring(i2 + 1, i3 - i2 - 1);
        string bodyJson = arg.Substring(i3 + 1);
        string reply;
        try
        {
            Uri uri;
            if (!Uri.TryCreate(urlStr, UriKind.Absolute, out uri) || !IsAllowedAiUrl(uri))
                throw new ArgumentException(Lang.T("разрешены только https:// или http://localhost", "only https:// or http://localhost are allowed", "дозволено лише https:// або http://localhost"));
            using (var req = new HttpRequestMessage(HttpMethod.Post, uri))
            {
                req.Content = new StringContent(bodyJson, Encoding.UTF8, "application/json");
                if (authB64 != "-")
                {
                    string auth = Encoding.UTF8.GetString(Convert.FromBase64String(authB64));
                    if (!req.Headers.TryAddWithoutValidation("Authorization", auth))
                        throw new ArgumentException(Lang.T("неверный заголовок Authorization", "invalid Authorization header", "неправильний заголовок Authorization"));
                }
                using (HttpResponseMessage r = await http.SendAsync(req))
                    reply = (int)r.StatusCode + " " + await r.Content.ReadAsStringAsync();
            }
        }
        catch (Exception ex) { reply = "0 " + ex.Message; }
        if (!IsDisposed) Send("ai " + id + " " + reply);
    }

    static readonly Regex safeGameId = new Regex("^[A-Za-z0-9_-]{1,100}\\z");
    static bool LooksComplete(string s) { s = s.Trim(); return s.StartsWith("{") && s.EndsWith("}"); }

    const int InitialChunkMaxFiles = 12;
    const int InitialChunkMaxChars = 512 * 1024;

    void LoadAndSendInitialData()
    {
        if (Directory.Exists(gamesDir))
        {
            var chunk = new List<string>(InitialChunkMaxFiles);
            int chunkChars = 0;
            foreach (string f in Directory.GetFiles(gamesDir, "*.json"))
            {
                if (IsDisposed) return;
                string id = Path.GetFileNameWithoutExtension(f);
                if (!safeGameId.IsMatch(id)) continue;
                try
                {
                    string s = File.ReadAllText(f, Encoding.UTF8);
                    if (!LooksComplete(s)) continue;
                    string msg = "gamean " + id + " " + s;
                    chunk.Add(msg);
                    chunkChars += msg.Length;
                    if (chunk.Count >= InitialChunkMaxFiles || chunkChars >= InitialChunkMaxChars)
                    {
                        if (!PostChunkAndWait(chunk)) return;
                        chunk = new List<string>(InitialChunkMaxFiles);
                        chunkChars = 0;
                        Thread.Sleep(5);
                    }
                }
                catch { }
            }
            if (chunk.Count > 0 && !PostChunkAndWait(chunk)) return;
        }
        if (IsDisposed) return;
        PostRaw("data " + LoadData());
    }

    bool PostChunkAndWait(List<string> msgs)
    {
        if (IsDisposed || !IsHandleCreated) return false;
        using (var done = new ManualResetEventSlim(false))
        {
            bool sent = false;
            try
            {
                BeginInvoke((Action)delegate
                {
                    try
                    {
                        if (!IsDisposed)
                        {
                            foreach (string m in msgs) Send(m);
                            sent = true;
                        }
                    }
                    finally { try { done.Set(); } catch (ObjectDisposedException) { } }
                });
            }
            catch (InvalidOperationException) { return false; }
            while (!done.Wait(200))
            {
                if (IsDisposed) return false;
            }
            return sent;
        }
    }

    string LoadData()
    {
        foreach (string p in new[] { dataFile, dataFile + ".bak" })
            if (File.Exists(p)) { string s = File.ReadAllText(p, Encoding.UTF8); if (LooksComplete(s)) return s; }
        return "{}";
    }

    void QueueSave(string json)
    {
        lock (saveLock)
        {
            pendingJson = json;
            EnsureFlushLocked();
        }
    }

    void QueueGameSave(string arg)
    {
        int sp = arg.IndexOf(' ');
        if (sp <= 0) return;
        string id = arg.Substring(0, sp);
        string json = arg.Substring(sp + 1);
        if (!safeGameId.IsMatch(id) || !LooksComplete(json)) return;
        lock (saveLock)
        {
            pendingGames[id] = json;
            EnsureFlushLocked();
        }
    }

    void QueueGameDelete(string arg)
    {
        string id = arg.Trim();
        if (!safeGameId.IsMatch(id)) return;
        lock (saveLock)
        {
            pendingGames[id] = null;
            EnsureFlushLocked();
        }
    }

    void EnsureFlushLocked()
    {
        if (saving) return;
        saving = true;
        saveTask = Task.Run((Action)FlushSaves);
    }

    void FlushSaves()
    {
        while (true)
        {
            string json;
            List<KeyValuePair<string, string>> gameOps = null;
            lock (saveLock)
            {
                if (pendingJson == null && pendingGames.Count == 0) { saving = false; return; }
                json = pendingJson;
                pendingJson = null;
                if (pendingGames.Count > 0)
                {
                    gameOps = new List<KeyValuePair<string, string>>(pendingGames);
                    pendingGames.Clear();
                }
            }
            try
            {
                if (gameOps != null)
                {
                    Directory.CreateDirectory(gamesDir);
                    foreach (KeyValuePair<string, string> kv in gameOps)
                    {
                        string path = Path.Combine(gamesDir, kv.Key + ".json");
                        if (kv.Value == null)
                        {
                            if (File.Exists(path)) File.Delete(path);
                        }
                        else
                        {
                            string tmp = path + ".tmp";
                            File.WriteAllText(tmp, kv.Value, new UTF8Encoding(false));
                            if (File.Exists(path)) File.Replace(tmp, path, null); else File.Move(tmp, path);
                            // Только после записи на диск приложение уберёт этот разбор из data.json.
                            if (!IsDisposed) PostRaw("gamesaved " + kv.Key);
                        }
                    }
                }
                if (json != null)
                {
                    SaveData(json);
                    if (!IsDisposed) PostRaw("saved");
                }
            }
            catch (Exception ex)
            {
                LogError("save", ex.Message);
                if (!IsDisposed) PostRaw("savefail " + ex.Message);
            }
        }
    }

    void PostRaw(string s)
    {
        if (IsDisposed || !IsHandleCreated) return;
        try { BeginInvoke((Action)delegate { if (!IsDisposed) Send(s); }); }
        catch (InvalidOperationException) { }
    }

    void LogError(string tag, string text)
    {
        try
        {
            string logPath = Path.Combine(Program.DataDir, "last-error.log");
            string entry = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + " [" + tag + "]" + Environment.NewLine + text + Environment.NewLine;
            File.WriteAllText(logPath, entry, new UTF8Encoding(false));
        }
        catch { }
    }

    void SaveData(string json)
    {
        string tmp = dataFile + ".tmp";
        File.WriteAllText(tmp, json, new UTF8Encoding(false));
        if (File.Exists(dataFile)) File.Replace(tmp, dataFile, dataFile + ".bak"); else File.Move(tmp, dataFile);
    }

    string Net(string level)
    {
        if (!Regex.IsMatch(level, "^1[1-9]00$")) throw new ArgumentException(Lang.T("нет такого уровня Maia", "no such Maia level", "немає такого рівня Maia"));
        return Path.Combine(bin, "lc0", "maia-" + level + ".pb.gz");
    }

    // arg: "gpu 1500" или "cpu 1500". Температура 1.0 — вероятности ходов ровно те, на которых сеть обучена.
    void StartMaia(string arg)
    {
        string[] p = arg.Split(' ');
        StartEngineAsync("maia", Path.Combine(bin, "lc0", "lc0.exe"),
            "--backend=" + (p[0] == "gpu" ? "onnx-dml" : "onnx-cpu") + " --verbose-move-stats --policy-softmax-temp=1.0 --weights=\"" + Net(p[1]) + "\"", "maiauci ", "maiaexit", false, false);
    }

    static bool ValidWorkerId(string id)
    {
        int n;
        return int.TryParse(id, out n) && n >= 0 && n < 8;
    }

    void StartPoolWorker(string arg)
    {
        string id = arg.Trim();
        if (!ValidWorkerId(id)) throw new ArgumentException(Lang.T("неверный номер процесса движка", "invalid engine process number", "неправильний номер процесу рушія"));
        StartEngineAsync("sf" + id, Path.Combine(bin, "stockfish-19.exe"), "", "uciw " + id + " ", "exitw " + id, true, true);
    }

    void StopPoolWorker(string arg)
    {
        string id = arg.Trim();
        if (!ValidWorkerId(id)) return;
        StopEngine("sf" + id);
    }

    void WritePoolWorker(string arg)
    {
        int sp = arg.IndexOf(' ');
        if (sp <= 0) return;
        string id = arg.Substring(0, sp), line = arg.Substring(sp + 1);
        if (!ValidWorkerId(id)) return;
        Write("sf" + id, line);
    }

    // Запуск процесса вынесен в фоновый поток: если Defender сканирует новый exe, окно не подвисает.
    void StartEngineAsync(string tag, string exe, string args, string prefix, string exit, bool filterUci, bool bufferPoolInfo)
    {
        StopEngine(tag);
        int seq;
        startSeq.TryGetValue(tag, out seq);
        int epoch = stopAllEpoch;
        pendingStdin[tag] = new List<string>();
        Task ut = unpackTask;
        IntPtr job = jobHandle;

        Task.Run((Action)delegate
        {
            if (ut != null)
            {
                try { ut.Wait(); }
                catch (AggregateException aex)
                {
                    Exception ex = aex.InnerException ?? aex;
                    PostStartFailure(tag, seq, epoch, exit + " " + ex.Message);
                    return;
                }
            }

            Process p = null;
            try
            {
                p = new Process();
                p.StartInfo = new ProcessStartInfo(exe, args)
                { UseShellExecute = false, CreateNoWindow = true, RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true, WorkingDirectory = Path.GetDirectoryName(exe) };
                p.Start();
                if (job != IntPtr.Zero) try { AssignProcessToJobObject(job, p.Handle); } catch { }
                try { p.PriorityClass = ProcessPriorityClass.BelowNormal; } catch { }
            }
            catch (Exception ex)
            {
                if (p != null) { try { p.Dispose(); } catch { } }
                PostStartFailure(tag, seq, epoch, exit + " " + ex.Message);
                return;
            }

            if (IsDisposed || !IsHandleCreated)
            {
                KillProcess(p);
                return;
            }
            try
            {
                BeginInvoke((Action)delegate
                {
                    int curSeq;
                    startSeq.TryGetValue(tag, out curSeq);
                    if (IsDisposed || stopAllEpoch != epoch || curSeq != seq)
                    {
                        Task.Run((Action)delegate { KillProcess(p); });
                        return;
                    }
                    RegisterEngine(tag, p, prefix, exit, filterUci, bufferPoolInfo);
                });
            }
            catch (InvalidOperationException)
            {
                KillProcess(p);
            }
        });
    }

    void PostStartFailure(string tag, int seq, int epoch, string msg)
    {
        if (IsDisposed || !IsHandleCreated) return;
        try
        {
            BeginInvoke((Action)delegate
            {
                int curSeq;
                startSeq.TryGetValue(tag, out curSeq);
                if (IsDisposed || stopAllEpoch != epoch || curSeq != seq) return;
                pendingStdin.Remove(tag);
                Send(msg);
            });
        }
        catch (InvalidOperationException) { }
    }

    static bool ShouldForwardUci(string line)
    {
        if (!line.StartsWith("info ", StringComparison.Ordinal)) return true;
        if (line.IndexOf(" pv ", StringComparison.Ordinal) < 0) return false;
        if (line.IndexOf(" lowerbound ", StringComparison.Ordinal) >= 0) return false;
        if (line.IndexOf(" upperbound ", StringComparison.Ordinal) >= 0) return false;
        return true;
    }

    static int ParseMultiPv(string line)
    {
        Match m = MultiPvRegex.Match(line);
        int idx;
        if (m.Success && int.TryParse(m.Groups[1].Value, out idx)) return idx;
        return 1;
    }

    void RegisterEngine(string tag, Process p, string prefix, string exit, bool filterUci, bool bufferPoolInfo)
    {
        List<string> queued;
        pendingStdin.TryGetValue(tag, out queued);
        pendingStdin.Remove(tag);
        engines[tag] = p;
        var errLines = new Queue<string>();
        var errLock = new object();
        var errThread = new Thread((ThreadStart)delegate
        {
            string eline;
            while ((eline = p.StandardError.ReadLine()) != null)
            {
                if (eline.Trim().Length == 0) continue;
                lock (errLock)
                {
                    if (errLines.Count >= 15) errLines.Dequeue();
                    errLines.Enqueue(eline);
                }
            }
        });
        errThread.IsBackground = true; errThread.Start();
        var t = new Thread((ThreadStart)delegate
        {
            string line;
            Dictionary<int, string> latestInfo = bufferPoolInfo ? new Dictionary<int, string>() : null;
            while ((line = p.StandardOutput.ReadLine()) != null)
            {
                bool pass = filterUci ? ShouldForwardUci(line) : line.IndexOf(" currmove ", StringComparison.Ordinal) < 0;
                if (!pass) continue;
                if (bufferPoolInfo)
                {
                    if (line.StartsWith("info ", StringComparison.Ordinal))
                    {
                        latestInfo[ParseMultiPv(line)] = prefix + line;
                        continue;
                    }
                    if (line.StartsWith("bestmove", StringComparison.Ordinal))
                    {
                        var batch = new List<string>(latestInfo.Count + 1);
                        if (latestInfo.Count > 0)
                        {
                            var keys = new List<int>(latestInfo.Keys);
                            keys.Sort();
                            foreach (int k in keys) batch.Add(latestInfo[k]);
                            latestInfo.Clear();
                        }
                        batch.Add(prefix + line);
                        PostBatch(tag, p, batch);
                        continue;
                    }
                }
                Post(tag, p, prefix + line);
            }
            try { errThread.Join(200); } catch { }
            string lastErr = "";
            string allErr = "";
            lock (errLock)
            {
                if (errLines.Count > 0)
                {
                    string[] arr = errLines.ToArray();
                    lastErr = arr[arr.Length - 1];
                    allErr = string.Join(Environment.NewLine, arr);
                }
            }
            if (allErr.Length > 0) LogError(tag, allErr);
            Post(tag, p, lastErr.Length > 0 ? exit + " " + lastErr : exit);
        });
        t.IsBackground = true; t.Start();
        if (queued != null && queued.Count > 0)
        {
            try
            {
                foreach (string cmdLine in queued)
                {
                    if (p.HasExited) break;
                    p.StandardInput.WriteLine(cmdLine);
                }
                if (!p.HasExited) p.StandardInput.Flush();
            }
            catch { }
        }
    }

    static void KillProcess(Process p)
    {
        try { p.StandardInput.WriteLine("quit"); p.StandardInput.Close(); if (!p.WaitForExit(500)) p.Kill(); } catch { }
    }

    void Write(string tag, string line)
    {
        List<string> queued;
        if (pendingStdin.TryGetValue(tag, out queued)) { queued.Add(line); return; }
        Process p;
        if (!engines.TryGetValue(tag, out p) || p.HasExited) return;
        p.StandardInput.WriteLine(line); p.StandardInput.Flush();
    }

    void Post(string tag, Process from, string s)
    {
        if (IsDisposed || !IsHandleCreated) return;
        try { BeginInvoke((Action)delegate { Process p; if (!IsDisposed && engines.TryGetValue(tag, out p) && p == from) Send(s); }); }
        catch (InvalidOperationException) { }
    }

    void PostBatch(string tag, Process from, List<string> lines)
    {
        if (IsDisposed || !IsHandleCreated) return;
        try
        {
            BeginInvoke((Action)delegate
            {
                Process p;
                if (!IsDisposed && engines.TryGetValue(tag, out p) && p == from)
                    foreach (string s in lines) Send(s);
            });
        }
        catch (InvalidOperationException) { }
    }

    void StopEngine(string tag)
    {
        int seq;
        startSeq.TryGetValue(tag, out seq);
        startSeq[tag] = seq + 1;
        pendingStdin.Remove(tag);
        Process p;
        if (!engines.TryGetValue(tag, out p)) return;
        engines.Remove(tag);
        Task.Run((Action)delegate { KillProcess(p); });
    }

    void StopAllEngines()
    {
        stopAllEpoch++;
        pendingStdin.Clear();
        var list = new List<Process>(engines.Values);
        engines.Clear();
        foreach (Process p in list)
            try { p.StandardInput.WriteLine("quit"); p.StandardInput.Close(); } catch { }
        foreach (Process p in list)
            try { if (!p.WaitForExit(300)) p.Kill(); } catch { }
    }
}
