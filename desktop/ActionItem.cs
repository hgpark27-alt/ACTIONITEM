// Action Items PC 앱: 웹 앱을 독립 창으로 띄우고, 항상 위 고정 + 전역 단축키(Ctrl+Alt+Space) 제공
// .NET Framework 4.x(윈도우 기본 내장) + WebView2(엣지 엔진, 윈도우 기본 내장) 사용 → 설치 불필요, exe 1개
using System;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

static class Program
{
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr value);

    [STAThread]
    static void Main()
    {
        try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch { }   // 고해상도 화면에서 흐릿하지 않게
        if (Installer.InstallIfNeeded()) return;                            // 받은 파일을 실행하면 설치 후 설치본을 띄우고 끝
        AppDomain.CurrentDomain.AssemblyResolve += ResolveEmbedded;          // exe 안에 넣어둔 WebView2 DLL 사용
        if (!HasWebView2()) return;
        Runner.Run();
    }

    // 화면을 띄우는 Microsoft Edge WebView2 런타임이 없는 PC(옛 Windows 10 등): 받는 곳 안내
    static bool HasWebView2()
    {
        // 설치 기록(레지스트리)으로 확인. 로더 DLL을 꺼내기 전이라 WebView2 API는 쓰지 않음
        const string id = @"Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";
        foreach (string k in new[] { @"HKEY_LOCAL_MACHINE\SOFTWARE\WOW6432Node\" + id, @"HKEY_LOCAL_MACHINE\SOFTWARE\" + id, @"HKEY_CURRENT_USER\Software\" + id })
        {
            string v = Microsoft.Win32.Registry.GetValue(k, "pv", null) as string;
            if (!string.IsNullOrEmpty(v) && v != "0.0.0.0") return true;
        }
        if (MessageBox.Show("이 PC에 Microsoft Edge WebView2 런타임이 없어 화면을 띄울 수 없습니다.\n받는 페이지를 열까요? 설치한 뒤 Action Items를 다시 실행하세요.", "Action Items", MessageBoxButtons.YesNo, MessageBoxIcon.Warning) == DialogResult.Yes)
            System.Diagnostics.Process.Start("https://go.microsoft.com/fwlink/p/?LinkId=2124703");
        return false;
    }

    static Assembly ResolveEmbedded(object sender, ResolveEventArgs e)
    {
        string name = new AssemblyName(e.Name).Name + ".dll";
        using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
        {
            if (s == null) return null;
            byte[] b = new byte[s.Length];
            s.Read(b, 0, b.Length);
            return Assembly.Load(b);
        }
    }
}

// 설치: 이 exe 하나가 설치 파일 역할. 관리자 권한 없이 내 계정 폴더에 복사 + 바탕화면·시작 메뉴 바로가기
// 이미 설치돼 있으면 새 파일로 덮어씀(업데이트). 테스트 모드(폴더 인자)에서는 설치하지 않음
static class Installer
{
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool DeleteFile(string path);

    public static readonly string Dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "ActionItem");
    public static readonly string Exe = Path.Combine(Dir, "ActionItem.exe");

    public static bool InstallIfNeeded()
    {
        if (Environment.GetCommandLineArgs().Length > 1) return false;
        string me = Path.GetFullPath(Application.ExecutablePath);
        if (string.Equals(me, Path.GetFullPath(Exe), StringComparison.OrdinalIgnoreCase)) return false;
        try
        {
            bool first = !File.Exists(Exe);
            Directory.CreateDirectory(Dir);
            CloseInstalledApp();
            File.Copy(me, Exe, true);
            DeleteFile(Exe + ":Zone.Identifier");     // 인터넷에서 받은 표시 제거 → 설치본 실행 때 경고 반복 안 뜸
            Shortcut(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "Action Items.lnk"));
            Shortcut(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "Action Items.lnk"));
            using (Microsoft.Win32.RegistryKey k = Microsoft.Win32.Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run"))
            {
                if (k.GetValue("ActionItem") != null) k.SetValue("ActionItem", "\"" + Exe + "\"");   // 자동 실행을 켜 둔 경우 설치본으로
                else if (first && MessageBox.Show("Windows를 켤 때 Action Items를 자동으로 실행할까요?\n(나중에 톱니바퀴 메뉴에서 바꿀 수 있습니다)", "Action Items 설치", MessageBoxButtons.YesNo, MessageBoxIcon.Question) == DialogResult.Yes)
                    k.SetValue("ActionItem", "\"" + Exe + "\"");
            }
            System.Diagnostics.Process.Start(Exe);
            return true;
        }
        catch (Exception ex)
        {
            MessageBox.Show("설치하지 못해서 이 파일 그대로 실행합니다.\n\n" + ex.Message, "Action Items");
            return false;
        }
    }

    // 설치본이 켜져 있으면 닫아야 덮어쓸 수 있음
    static void CloseInstalledApp()
    {
        foreach (System.Diagnostics.Process p in System.Diagnostics.Process.GetProcessesByName("ActionItem"))
        {
            try
            {
                if (p.Id == System.Diagnostics.Process.GetCurrentProcess().Id) continue;
                if (!string.Equals(p.MainModule.FileName, Exe, StringComparison.OrdinalIgnoreCase)) continue;
                p.CloseMainWindow();
                if (!p.WaitForExit(3000)) { p.Kill(); p.WaitForExit(3000); }
            }
            catch { }
        }
    }

    static void Shortcut(string lnkPath)
    {
        Type t = Type.GetTypeFromProgID("WScript.Shell");
        object sh = Activator.CreateInstance(t);
        object lnk = t.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, sh, new object[] { lnkPath });
        Type lt = lnk.GetType();
        lt.InvokeMember("TargetPath", BindingFlags.SetProperty, null, lnk, new object[] { Exe });
        lt.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, lnk, new object[] { Dir });
        lt.InvokeMember("IconLocation", BindingFlags.SetProperty, null, lnk, new object[] { Exe + ",0" });
        lt.InvokeMember("Description", BindingFlags.SetProperty, null, lnk, new object[] { "Action Items" });
        lt.InvokeMember("Save", BindingFlags.InvokeMethod, null, lnk, null);
    }
}

