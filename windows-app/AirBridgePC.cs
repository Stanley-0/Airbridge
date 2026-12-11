// AirBridge PC — Native Windows Desktop Application (C# / .NET Framework 4.x WinForms)
// Compiles directly with Windows built-in csc.exe into AirBridgePC.exe — zero external dependencies.

using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using System.Diagnostics;

namespace AirBridgePC
{
    public static class QrEncoder
    {
        private static readonly byte[] Exp = new byte[512];
        private static readonly byte[] Log = new byte[256];

        static QrEncoder()
        {
            int x = 1;
            for (int i = 0; i < 255; i++)
            {
                Exp[i] = (byte)x;
                Log[x] = (byte)i;
                x <<= 1;
                if ((x & 0x100) != 0) x ^= 0x11d;
            }
            for (int i = 255; i < 512; i++) Exp[i] = Exp[i - 255];
        }

        private static byte[] RsGenPoly(int ecCount)
        {
            byte[] poly = new byte[] { 1 };
            for (int i = 0; i < ecCount; i++)
            {
                byte[] next = new byte[poly.Length + 1];
                for (int j = 0; j < poly.Length; j++)
                {
                    next[j] ^= poly[j];
                    if (poly[j] != 0)
                        next[j + 1] ^= Exp[Log[poly[j]] + i];
                }
                poly = next;
            }
            return poly;
        }

        private static byte[] RsRemainder(byte[] data, int ecCount)
        {
            byte[] gen = RsGenPoly(ecCount);
            byte[] res = new byte[data.Length + ecCount];
            Array.Copy(data, res, data.Length);
            for (int i = 0; i < data.Length; i++)
            {
                byte factor = res[i];
                if (factor != 0)
                {
                    for (int j = 0; j < gen.Length; j++)
                    {
                        if (gen[j] != 0)
                            res[i + j] ^= Exp[Log[gen[j]] + Log[factor]];
                    }
                }
            }
            byte[] ec = new byte[ecCount];
            Array.Copy(res, data.Length, ec, 0, ecCount);
            return ec;
        }

        private static void PushBits(List<int> target, int val, int len)
        {
            for (int i = len - 1; i >= 0; i--)
                target.Add((val >> i) & 1);
        }

        public static Bitmap Render(string text, int pixelSize)
        {
            byte[] bytes = Encoding.UTF8.GetBytes(text);
            int size = 33, dataCap = 80, ecCount = 20, alignPos = 26;
            if (bytes.Length <= 32) { size = 25; dataCap = 34; ecCount = 10; alignPos = 18; }
            else if (bytes.Length <= 53) { size = 29; dataCap = 55; ecCount = 15; alignPos = 22; }

            var bits = new List<int>();
            PushBits(bits, 4, 4);
            PushBits(bits, Math.Min(bytes.Length, 78), 8);
            int maxBytes = Math.Min(bytes.Length, 78);
            for (int i = 0; i < maxBytes; i++) PushBits(bits, bytes[i], 8);
            for (int i = 0; i < 4 && bits.Count < dataCap * 8; i++) bits.Add(0);
            while (bits.Count % 8 != 0) bits.Add(0);

            var dataCw = new List<byte>();
            for (int i = 0; i < bits.Count; i += 8)
            {
                int v = 0;
                for (int j = 0; j < 8; j++) v = (v << 1) | bits[i + j];
                dataCw.Add((byte)v);
            }
            int padIdx = 0;
            while (dataCw.Count < dataCap)
                dataCw.Add((byte)(padIdx++ % 2 == 0 ? 0xEC : 0x11));

            byte[] ecCw = RsRemainder(dataCw.ToArray(), ecCount);
            var allBits = new List<int>();
            foreach (byte cw in dataCw) PushBits(allBits, cw, 8);
            foreach (byte cw in ecCw) PushBits(allBits, cw, 8);
            for (int i = 0; i < 7; i++) allBits.Add(0);

            int[,] grid = new int[size, size];
            bool[,] reserved = new bool[size, size];

            Action<int, int, bool, bool> setMod = (r, c, v, res) =>
            {
                grid[r, c] = v ? 1 : 0;
                if (res) reserved[r, c] = true;
            };

            Action<int, int> placeFinder = (r0, c0) =>
            {
                for (int dr = -1; dr <= 7; dr++)
                {
                    for (int dc = -1; dc <= 7; dc++)
                    {
                        int r = r0 + dr, c = c0 + dc;
                        if (r < 0 || r >= size || c < 0 || c >= size) continue;
                        bool inBox = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
                        bool dark = inBox && (dr == 0 || dr == 6 || dc == 0 || dc == 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
                        setMod(r, c, dark, true);
                    }
                }
            };

            placeFinder(0, 0);
            placeFinder(0, size - 7);
            placeFinder(size - 7, 0);

            for (int dr = -2; dr <= 2; dr++)
                for (int dc = -2; dc <= 2; dc++)
                    setMod(alignPos + dr, alignPos + dc, Math.Max(Math.Abs(dr), Math.Abs(dc)) != 1, true);

            for (int i = 8; i < size - 8; i++)
            {
                setMod(6, i, i % 2 == 0, true);
                setMod(i, 6, i % 2 == 0, true);
            }
            setMod(size - 8, 8, true, true);

            for (int i = 0; i < 9; i++)
            {
                if (i != 6) { reserved[8, i] = true; reserved[i, 8] = true; }
            }
            for (int i = 0; i < 8; i++)
            {
                reserved[8, size - 1 - i] = true;
                if (i < 7) reserved[size - 1 - i, 8] = true;
            }

            int bitIdx = 0, dir = -1;
            for (int col = size - 1; col > 0; col -= 2)
            {
                if (col == 6) col--;
                for (int step = 0; step < size; step++)
                {
                    int r = dir == -1 ? size - 1 - step : step;
                    for (int d = 0; d < 2; d++)
                    {
                        int c = col - d;
                        if (!reserved[r, c])
                        {
                            int b = bitIdx < allBits.Count ? allBits[bitIdx++] : 0;
                            grid[r, c] = ((r + c) % 2 == 0) ? (b ^ 1) : b;
                        }
                    }
                }
                dir = -dir;
            }

            const int fmt = 0x77c4;
            for (int i = 0; i < 15; i++)
            {
                int bit = (fmt >> i) & 1;
                if (i < 6) grid[i, 8] = bit;
                else if (i < 8) grid[i + 1, 8] = bit;
                else if (i == 8) grid[8, 7] = bit;
                else grid[8, 14 - i] = bit;

                if (i < 8) grid[8, size - 1 - i] = bit;
                else grid[size - 15 + i, 8] = bit;
            }

            int quiet = 2;
            int totalModules = size + quiet * 2;
            int scale = Math.Max(4, pixelSize / totalModules);
            int bmpSize = totalModules * scale;
            Bitmap bmp = new Bitmap(bmpSize, bmpSize);
            using (Graphics g = Graphics.FromImage(bmp))
            {
                g.Clear(Color.White);
                using (Brush darkBrush = new SolidBrush(Color.FromArgb(15, 23, 42)))
                {
                    for (int r = 0; r < size; r++)
                    {
                        for (int c = 0; c < size; c++)
                        {
                            if (grid[r, c] == 1)
                                g.FillRectangle(darkBrush, (c + quiet) * scale, (r + quiet) * scale, scale, scale);
                        }
                    }
                }
            }
            return bmp;
        }
    }

