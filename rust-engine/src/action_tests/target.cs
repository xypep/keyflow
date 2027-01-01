// The program that the action test works on. It writes down what reaches it.
// Compiled by the test with the C# compiler that is part of Windows.
using System;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows.Forms;

class Target : Form, IMessageFilter
{
    static string log;
    TextBox box;

    static void Log(string line)
    {
        // Half an emoji must not stop us, nor the test that empties the file
        var data = new System.Text.UTF8Encoding(false, false).GetBytes(line.Replace("\r\n", "\\n") + "\n");
        for (int i = 0; ; i++)
            try { using (var f = new FileStream(log, FileMode.Append, FileAccess.Write, FileShare.ReadWrite)) f.Write(data, 0, data.Length); return; }
            catch (IOException) { if (i > 50) throw; System.Threading.Thread.Sleep(5); }
    }

    Target(string title, int x, int y, bool onTop)
    {
        Text = title;
        StartPosition = FormStartPosition.Manual;
        Bounds = new Rectangle(x, y, 520, 420);
        TopMost = onTop;
        var menu = new MenuStrip();
        var tools = new ToolStripMenuItem("Tools");
        tools.DropDownItems.Add("Do it").Click += delegate { Log("menu"); };
        menu.Items.Add(tools);
        box = new TextBox { Multiline = true, Bounds = new Rectangle(10, 40, 480, 80), Font = new Font("Segoe UI", 12) };
        box.TextChanged += delegate { Log("text " + box.Text); };
        var button = new Button { Text = "Press me", Bounds = new Rectangle(10, 130, 120, 30) };
        button.Click += delegate { Log("button"); };
        var check = new CheckBox { Text = "Tick me", Bounds = new Rectangle(150, 130, 120, 30) };
        check.CheckedChanged += delegate { Log("check " + check.Checked); };
        var label = new Label { Text = "Hello KeyFlow", Font = new Font("Segoe UI", 28), Bounds = new Rectangle(10, 170, 480, 60), BackColor = Color.White, ForeColor = Color.Black };
        // Left part plain for clicks, right part with a pattern that exists once
        var pad = new Panel { Bounds = new Rectangle(10, 240, 480, 120), BackColor = Color.LightGray };
        pad.Paint += delegate(object s, PaintEventArgs e) {
            var r = new Random(7);
            for (int i = 0; i < 6; i++) for (int j = 0; j < 4; j++)
                using (var b = new SolidBrush(Color.FromArgb(r.Next(256), r.Next(256), r.Next(256)))) e.Graphics.FillRectangle(b, 300 + i * 10, 20 + j * 10, 10, 10);
        };
        pad.MouseDown += delegate(object s, MouseEventArgs e) { Log("down " + e.Button + " " + e.X + "," + e.Y); };
        pad.MouseUp += delegate(object s, MouseEventArgs e) { Log("up " + e.Button); };
        pad.MouseDoubleClick += delegate(object s, MouseEventArgs e) { Log("double " + e.Button); };
        Controls.AddRange(new Control[] { box, button, check, label, pad, menu });
        MainMenuStrip = menu;
        Application.AddMessageFilter(this);
        Shown += delegate { Log("ready"); };
    }

    public bool PreFilterMessage(ref Message m)
    {
        long l = m.LParam.ToInt64(), w = m.WParam.ToInt64();
        if (m.Msg == 0x100 || m.Msg == 0x104) Log("key " + (Keys)w + " scan " + ((l >> 16) & 0xff));
        if (m.Msg == 0x101 || m.Msg == 0x105) Log("keyup " + (Keys)w);
        if (m.Msg == 0x20A) Log("wheel " + (short)((w >> 16) & 0xffff));
        return false;
    }

    protected override void WndProc(ref Message m)
    {
        // Sent by the test: put text into the box, select it all
        if (m.Msg == 0x8001) { box.Text = m.WParam.ToInt64() == 1 ? "Hello World" : ""; box.Focus(); box.SelectAll(); Log("prepared"); return; }
        base.WndProc(ref m);
    }

    [STAThread]
    static int Main(string[] args)
    {
        if (args.Length == 0) { File.WriteAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "started.txt"), ""); return 0; }
        switch (args[0])
        {
            case "--open": File.WriteAllText(args[1], args.Length > 2 ? args[2] : ""); return 0;
            case "--volume": return Volume();
            case "--rtf":
                var data = new DataObject();
                data.SetData(DataFormats.Rtf, @"{\rtf1 {\b bold}}");
                data.SetData(DataFormats.UnicodeText, "bold");
                Clipboard.SetDataObject(data, true);
                return 0;
        }
        log = args[1];
        Application.EnableVisualStyles();
        Application.Run(new Target(args[0], int.Parse(args[2]), int.Parse(args[3]), args[4] == "top"));
        return 0;
    }

    [ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IVolume
    {
        int a(); int b(); int c(); int d();
        int SetLevel(float level, ref Guid context);
        int e();
        int GetLevel(out float level);
        int f(); int g(); int h(); int i();
        int SetMute(int mute, ref Guid context);
        int GetMute(out int mute);
    }
    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IDevice { int Activate(ref Guid id, int context, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IDevices { int Enum(int flow, int mask, out IntPtr list); int GetDefault(int flow, int role, out IDevice device); }
    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
    class Devices { }

    // Exit code: volume in percent, plus 1000 if muted, 9999 without a device
    static int Volume()
    {
        IDevice device;
        if (((IDevices)new Devices()).GetDefault(0, 1, out device) != 0 || device == null) return 9999;
        var id = typeof(IVolume).GUID; object o;
        if (device.Activate(ref id, 1, IntPtr.Zero, out o) != 0) return 9999;
        float level; int mute;
        ((IVolume)o).GetLevel(out level); ((IVolume)o).GetMute(out mute);
        return (int)Math.Round(level * 100) + (mute != 0 ? 1000 : 0);
    }
}