// 할 일 후보 작은 창: 항상 위, 앞 창보다 오른쪽 아래로 30px씩 겹쳐 쌓임, 나타날 때 하던 일의 포커스는 뺏지 않음
class CandForm : Form
{
    public static CoreWebView2Environment Env;
    public static string TestFolder;
    static readonly System.Collections.Generic.List<CandForm> open = new System.Collections.Generic.List<CandForm>();

    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hWnd);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();

    readonly string id;
    readonly WebView2 web;

    public static void Open(string id, Uri url, uint dpi)
    {
        CandForm f = open.Find(x => x.id == id);
        if (f != null) { f.Activate(); SetForegroundWindow(f.Handle); return; }
        f = new CandForm(id, url, dpi);
        open.Add(f);
        f.Show();
    }

    CandForm(string id, Uri url, uint dpi)
    {
        this.id = id;
        double s = (dpi > 0 ? dpi : 96) / 96.0;
        Text = "할 일 후보";
        FormBorderStyle = FormBorderStyle.FixedToolWindow;
        MaximizeBox = MinimizeBox = false;
        ShowInTaskbar = false;
        BackColor = Color.White;
        StartPosition = FormStartPosition.Manual;
        ClientSize = new Size((int)(360 * s), (int)(170 * s));
        Rectangle work = Screen.PrimaryScreen.WorkingArea;
        int step = (int)(30 * s);
        Point p = new Point(work.Left + (work.Width - Width) / 2 - (int)(120 * s), work.Top + (int)(120 * s));
        if (open.Count > 0) p = new Point(open[open.Count - 1].Left + step, open[open.Count - 1].Top + step);
        if (p.X + Width > work.Right || p.Y + Height > work.Bottom) p = new Point(work.Left + (work.Width - Width) / 2 - (int)(120 * s), work.Top + (int)(120 * s));
        Location = p;

        web = new WebView2();
        web.DefaultBackgroundColor = Color.White;
        web.Dock = DockStyle.Fill;
        Controls.Add(web);
        Load += async (o, e) =>
        {
            try
            {
                await web.EnsureCoreWebView2Async(Env);
                if (TestFolder != null) web.CoreWebView2.SetVirtualHostNameToFolderMapping("actionitem.local", TestFolder, CoreWebView2HostResourceAccessKind.Allow);
                web.CoreWebView2.WebMessageReceived += OnMessage;
                web.Source = url;
            }
            catch (Exception ex) { MessageBox.Show("후보 창을 열지 못했습니다.\n\n" + ex.Message, "Action Items"); Close(); }
        };
        Activated += (o, e) => web.Focus();   // 창을 누르면 바로 Y·N 키가 먹게
    }

    // 항상 위는 창을 만들 때부터 (TopMost 속성을 쓰면 나타날 때 포커스를 뺏음)
    protected override bool ShowWithoutActivation { get { return true; } }
    protected override CreateParams CreateParams { get { CreateParams c = base.CreateParams; c.ExStyle |= 0x8; return c; } }   // WS_EX_TOPMOST

    void OnMessage(object sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        string msg;
        try { msg = e.TryGetWebMessageAsString(); } catch { return; }
        if (msg == "close") { byWeb = true; Close(); }
        else if (msg.StartsWith("mail:")) OpenMail(msg.Substring(5));
    }

    // 원본 메일을 Outlook에서 열기 (EntryID는 16진수 글자만 허용)
    static void OpenMail(string entryId)
    {
        if (!System.Text.RegularExpressions.Regex.IsMatch(entryId, "^[0-9A-Fa-f]+$")) return;
        try { System.Diagnostics.Process.Start("outlook.exe", "/select \"outlook:" + entryId + "\""); }
        catch (Exception ex) { MessageBox.Show("Outlook을 열지 못했습니다.\n\n" + ex.Message, "Action Items"); }
    }

    // 닫으면 남은 창 중 맨 위 창으로 포커스
    bool wasActive;
    // 사용자가 X로 닫으면 바로 닫지 않고 웹에 알려 기록으로 옮긴 뒤 닫음 (응답 없으면 3초 뒤 그냥 닫음)
    bool byWeb;
    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        if (e.CloseReason == CloseReason.UserClosing && !byWeb && web.CoreWebView2 != null)
        {
            e.Cancel = true;
            byWeb = true;
            try { web.CoreWebView2.PostWebMessageAsString("dismiss"); } catch { }
            Timer t = new Timer { Interval = 3000 };
            t.Tick += (o, a) => { t.Dispose(); if (!IsDisposed) Close(); };
            t.Start();
            return;
        }
        wasActive = GetForegroundWindow() == Handle;
        base.OnFormClosing(e);
    }
    protected override void OnFormClosed(FormClosedEventArgs e)
    {
        open.Remove(this);
        base.OnFormClosed(e);
        if (wasActive && open.Count > 0)
        {
            CandForm next = open[open.Count - 1];
            next.BeginInvoke((Action)(() => { next.Activate(); SetForegroundWindow(next.Handle); }));   // 닫힌 창이 다 없어진 뒤에 (먼저 하면 Windows가 덮어씀)
        }
    }
}