    public class MainForm : Form
    {
        private string _saveFolder;
        private string _outboxFolder;
        private int _port = 8787;
        private TcpListener _listener;
        private volatile bool _running = true;
        private readonly List<string> _notes = new List<string>();
        private readonly object _notesLock = new object();

        private ComboBox _ipSelector;
        private PictureBox _qrBox;
        private Label _urlLabel;
        private Label _folderLabel;
        private ListView _receivedList;
        private ListView _sentList;
        private TextBox _notesBox;
        private Label _statusBar;
        private NotifyIcon _trayIcon;

        public MainForm()
        {
            string downloads = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads");
            _saveFolder = Path.Combine(downloads, "AirBridge Transfers");
            _outboxFolder = Path.Combine(_saveFolder, "To iPhone");
            Directory.CreateDirectory(_saveFolder);
            Directory.CreateDirectory(_outboxFolder);

            Text = "AirBridge PC — iPhone & Windows File Transfer";
            Size = new Size(1020, 730);
            MinimumSize = new Size(900, 690);
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.FromArgb(244, 246, 249);
            Font = new Font("Segoe UI", 9.5f);
            AllowDrop = true;
            DragEnter += OnDragEnter;
            DragDrop += OnDragDrop;

            BuildUi();
            StartServer();
            RefreshLists();
        }

        private void BuildUi()
        {
            // Top Header
            Panel header = new Panel
            {
                Dock = DockStyle.Top,
                Height = 62,
                BackColor = Color.White,
                Padding = new Padding(20, 12, 20, 12)
            };
            header.Paint += (s, e) =>
            {
                using (Pen p = new Pen(Color.FromArgb(226, 232, 240)))
                    e.Graphics.DrawLine(p, 0, header.Height - 1, header.Width, header.Height - 1);
            };

            Label title = new Label
            {
                Text = "AirBridge PC",
                Font = new Font("Segoe UI Semibold", 14f),
                ForeColor = Color.FromArgb(15, 23, 42),
                AutoSize = true,
                Location = new Point(20, 10)
            };
            Label subtitle = new Label
            {
                Text = "Two-way wireless transfer between your iPhone and Windows PC over local Wi-Fi",
                Font = new Font("Segoe UI", 8.5f),
                ForeColor = Color.FromArgb(71, 85, 105),
                AutoSize = true,
                Location = new Point(21, 36)
            };

            Button sendBtn = new Button
            {
                Text = "Send Files to iPhone",
                BackColor = Color.FromArgb(0, 103, 192),
                ForeColor = Color.White,
                FlatStyle = FlatStyle.Flat,
                Font = new Font("Segoe UI Semibold", 9.5f),
                Size = new Size(165, 36),
                Anchor = AnchorStyles.Top | AnchorStyles.Right,
                Cursor = Cursors.Hand
            };
            sendBtn.FlatAppearance.BorderSize = 0;
            sendBtn.Click += (s, e) => PickFilesToSend();
            header.Resize += (s, e) => { sendBtn.Left = Math.Max(420, header.ClientSize.Width - sendBtn.Width - 20); };
            sendBtn.Location = new Point(820, 13);

            header.Controls.Add(title);
            header.Controls.Add(subtitle);
            header.Controls.Add(sendBtn);

            // Bottom Status Bar
            Panel footer = new Panel
            {
                Dock = DockStyle.Bottom,
                Height = 32,
                BackColor = Color.White
            };
            footer.Paint += (s, e) =>
            {
                using (Pen p = new Pen(Color.FromArgb(226, 232, 240)))
                    e.Graphics.DrawLine(p, 0, 0, footer.Width, 0);
            };
            _statusBar = new Label
            {
                Text = "Starting local receiver...",
                ForeColor = Color.FromArgb(71, 85, 105),
                Font = new Font("Segoe UI", 8.5f),
                Dock = DockStyle.Fill,
                TextAlign = ContentAlignment.MiddleLeft,
                Padding = new Padding(16, 0, 16, 0)
            };
            footer.Controls.Add(_statusBar);

            // Main Split Container
            TableLayoutPanel mainGrid = new TableLayoutPanel
            {
                Dock = DockStyle.Fill,
                ColumnCount = 2,
                RowCount = 1,
                Padding = new Padding(18),
                BackColor = Color.FromArgb(244, 246, 249)
            };
            mainGrid.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 320));
            mainGrid.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));

            // Left Pairing & Folder Panel
            Panel leftCard = new Panel
            {
                Dock = DockStyle.Fill,
                BackColor = Color.White,
                Padding = new Padding(18),
                Margin = new Padding(0, 0, 14, 0)
            };
            leftCard.Paint += DrawCardBorder;

            Label pairTitle = new Label
            {
                Text = "Scan with iPhone Camera",
                Font = new Font("Segoe UI Semibold", 11f),
                ForeColor = Color.FromArgb(15, 23, 42),
                Dock = DockStyle.Top,
                Height = 24
            };
            Label pairSub = new Label
            {
                Text = "Make sure your iPhone is on the same Wi-Fi network.",
                Font = new Font("Segoe UI", 8.5f),
                ForeColor = Color.FromArgb(71, 85, 105),
                Dock = DockStyle.Top,
                Height = 22
            };

            _qrBox = new PictureBox
            {
                Size = new Size(188, 188),
                SizeMode = PictureBoxSizeMode.CenterImage,
                Location = new Point(66, 58)
            };

            _urlLabel = new Label
            {
                Text = "http://...",
                Font = new Font("Consolas", 9.5f, FontStyle.Bold),
                ForeColor = Color.FromArgb(0, 103, 192),
                BackColor = Color.FromArgb(239, 246, 255),
                TextAlign = ContentAlignment.MiddleCenter,
                Location = new Point(18, 252),
                Size = new Size(284, 32)
            };

            _ipSelector = new ComboBox
            {
                DropDownStyle = ComboBoxStyle.DropDownList,
                Location = new Point(18, 290),
                Size = new Size(284, 28)
            };
            _ipSelector.SelectedIndexChanged += (s, e) => UpdateQrDisplay();

            _folderLabel = new Label
            {
                Text = "Save folder: " + _saveFolder,
                Font = new Font("Segoe UI", 8.5f),
                ForeColor = Color.FromArgb(71, 85, 105),
                Location = new Point(18, 324),
                Size = new Size(284, 36)
            };

            Button openFolderBtn = new Button
            {
                Text = "Open Folder",
                Location = new Point(18, 366),
                Size = new Size(138, 32),
                FlatStyle = FlatStyle.Flat,
                BackColor = Color.FromArgb(241, 245, 249),
                Cursor = Cursors.Hand
            };
            openFolderBtn.FlatAppearance.BorderColor = Color.FromArgb(203, 213, 225);
            openFolderBtn.Click += (s, e) => { try { Process.Start(new ProcessStartInfo("explorer.exe", "\"" + _saveFolder + "\"") { UseShellExecute = true }); } catch { } };

            Button changeFolderBtn = new Button
            {
                Text = "Change Folder",
                Location = new Point(164, 366),
                Size = new Size(138, 32),
                FlatStyle = FlatStyle.Flat,
                BackColor = Color.FromArgb(241, 245, 249),
                Cursor = Cursors.Hand
            };
            changeFolderBtn.FlatAppearance.BorderColor = Color.FromArgb(203, 213, 225);
            changeFolderBtn.Click += (s, e) => ChangeSaveFolder();

            Label notesTitle = new Label
            {
                Text = "Notes from iPhone",
                Font = new Font("Segoe UI Semibold", 9.5f),
                ForeColor = Color.FromArgb(15, 23, 42),
                Location = new Point(18, 410),
                Size = new Size(284, 20)
            };
            _notesBox = new TextBox
            {
                Multiline = true,
                ReadOnly = true,
                ScrollBars = ScrollBars.Vertical,
                BackColor = Color.FromArgb(248, 250, 252),
                BorderStyle = BorderStyle.FixedSingle,
                Location = new Point(18, 434),
                Size = new Size(284, 72),
                Anchor = AnchorStyles.Top | AnchorStyles.Bottom | AnchorStyles.Left | AnchorStyles.Right
            };

            leftCard.Controls.Add(_notesBox);
            leftCard.Controls.Add(notesTitle);
            leftCard.Controls.Add(changeFolderBtn);
            leftCard.Controls.Add(openFolderBtn);
            leftCard.Controls.Add(_folderLabel);
            leftCard.Controls.Add(_ipSelector);
            leftCard.Controls.Add(_urlLabel);
            leftCard.Controls.Add(_qrBox);
            leftCard.Controls.Add(pairSub);
            leftCard.Controls.Add(pairTitle);

            // Right Side: Received & Sent Lists
            TableLayoutPanel rightGrid = new TableLayoutPanel
            {
                Dock = DockStyle.Fill,
                ColumnCount = 1,
                RowCount = 2
            };
            rightGrid.RowStyles.Add(new RowStyle(SizeType.Percent, 58));
            rightGrid.RowStyles.Add(new RowStyle(SizeType.Percent, 42));

            Panel receivedCard = new Panel
            {
                Dock = DockStyle.Fill,
                BackColor = Color.White,
                Padding = new Padding(16),
                Margin = new Padding(0, 0, 0, 12)
            };
            receivedCard.Paint += DrawCardBorder;

            Label recTitle = new Label
            {
                Text = "Received from iPhone (double-click to open)",
                Font = new Font("Segoe UI Semibold", 10.5f),
                Dock = DockStyle.Top,
                Height = 28
            };
            _receivedList = new ListView
            {
                Dock = DockStyle.Fill,
                View = View.Details,
                FullRowSelect = true,
                GridLines = false,
                BorderStyle = BorderStyle.None
            };
            _receivedList.Columns.Add("File Name", 300);
            _receivedList.Columns.Add("Size", 90);
            _receivedList.Columns.Add("Time", 90);
            _receivedList.DoubleClick += (s, e) => OpenSelectedReceivedFile();
            receivedCard.Controls.Add(_receivedList);
            receivedCard.Controls.Add(recTitle);

            Panel sentCard = new Panel
            {
                Dock = DockStyle.Fill,
                BackColor = Color.White,
                Padding = new Padding(16)
            };
            sentCard.Paint += DrawCardBorder;

            Label sentTitle = new Label
            {
                Text = "Shared to iPhone (drag & drop files anywhere or click Send Files to iPhone)",
                Font = new Font("Segoe UI Semibold", 10f),
                Dock = DockStyle.Top,
                Height = 28
            };
            _sentList = new ListView
            {
                Dock = DockStyle.Fill,
                View = View.Details,
                FullRowSelect = true,
                BorderStyle = BorderStyle.None
            };
            _sentList.Columns.Add("File Name", 300);
            _sentList.Columns.Add("Size", 90);
            _sentList.Columns.Add("Status", 110);
            sentCard.Controls.Add(_sentList);
            sentCard.Controls.Add(sentTitle);

            rightGrid.Controls.Add(receivedCard, 0, 0);
            rightGrid.Controls.Add(sentCard, 0, 1);

            mainGrid.Controls.Add(leftCard, 0, 0);
            mainGrid.Controls.Add(rightGrid, 1, 0);

            Controls.Add(mainGrid);
            Controls.Add(footer);
            Controls.Add(header);

            _trayIcon = new NotifyIcon
            {
                Icon = SystemIcons.Application,
                Text = "AirBridge PC",
                Visible = true
            };
            _trayIcon.DoubleClick += (s, e) => { Show(); WindowState = FormWindowState.Normal; Activate(); };
            FormClosing += (s, e) =>
            {
                _running = false;
                if (_listener != null) { try { _listener.Stop(); } catch { } }
                _trayIcon.Visible = false;
                _trayIcon.Dispose();
            };

            PopulateLanIps();
        }

        private void DrawCardBorder(object sender, PaintEventArgs e)
        {
            Control c = (Control)sender;
            using (Pen p = new Pen(Color.FromArgb(226, 232, 240)))
                e.Graphics.DrawRectangle(p, 0, 0, c.Width - 1, c.Height - 1);
        }

        private void PopulateLanIps()
        {
            var ips = new List<string>();
            foreach (NetworkInterface ni in NetworkInterface.GetAllNetworkInterfaces())
            {
                if (ni.OperationalStatus != OperationalStatus.Up) continue;
                string name = ni.Name.ToLowerInvariant();
                if (name.Contains("vethernet") || name.Contains("wsl") || name.Contains("loopback") || name.Contains("docker"))
                    continue;
                foreach (UnicastIPAddressInformation ua in ni.GetIPProperties().UnicastAddresses)
                {
                    if (ua.Address.AddressFamily != AddressFamily.InterNetwork) continue;
                    string ip = ua.Address.ToString();
                    if (ip.StartsWith("127.") || ip.StartsWith("169.254.")) continue;
                    if (!ips.Contains(ip)) ips.Add(ip);
                }
            }
            ips.Sort((a, b) =>
            {
                int pa = a.StartsWith("192.168.") ? 0 : (a.StartsWith("10.") ? 1 : 2);
                int pb = b.StartsWith("192.168.") ? 0 : (b.StartsWith("10.") ? 1 : 2);
                return pa.CompareTo(pb);
            });
            if (ips.Count == 0) ips.Add("127.0.0.1");

            _ipSelector.Items.Clear();
            foreach (string ip in ips) _ipSelector.Items.Add(ip);
            _ipSelector.SelectedIndex = 0;
        }

        private void UpdateQrDisplay()
        {
            string ip = _ipSelector.SelectedItem != null ? _ipSelector.SelectedItem.ToString() : "127.0.0.1";
            string url = "http://" + ip + ":" + _port + "/";
            _urlLabel.Text = url;
            _statusBar.Text = "Listening on " + url + " · Saving incoming files to " + _saveFolder;
            if (_qrBox.Image != null) _qrBox.Image.Dispose();
            _qrBox.Image = QrEncoder.Render(url, 188);
        }

        private void ChangeSaveFolder()
        {
            using (var dlg = new FolderBrowserDialog())
            {
                dlg.Description = "Choose where AirBridge PC saves files from your iPhone";
                dlg.SelectedPath = _saveFolder;
                if (dlg.ShowDialog() == DialogResult.OK && !string.IsNullOrEmpty(dlg.SelectedPath))
                {
                    _saveFolder = dlg.SelectedPath;
                    _outboxFolder = Path.Combine(_saveFolder, "To iPhone");
                    Directory.CreateDirectory(_outboxFolder);
                    _folderLabel.Text = "Save folder: " + _saveFolder;
                    UpdateQrDisplay();
                    RefreshLists();
                }
            }
        }

        private void PickFilesToSend()
        {
            using (var dlg = new OpenFileDialog())
            {
                dlg.Multiselect = true;
                dlg.Title = "Select files to send to your iPhone";
                if (dlg.ShowDialog() == DialogResult.OK)
                {
                    CopyFilesToOutbox(dlg.FileNames);
                }
            }
        }

        private void OnDragEnter(object sender, DragEventArgs e)
        {
            if (e.Data.GetDataPresent(DataFormats.FileDrop))
                e.Effect = DragDropEffects.Copy;
        }

        private void OnDragDrop(object sender, DragEventArgs e)
        {
            string[] files = (string[])e.Data.GetData(DataFormats.FileDrop);
            if (files != null && files.Length > 0)
                CopyFilesToOutbox(files);
        }

        private void CopyFilesToOutbox(string[] paths)
        {
            foreach (string src in paths)
            {
                if (!File.Exists(src)) continue;
                string dest = GetUniquePath(_outboxFolder, Path.GetFileName(src));
                File.Copy(src, dest, false);
            }
            RefreshLists();
            _statusBar.Text = "Added " + paths.Length + " file(s) to iPhone outbox.";
        }

        private void OpenSelectedReceivedFile()
        {
            if (_receivedList.SelectedItems.Count == 0) return;
            string name = _receivedList.SelectedItems[0].Text;
            string full = Path.Combine(_saveFolder, name);
            if (File.Exists(full))
            {
                try { Process.Start(new ProcessStartInfo(full) { UseShellExecute = true }); } catch { }
            }
        }

        private void RefreshLists()
        {
            if (InvokeRequired) { BeginInvoke((Action)RefreshLists); return; }

            _receivedList.BeginUpdate();
            _receivedList.Items.Clear();
            if (Directory.Exists(_saveFolder))
            {
                var files = new DirectoryInfo(_saveFolder).GetFiles();
                Array.Sort(files, (a, b) => b.LastWriteTime.CompareTo(a.LastWriteTime));
                foreach (var f in files)
                {
                    var item = new ListViewItem(f.Name);
                    item.SubItems.Add(FormatBytes(f.Length));
                    item.SubItems.Add(f.LastWriteTime.ToString("HH:mm:ss"));
                    _receivedList.Items.Add(item);
                }
            }
            _receivedList.EndUpdate();

            _sentList.BeginUpdate();
            _sentList.Items.Clear();
            if (Directory.Exists(_outboxFolder))
            {
                var outFiles = new DirectoryInfo(_outboxFolder).GetFiles();
                Array.Sort(outFiles, (a, b) => b.LastWriteTime.CompareTo(a.LastWriteTime));
                foreach (var f in outFiles)
                {
                    var item = new ListViewItem(f.Name);
                    item.SubItems.Add(FormatBytes(f.Length));
                    item.SubItems.Add("Ready on iPhone");
                    _sentList.Items.Add(item);
                }
            }
            _sentList.EndUpdate();

            lock (_notesLock)
            {
                _notesBox.Text = string.Join(Environment.NewLine + "---" + Environment.NewLine, _notes);
            }
        }

        private static string FormatBytes(long bytes)
        {
            if (bytes <= 0) return "0 B";
            string[] u = { "B", "KB", "MB", "GB" };
            int i = Math.Min((int)Math.Floor(Math.Log(bytes, 1024)), 3);
            double v = bytes / Math.Pow(1024, i);
            return (i == 0 ? v.ToString("0") : v.ToString("0.0")) + " " + u[i];
        }

        private static long UnixNowSeconds()
        {
            return (long)(DateTime.UtcNow - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalSeconds;
        }

        private static string GetUniquePath(string folder, string rawName)
        {
            string safe = Path.GetFileName(rawName);
            foreach (char ch in Path.GetInvalidFileNameChars()) safe = safe.Replace(ch, '_');
            if (string.IsNullOrWhiteSpace(safe)) safe = "iphone_file_" + UnixNowSeconds();
            string baseName = Path.GetFileNameWithoutExtension(safe);
            string ext = Path.GetExtension(safe);
            string candidate = Path.Combine(folder, safe);
            int i = 1;
            while (File.Exists(candidate))
            {
                candidate = Path.Combine(folder, baseName + " (" + i + ")" + ext);
                i++;
            }
            return candidate;
        }

        private void StartServer()
        {
            int[] ports = { 8787, 8788, 8789, 8790 };
            foreach (int p in ports)
            {
                try
                {
                    var l = new TcpListener(IPAddress.Any, p);
                    l.Start();
                    _listener = l;
                    _port = p;
                    break;
                }
                catch { }
            }

            UpdateQrDisplay();
            if (_listener == null)
            {
                _statusBar.Text = "Could not bind ports 8787-8790. Close any previous AirBridge instance and restart.";
                return;
            }

            Thread t = new Thread(() =>
            {
                while (_running && _listener != null)
                {
                    try
                    {
                        TcpClient client = _listener.AcceptTcpClient();
                        ThreadPool.QueueUserWorkItem(_ => HandleClient(client));
                    }
                    catch { }
                }
            });
            t.IsBackground = true;
            t.Start();
        }

        private void HandleClient(TcpClient client)
        {
            try
            {
                using (client)
                using (NetworkStream stream = client.GetStream())
                {
                    stream.ReadTimeout = 300000;
                    var mem = new MemoryStream();
                    byte[] buf = new byte[8192];
                    int headerEnd = -1;

                    while (headerEnd < 0)
                    {
                        int n = stream.Read(buf, 0, buf.Length);
                        if (n <= 0) break;
                        mem.Write(buf, 0, n);
                        byte[] arr = mem.ToArray();
                        for (int idx = 0; idx <= arr.Length - 4; idx++)
                        {
                            if (arr[idx] == 13 && arr[idx + 1] == 10 && arr[idx + 2] == 13 && arr[idx + 3] == 10)
                            {
                                headerEnd = idx;
                                break;
                            }
                        }
                        if (mem.Length > 65536 && headerEnd < 0) break;
                    }

                    if (headerEnd < 0) return;

                    byte[] allBytes = mem.ToArray();
                    string headerText = Encoding.ASCII.GetString(allBytes, 0, headerEnd);
                    string[] lines = headerText.Split(new[] { "\r\n" }, StringSplitOptions.None);
                    string[] reqParts = lines[0].Split(' ');
                    string method = reqParts[0].ToUpperInvariant();
                    string rawUrl = reqParts.Length > 1 ? reqParts[1] : "/";

                    long contentLength = 0;
                    foreach (string line in lines)
                    {
                        if (line.StartsWith("Content-Length:", StringComparison.OrdinalIgnoreCase))
                        {
                            long.TryParse(line.Substring(15).Trim(), out contentLength);
                        }
                    }

                    string[] urlParts = rawUrl.Split(new[] { '?' }, 2);
                    string path = urlParts[0];
                    string query = urlParts.Length > 1 ? urlParts[1] : "";
                    int bodyStart = headerEnd + 4;
                    int initialBodyLen = allBytes.Length - bodyStart;

                    if (method == "GET" && path == "/")
                    {
                        SendText(stream, 200, "OK", "text/html; charset=utf-8", MobileHtml);
                    }
                    else if (method == "GET" && path == "/api/outbox")
                    {
                        var sb = new StringBuilder("{\"files\":[");
                        if (Directory.Exists(_outboxFolder))
                        {
                            var files = new DirectoryInfo(_outboxFolder).GetFiles();
                            Array.Sort(files, (a, b) => b.LastWriteTime.CompareTo(a.LastWriteTime));
                            for (int i = 0; i < files.Length; i++)
                            {
                                if (i > 0) sb.Append(',');
                                sb.Append("{\"name\":\"").Append(EscapeJson(files[i].Name))
                                  .Append("\",\"size\":").Append(files[i].Length)
                                  .Append(",\"time\":\"").Append(files[i].LastWriteTime.ToString("HH:mm:ss")).Append("\"}");
                            }
                        }
                        sb.Append("]}");
                        SendText(stream, 200, "OK", "application/json; charset=utf-8", sb.ToString());
                    }
                    else if (method == "GET" && path == "/download")
                    {
                        string name = ExtractQueryParam(query, "name");
                        string safeName = Path.GetFileName(name ?? "");
                        string target = string.IsNullOrEmpty(safeName) ? "" : Path.Combine(_outboxFolder, safeName);
                        if (string.IsNullOrEmpty(target) || !File.Exists(target))
                        {
                            SendText(stream, 404, "Not Found", "text/plain", "Not Found");
                        }
                        else
                        {
                            var info = new FileInfo(target);
                            string hdr = "HTTP/1.1 200 OK\r\nContent-Type: application/octet-stream\r\nContent-Disposition: attachment; filename=\"" + info.Name.Replace("\"", "") + "\"\r\nContent-Length: " + info.Length + "\r\nConnection: close\r\n\r\n";
                            byte[] hdrBytes = Encoding.ASCII.GetBytes(hdr);
                            stream.Write(hdrBytes, 0, hdrBytes.Length);
                            using (FileStream fs = File.OpenRead(target))
                            {
                                byte[] outBuf = new byte[65536];
                                int r;
                                while ((r = fs.Read(outBuf, 0, outBuf.Length)) > 0)
                                    stream.Write(outBuf, 0, r);
                            }
                            stream.Flush();
                        }
                    }
                    else if (method == "POST" && path == "/api/notes")
                    {
                        var bodyMem = new MemoryStream();
                        if (initialBodyLen > 0) bodyMem.Write(allBytes, bodyStart, initialBodyLen);
                        while (bodyMem.Length < contentLength)
                        {
                            byte[] ch = new byte[8192];
                            int want = (int)Math.Min(ch.Length, contentLength - bodyMem.Length);
                            int r = stream.Read(ch, 0, want);
                            if (r <= 0) break;
                            bodyMem.Write(ch, 0, r);
                        }
                        string json = Encoding.UTF8.GetString(bodyMem.ToArray());
                        string text = ExtractSimpleJsonField(json, "text");
                        if (!string.IsNullOrWhiteSpace(text))
                        {
                            lock (_notesLock) { _notes.Insert(0, text); }
                            RefreshLists();
                        }
                        SendText(stream, 200, "OK", "application/json", "{\"ok\":true}");
                    }
                    else if (method == "POST" && path == "/upload")
                    {
                        string rawName = ExtractQueryParam(query, "name");
                        string fileName = string.IsNullOrEmpty(rawName)
                            ? "iphone_file_" + UnixNowSeconds()
                            : rawName;
                        string destPath = GetUniquePath(_saveFolder, fileName);
                        using (FileStream fs = File.Create(destPath))
                        {
                            long written = 0;
                            if (initialBodyLen > 0)
                            {
                                int toWrite = (int)Math.Min(initialBodyLen, contentLength);
                                fs.Write(allBytes, bodyStart, toWrite);
                                written += toWrite;
                            }
                            byte[] chunk = new byte[65536];
                            while (written < contentLength)
                            {
                                int want = (int)Math.Min(chunk.Length, contentLength - written);
                                int r = stream.Read(chunk, 0, want);
                                if (r <= 0) break;
                                fs.Write(chunk, 0, r);
                                written += r;
                            }
                        }
                        RefreshLists();
                        SendText(stream, 200, "OK", "application/json", "{\"ok\":true}");
                    }
                    else
                    {
                        SendText(stream, 404, "Not Found", "text/plain", "Not Found");
                    }
                }
            }
            catch { }
        }

        private static string ExtractQueryParam(string query, string key)
        {
            if (string.IsNullOrEmpty(query)) return null;
            foreach (string part in query.Split('&'))
            {
                string[] kv = part.Split(new[] { '=' }, 2);
                if (kv.Length == 2 && kv[0] == key)
                    return Uri.UnescapeDataString(kv[1].Replace("+", " "));
            }
            return null;
        }

        private static string ExtractSimpleJsonField(string json, string field)
        {
            string marker = "\"" + field + "\"";
            int idx = json.IndexOf(marker, StringComparison.Ordinal);
            if (idx < 0) return null;
            int colon = json.IndexOf(':', idx + marker.Length);
            if (colon < 0) return null;
            int firstQuote = json.IndexOf('"', colon + 1);
            if (firstQuote < 0) return null;
            var sb = new StringBuilder();
            for (int i = firstQuote + 1; i < json.Length; i++)
            {
                char ch = json[i];
                if (ch == '\\' && i + 1 < json.Length)
                {
                    char nx = json[++i];
                    if (nx == 'n') sb.Append('\n');
                    else if (nx == 'r') sb.Append('\r');
                    else if (nx == 't') sb.Append('\t');
                    else sb.Append(nx);
                }
                else if (ch == '"') break;
                else sb.Append(ch);
            }
            return sb.ToString();
        }

        private static string EscapeJson(string s)
        {
            if (s == null) return "";
            return s.Replace("\\", "\\\\").Replace("\"", "\\\"").Replace("\r", "").Replace("\n", "\\n").Replace("\t", "\\t");
        }

        private static void SendText(NetworkStream stream, int code, string status, string contentType, string body)
        {
            byte[] bytes = Encoding.UTF8.GetBytes(body);
            string hdr = "HTTP/1.1 " + code + " " + status + "\r\nContent-Type: " + contentType + "\r\nContent-Length: " + bytes.Length + "\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n";
            byte[] hdrBytes = Encoding.ASCII.GetBytes(hdr);
            stream.Write(hdrBytes, 0, hdrBytes.Length);
            stream.Write(bytes, 0, bytes.Length);
            stream.Flush();
        }

        private const string MobileHtml = @"<!doctype html>
<html lang=""en"">
<head>
  <meta charset=""UTF-8"" />
  <meta name=""viewport"" content=""width=device-width, initial-scale=1.0, viewport-fit=cover"" />
  <title>AirBridge — iPhone & Windows PC</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, sans-serif; margin: 0; padding: 16px 16px 104px; background: #F4F6F9; color: #0F172A; }
    .wrap { max-width: 520px; margin: 0 auto; }
    .card { background: #fff; border: 1px solid #E2E8F0; border-radius: 16px; padding: 20px; margin-bottom: 16px; }
    h1 { font-size: 20px; margin: 0 0 6px; }
    .sub { font-size: 13px; color: #475569; margin: 0; line-height: 1.5; }
    .tabs { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px; background: #E2E8F0; padding: 4px; border-radius: 12px; margin-bottom: 16px; }
    .tab { border: 0; background: transparent; padding: 11px 6px; border-radius: 9px; font-size: 13px; font-weight: 600; color: #475569; cursor: pointer; }
    .tab.active { background: #fff; color: #0F172A; }
    .row { padding: 12px 0; border-top: 1px solid #E2E8F0; }
    .row:first-child { border-top: 0; }
    .row-top { display: flex; justify-content: space-between; align-items: center; gap: 12px; font-size: 14px; font-weight: 500; }
    .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .status { font-size: 12px; color: #475569; font-variant-numeric: tabular-nums; flex-shrink: 0; }
    .dl-btn { display: inline-block; background: #0067C0; color: #fff; text-decoration: none; font-size: 12px; font-weight: 600; padding: 8px 12px; border-radius: 8px; flex-shrink: 0; }
    .bar { height: 6px; background: #E2E8F0; border-radius: 99px; margin-top: 8px; overflow: hidden; }
    .fill { height: 100%; background: #0067C0; width: 0%; transition: width 0.1s; }
    .bottom { position: fixed; left: 0; right: 0; bottom: 0; padding: 14px 16px; background: linear-gradient(to top, #F4F6F9 75%, rgba(244,246,249,0)); }
    .btn { display: block; width: 100%; max-width: 520px; margin: 0 auto; background: #0067C0; color: #fff; font-weight: 600; padding: 15px; border-radius: 12px; border: 0; font-size: 15px; cursor: pointer; }
    textarea { width: 100%; padding: 12px; border: 1px solid #CBD5E1; border-radius: 12px; font-size: 14px; font-family: inherit; margin-bottom: 10px; }
  </style>
</head>
<body>
  <div class=""wrap"">
    <div class=""card"">
      <h1>AirBridge iPhone</h1>
      <p class=""sub"">Connected directly to AirBridgePC.exe on your Windows PC over Wi-Fi.</p>
    </div>
    <div class=""tabs"">
      <button class=""tab active"" id=""tab-files"" onclick=""switchTab('files')"">Send to PC</button>
      <button class=""tab"" id=""tab-inbox"" onclick=""switchTab('inbox')"">From PC</button>
      <button class=""tab"" id=""tab-notes"" onclick=""switchTab('notes')"">Notes</button>
    </div>
    <div id=""panel-files"" class=""card"">
      <div id=""empty"" class=""sub"" style=""text-align:center;padding:20px 0;"">Tap below to send photos, videos, or files to your Windows PC.</div>
      <div id=""list""></div>
    </div>
    <div id=""panel-inbox"" class=""card"" style=""display:none;""><div id=""inbox-list""></div></div>
    <div id=""panel-notes"" class=""card"" style=""display:none;"">
      <textarea id=""note-box"" rows=""4"" placeholder=""Paste a URL, code, or note...""></textarea>
      <button class=""btn"" onclick=""sendNote()"">Send Note to PC</button>
      <div id=""note-status"" class=""sub"" style=""margin-top:8px;""></div>
    </div>
  </div>
  <div class=""bottom"" id=""bottom-bar"">
    <input id=""picker"" type=""file"" multiple style=""display:none"" />
    <button class=""btn"" onclick=""document.getElementById('picker').click()"">Select Photos, Videos, or Files</button>
  </div>
  <script>
    function switchTab(t) {
      document.getElementById('tab-files').className = 'tab' + (t === 'files' ? ' active' : '');
      document.getElementById('tab-inbox').className = 'tab' + (t === 'inbox' ? ' active' : '');
      document.getElementById('tab-notes').className = 'tab' + (t === 'notes' ? ' active' : '');
      document.getElementById('panel-files').style.display = t === 'files' ? 'block' : 'none';
      document.getElementById('bottom-bar').style.display = t === 'files' ? 'block' : 'none';
      document.getElementById('panel-inbox').style.display = t === 'inbox' ? 'block' : 'none';
      document.getElementById('panel-notes').style.display = t === 'notes' ? 'block' : 'none';
    }
    function fmt(b) {
      if (!b) return '0 B';
      var u = ['B','KB','MB','GB'], i = Math.min(Math.floor(Math.log(b)/Math.log(1024)), 3);
      return (b/Math.pow(1024,i)).toFixed(i === 0 ? 0 : 1) + ' ' + u[i];
    }
    var picker = document.getElementById('picker'), list = document.getElementById('list'), empty = document.getElementById('empty');
    picker.addEventListener('change', async function() {
      var files = Array.from(picker.files || []);
      picker.value = '';
      if (!files.length) return;
      empty.style.display = 'none';
      for (var i = 0; i < files.length; i++) await uploadFile(files[i]);
    });
    function uploadFile(file) {
      return new Promise(function(resolve) {
        var row = document.createElement('div');
        row.className = 'row';
        row.innerHTML = '<div class=""row-top""><span class=""name""></span><span class=""status"">0%</span></div><div class=""bar""><div class=""fill""></div></div>';
        row.querySelector('.name').textContent = file.name + ' (' + fmt(file.size) + ')';
        list.prepend(row);
        var st = row.querySelector('.status'), fl = row.querySelector('.fill');
        var xhr = new XMLHttpRequest();
        xhr.open('POST', '/upload?name=' + encodeURIComponent(file.name), true);
        xhr.setRequestHeader('Content-Type', 'application/octet-stream');
        xhr.upload.onprogress = function(ev) {
          if (ev.lengthComputable) {
            var p = Math.round((ev.loaded / ev.total) * 100);
            st.textContent = p + '%'; fl.style.width = p + '%';
          }
        };
        xhr.onload = function() {
          st.textContent = xhr.status < 300 ? 'Saved to PC' : 'Failed';
          st.style.color = xhr.status < 300 ? '#16A34A' : '#DC2626';
          if (xhr.status < 300) fl.style.width = '100%';
          resolve();
        };
        xhr.onerror = function() { st.textContent = 'Error'; st.style.color = '#DC2626'; resolve(); };
        xhr.send(file);
      });
    }
    async function sendNote() {
      var box = document.getElementById('note-box'), st = document.getElementById('note-status'), txt = box.value.trim();
      if (!txt) return;
      var res = await fetch('/api/notes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: txt }) });
      if (res.ok) { box.value = ''; st.textContent = 'Sent to Windows PC.'; }
    }
    async function refreshInbox() {
      try {
        var res = await fetch('/api/outbox'), data = await res.json();
        var inbox = document.getElementById('inbox-list'), tab = document.getElementById('tab-inbox');
        tab.textContent = data.files.length ? ('From PC (' + data.files.length + ')') : 'From PC';
        if (!data.files.length) {
          inbox.innerHTML = '<div class=""sub"" style=""text-align:center;padding:20px 0;"">No files shared from your Windows PC yet.</div>';
          return;
        }
        inbox.innerHTML = '';
        data.files.forEach(function(f) {
          var r = document.createElement('div'); r.className = 'row';
          var top = document.createElement('div'); top.className = 'row-top';
          var info = document.createElement('div'); info.style.minWidth = '0';
          var nm = document.createElement('div'); nm.className = 'name'; nm.textContent = f.name;
          var meta = document.createElement('div'); meta.className = 'status'; meta.textContent = fmt(f.size) + ' · ' + f.time;
          info.appendChild(nm); info.appendChild(meta);
          var dl = document.createElement('a'); dl.className = 'dl-btn'; dl.textContent = 'Save';
          dl.href = '/download?name=' + encodeURIComponent(f.name); dl.setAttribute('download', f.name);
          top.appendChild(info); top.appendChild(dl); r.appendChild(top); inbox.appendChild(r);
        });
      } catch (e) {}
    }
    refreshInbox(); setInterval(refreshInbox, 1500);
  </script>
</body>
</html>";

        [STAThread]
        public static void Main()
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new MainForm());
        }
    }
}