static class Runner
{
    public static void Run()
    {
        Application.EnableVisualStyles();
        Application.Run(new MainForm());
    }
}

class MainForm : Form
{
    const string Url = "https://hgpark27-alt.github.io/ACTIONITEM/";
    const int WM_HOTKEY = 0x0312;

    [DllImport("user32.dll")] static extern bool RegisterHotKey(IntPtr hWnd, int id, uint mods, uint vk);
    [DllImport("user32.dll")] static extern bool UnregisterHotKey(IntPtr hWnd, int id);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hWnd);
    [DllImport("user32.dll")] static extern uint GetDpiForWindow(IntPtr hWnd);

    readonly string dataDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "ActionItem");
    readonly string stateFile;
    readonly WebView2 web;
    bool noteOpen;      // 노트 열림 = 창 왼쪽에 노트 칸이 보임
    int animWebW;       // 여닫는 동안: 웹 화면 폭을 고정하고 창 오른쪽에 붙여 둠 (다시 그리기 없음)
    Timer anim;

    public MainForm()
    {
        stateFile = Path.Combine(dataDir, "window.txt");
        Text = "Action Items";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor = Color.FromArgb(251, 250, 247);
        MinimumSize = new Size(320, 300);
        StartPosition = FormStartPosition.Manual;
        LoadState();

        web = new WebView2();
        web.DefaultBackgroundColor = BackColor;
        Controls.Add(web);
        LayoutWeb();
        Load += async (s, e) => await InitWeb();
    }

    async Task InitWeb()
    {
        try
        {
            string bin = Path.Combine(dataDir, "bin");
            Directory.CreateDirectory(bin);
            ExtractLoader(Path.Combine(bin, "WebView2Loader.dll"));
            CoreWebView2Environment.SetLoaderDllFolderPath(bin);
            CoreWebView2Environment env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(dataDir, "webview"));
            await web.EnsureCoreWebView2Async(env);
            web.CoreWebView2.WebMessageReceived += OnWebMessage;
            web.CoreWebView2.NewWindowRequested += OnNewWindow;
            // 노트 서랍 방식·후보 작은 창 지원 알림. 메일 작성은 이 PC에 mail.on 파일이 있을 때만 (배포판은 보고서 복사)
            bool mail = File.Exists(Path.Combine(dataDir, "mail.on"));
            await web.CoreWebView2.AddScriptToExecuteOnDocumentCreatedAsync("window.__aiStrip = 1; window.__aiPopup = 1;" + (mail ? " window.__aiMail = 1;" : ""));
            CandForm.Env = env;
            // 테스트용: 실행 인자로 폴더를 주면 온라인 대신 그 폴더의 화면을 띄움
            string[] args = Environment.GetCommandLineArgs();
            if (args.Length > 1 && Directory.Exists(args[1]))
            {
                CandForm.TestFolder = args[1];
                web.CoreWebView2.SetVirtualHostNameToFolderMapping("actionitem.local", args[1], CoreWebView2HostResourceAccessKind.Allow);
                Text = "Action Items (테스트)";
                web.Source = new Uri("https://actionitem.local/index.html");
            }
            else web.Source = new Uri(Url);
        }
        catch (Exception ex)
        {
            MessageBox.Show("화면 엔진(WebView2)을 시작하지 못했습니다.\n\n" + ex.Message, "Action Items");
        }
    }

    static void ExtractLoader(string path)
    {
        using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream("WebView2Loader.dll"))
        {
            if (File.Exists(path) && new FileInfo(path).Length == s.Length) return;
            using (FileStream f = File.Create(path)) s.CopyTo(f);
        }
    }

    // "메일 작성": 첫 줄 = 오늘(2026-12-23), 나머지 = 보고 목록 HTML → report-mail.ps1이 지난 보고 메일에 전체 회신 초안을 띄움 (보내지 않음)
    void ReportMail(string data)
    {
        int nl = data.IndexOf('\n');
        if (nl < 0) return;
        string day = data.Substring(0, nl);
        if (!System.Text.RegularExpressions.Regex.IsMatch(day, @"^\d{4}-\d{2}-\d{2}$")) return;
        try
        {
            Directory.CreateDirectory(dataDir);
            string ps = Path.Combine(dataDir, "report-mail.ps1");
            using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream("report-mail.ps1"))
            using (FileStream f = File.Create(ps)) s.CopyTo(f);
            string htm = Path.Combine(Path.GetTempPath(), "ai-report-" + DateTime.Now.Ticks + ".htm");
            File.WriteAllText(htm, data.Substring(nl + 1), new System.Text.UTF8Encoding(false));
            System.Diagnostics.ProcessStartInfo p = new System.Diagnostics.ProcessStartInfo("powershell.exe",
                "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File \"" + ps + "\" -Html \"" + htm + "\" -Date " + day);
            p.UseShellExecute = false; p.CreateNoWindow = true;
            System.Diagnostics.Process.Start(p);
        }
        catch (Exception ex) { MessageBox.Show("메일 초안을 만들지 못했습니다.\n\n" + ex.Message, "Action Items"); }
    }

    // 웹 화면의 [고정] 버튼 ↔ 실제 창 "항상 위"
    void OnWebMessage(object sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        string msg;
        try { msg = e.TryGetWebMessageAsString(); } catch { return; }
        if (msg == "togglePin") { TopMost = !TopMost; SaveState(); }
        if (msg == "autostart:on") SetAutostart(true);
        if (msg == "autostart:off") SetAutostart(false);
        if (msg == "note:open") SetNote(true);
        if (msg == "note:close") SetNote(false);
        if (msg.StartsWith("report:")) ReportMail(msg.Substring(7));
        SendPinState();
    }

    // 웹이 window.open("popup.html?id=..") → 후보 작은 창 (이미 떠 있으면 앞으로)
    void OnNewWindow(object sender, CoreWebView2NewWindowRequestedEventArgs e)
    {
        Uri u;
        if (!Uri.TryCreate(e.Uri, UriKind.Absolute, out u) || !u.AbsolutePath.EndsWith("/popup.html")) return;
        e.Handled = true;
        string id = null;
        foreach (string kv in u.Query.TrimStart('?').Split('&'))
            if (kv.StartsWith("id=")) id = Uri.UnescapeDataString(kv.Substring(3));
        if (!string.IsNullOrEmpty(id)) CandForm.Open(id, u, GetDpiForWindow(Handle));
    }

    void SendPinState()
    {
        web.CoreWebView2.PostWebMessageAsJson("{\"pinned\":" + (TopMost ? "true" : "false") +
            ",\"autostart\":" + (GetAutostart() ? "true" : "false") + "}");
    }

    // 노트: 웹 화면은 항상 창보다 노트 폭만큼 넓게(왼쪽은 창 밖에 숨김) 그려 둠.
    // 노트를 열면 창 왼쪽 끝만 부드럽게 늘어나며 이미 그려진 노트가 드러남 → 화면 크기가 안 바뀌어 깜빡임 없음
    const int NoteCss = 316;   // style.css의 노트 칸 폭과 같은 값
    int Strip() { return (int)Math.Round(NoteCss * GetDpiForWindow(Handle) / 96.0); }
    void LayoutWeb()
    {
        if (web == null || !IsHandleCreated) return;
        Size c = ClientSize;
        if (animWebW > 0) web.SetBounds(c.Width - animWebW, 0, animWebW, c.Height);
        else { int hid = noteOpen ? 0 : Strip(); web.SetBounds(-hid, 0, c.Width + hid, c.Height); }
    }
    protected override void OnResize(EventArgs e) { base.OnResize(e); LayoutWeb(); }

    void SetNote(bool open)
    {
        if (open == noteOpen) return;
        if (anim != null) { anim.Stop(); animWebW = 0; }
        if (WindowState != FormWindowState.Normal) { noteOpen = open; LayoutWeb(); SaveState(); return; }
        int st = Strip();
        Rectangle from = Bounds, to, work = Screen.FromControl(this).WorkingArea;
        if (open)
        {
            int w = Math.Min(from.Width + st, work.Width);
            int x = Math.Max(work.Left, from.Right - w);
            if (x + w > work.Right) x = work.Right - w;
            to = new Rectangle(x, from.Y, w, from.Height);
        }
        else
        {
            int w = Math.Max(MinimumSize.Width, from.Width - st);
            to = new Rectangle(from.Right - w, from.Y, w, from.Height);
        }
        animWebW = web.Width;
        noteOpen = open;
        DateTime t0 = DateTime.Now;
        anim = new Timer();
        anim.Interval = 10;
        anim.Tick += (o, ev) =>
        {
            double p = Math.Min(1, (DateTime.Now - t0).TotalMilliseconds / 160.0);
            double k = 1 - Math.Pow(1 - p, 3);   // 처음 빠르게, 끝에 부드럽게
            Bounds = new Rectangle(from.X + (int)Math.Round((to.X - from.X) * k), from.Y,
                from.Width + (int)Math.Round((to.Width - from.Width) * k), from.Height);
            if (p >= 1) { ((Timer)o).Stop(); animWebW = 0; LayoutWeb(); SaveState(); }
        };
        anim.Start();
    }

    // Windows 시작 시 자동 실행: 현재 사용자 레지스트리 Run 항목
    const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
    static bool GetAutostart()
    {
        using (Microsoft.Win32.RegistryKey k = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(RunKey))
            return k != null && k.GetValue("ActionItem") != null;
    }
    static void SetAutostart(bool on)
    {
        using (Microsoft.Win32.RegistryKey k = Microsoft.Win32.Registry.CurrentUser.CreateSubKey(RunKey))
        {
            if (on) k.SetValue("ActionItem", "\"" + Application.ExecutablePath + "\"");
            else k.DeleteValue("ActionItem", false);
        }
    }

    // Ctrl+Alt+Space: 창 불러오기 / 내리기
    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        RegisterHotKey(Handle, 1, 0x0001 | 0x0002 | 0x4000, 0x20);   // ALT | CTRL | NOREPEAT, SPACE
        LayoutWeb();
    }

    protected override void WndProc(ref Message m)
    {
        if (m.Msg == WM_HOTKEY)
        {
            if (WindowState == FormWindowState.Minimized || Form.ActiveForm != this)
            {
                if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
                Activate();
                SetForegroundWindow(Handle);
                web.Focus();
                if (web.CoreWebView2 != null) web.CoreWebView2.PostWebMessageAsString("focus");
            }
            else WindowState = FormWindowState.Minimized;
        }
        base.WndProc(ref m);
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        SaveState();
        UnregisterHotKey(Handle, 1);
        base.OnFormClosing(e);
    }

    // 창 위치·크기·고정 상태 기억
    void LoadState()
    {
        Rectangle work = Screen.PrimaryScreen.WorkingArea;
        Rectangle r = new Rectangle(work.Right - 440, work.Top + 40, 420, Math.Min(760, work.Height - 80));
        try
        {
            string[] p = File.ReadAllText(stateFile).Split(',');
            Rectangle saved = new Rectangle(int.Parse(p[0]), int.Parse(p[1]), int.Parse(p[2]), int.Parse(p[3]));
            foreach (Screen sc in Screen.AllScreens)
                if (sc.WorkingArea.IntersectsWith(saved)) { r = saved; break; }
            TopMost = p[4] == "1";
            noteOpen = p.Length > 5 && p[5] != "0" && r == saved;
        }
        catch { }
        Bounds = r;
    }

    void SaveState()
    {
        try
        {
            Directory.CreateDirectory(dataDir);
            Rectangle b = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
            File.WriteAllText(stateFile, b.X + "," + b.Y + "," + b.Width + "," + b.Height + "," + (TopMost ? "1" : "0") + "," + (noteOpen ? "1" : "0"));
        }
        catch { }
    }
}
