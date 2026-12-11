// AirBridge PC — Native Windows Setup Wizard (C# / .NET Framework 4.x WinForms)
// Compiles cleanly with built-in csc.exe into AirBridgeSetup.exe

using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Threading;
using System.Windows.Forms;

namespace AirBridgeSetup
{
    public class SetupForm : Form
    {
        private readonly string _sourceDir;
        private int _step = 0;

        private Label _headerTitle;
        private Label _headerSub;
        private Panel _contentPanel;
        private Button _backBtn;
        private Button _nextBtn;
        private Button _cancelBtn;

        private string _installPath;
        private bool _createDesktopShortcut = true;
        private bool _createStartMenuShortcut = true;
        private bool _launchOnFinish = true;

        private TextBox _pathBox;
        private CheckBox _desktopCheck;
        private CheckBox _startMenuCheck;
        private ProgressBar _progress;
        private Label _statusLabel;
        private CheckBox _launchCheck;

        public SetupForm(string sourceDir)
        {
            _sourceDir = sourceDir;
            _installPath = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "Programs",
                "AirBridgePC"
            );

            Text = "AirBridge PC Setup";
            Size = new Size(560, 430);
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.White;
            Font = new Font("Segoe UI", 9.5f);

            BuildChrome();
            RenderStep();
        }

        private void BuildChrome()
        {
            Panel topBanner = new Panel
            {
                Dock = DockStyle.Top,
                Height = 74,
                BackColor = Color.FromArgb(248, 250, 252)
            };
            topBanner.Paint += (s, e) =>
            {
                using (Pen p = new Pen(Color.FromArgb(226, 232, 240)))
                    e.Graphics.DrawLine(p, 0, topBanner.Height - 1, topBanner.Width, topBanner.Height - 1);
            };

            Panel badge = new Panel
            {
                Size = new Size(40, 40),
                Location = new Point(22, 17),
                BackColor = Color.FromArgb(0, 103, 192)
            };
            badge.Paint += (s, e) =>
            {
                using (Font f = new Font("Segoe UI Semibold", 13f))
                using (Brush b = new SolidBrush(Color.White))
                {
                    StringFormat sf = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center };
                    e.Graphics.DrawString("AB", f, b, new RectangleF(0, 0, 40, 40), sf);
                }
            };

            _headerTitle = new Label
            {
                Text = "Welcome to AirBridge PC Setup",
                Font = new Font("Segoe UI Semibold", 12f),
                ForeColor = Color.FromArgb(15, 23, 42),
                Location = new Point(74, 15),
                AutoSize = true
            };
            _headerSub = new Label
            {
                Text = "Install the wireless iPhone <-> Windows transfer app locally.",
                Font = new Font("Segoe UI", 8.5f),
                ForeColor = Color.FromArgb(71, 85, 105),
                Location = new Point(75, 41),
                AutoSize = true
            };

            topBanner.Controls.Add(badge);
            topBanner.Controls.Add(_headerTitle);
            topBanner.Controls.Add(_headerSub);

            Panel footer = new Panel
            {
                Dock = DockStyle.Bottom,
                Height = 58,
                BackColor = Color.FromArgb(248, 250, 252)
            };
            footer.Paint += (s, e) =>
            {
                using (Pen p = new Pen(Color.FromArgb(226, 232, 240)))
                    e.Graphics.DrawLine(p, 0, 0, footer.Width, 0);
            };

            _backBtn = new Button
            {
                Text = "< Back",
                Size = new Size(92, 32),
                Location = new Point(222, 13),
                FlatStyle = FlatStyle.Flat,
                BackColor = Color.White,
                Cursor = Cursors.Hand
            };
            _backBtn.FlatAppearance.BorderColor = Color.FromArgb(203, 213, 225);
            _backBtn.Click += (s, e) => { if (_step > 0 && _step < 2) { _step--; RenderStep(); } };

            _nextBtn = new Button
            {
                Text = "Next >",
                Size = new Size(102, 32),
                Location = new Point(322, 13),
                FlatStyle = FlatStyle.Flat,
                BackColor = Color.FromArgb(0, 103, 192),
                ForeColor = Color.White,
                Font = new Font("Segoe UI Semibold", 9.5f),
                Cursor = Cursors.Hand
            };
            _nextBtn.FlatAppearance.BorderSize = 0;
            _nextBtn.Click += OnNextClicked;

            _cancelBtn = new Button
            {
                Text = "Cancel",
                Size = new Size(92, 32),
                Location = new Point(432, 13),
                FlatStyle = FlatStyle.Flat,
                BackColor = Color.White,
                Cursor = Cursors.Hand
            };
            _cancelBtn.FlatAppearance.BorderColor = Color.FromArgb(203, 213, 225);
            _cancelBtn.Click += (s, e) => Close();

            footer.Controls.Add(_backBtn);
            footer.Controls.Add(_nextBtn);
            footer.Controls.Add(_cancelBtn);

            _contentPanel = new Panel
            {
                Dock = DockStyle.Fill,
                Padding = new Padding(26, 20, 26, 16),
                BackColor = Color.White
            };

            Controls.Add(_contentPanel);
            Controls.Add(footer);
            Controls.Add(topBanner);
        }

        private void RenderStep()
        {
            _contentPanel.Controls.Clear();

            if (_step == 0)
            {
                _headerTitle.Text = "Welcome to AirBridge PC Setup";
                _headerSub.Text = "Fast wireless transfers between iPhone and Windows PC over local Wi-Fi.";
                _backBtn.Enabled = false;
                _nextBtn.Text = "Next >";
                _nextBtn.Enabled = true;
                _cancelBtn.Enabled = true;

                Label intro = new Label
                {
                    Text = "This wizard will install AirBridge PC onto your Windows computer.\r\n\r\n" +
                           "What gets installed:\r\n" +
                           "  - AirBridgePC.exe (native Windows desktop receiver & outbox)\r\n" +
                           "  - Built-in scannable QR code for your iPhone Camera or SwiftUI app\r\n" +
                           "  - Direct local Wi-Fi saving to Downloads\\AirBridge Transfers\r\n" +
                           "  - Start Menu & Desktop shortcuts plus clean Uninstaller\r\n\r\n" +
                           "No Administrator privileges or external runtimes required.",
                    Location = new Point(26, 22),
                    Size = new Size(488, 210),
                    ForeColor = Color.FromArgb(51, 65, 85),
                    Font = new Font("Segoe UI", 9.5f)
                };
                _contentPanel.Controls.Add(intro);
            }
            else if (_step == 1)
            {
                _headerTitle.Text = "Choose Install Location & Shortcuts";
                _headerSub.Text = "Select where AirBridge PC should be installed on this computer.";
                _backBtn.Enabled = true;
                _nextBtn.Text = "Install";
                _nextBtn.Enabled = true;
                _cancelBtn.Enabled = true;

                Label pathLbl = new Label
                {
                    Text = "Destination folder:",
                    Location = new Point(26, 22),
                    AutoSize = true,
                    Font = new Font("Segoe UI Semibold", 9.5f),
                    ForeColor = Color.FromArgb(15, 23, 42)
                };
                _pathBox = new TextBox
                {
                    Text = _installPath,
                    Location = new Point(26, 48),
                    Size = new Size(388, 26),
                    BorderStyle = BorderStyle.FixedSingle
                };
                Button browseBtn = new Button
                {
                    Text = "Browse...",
                    Location = new Point(422, 47),
                    Size = new Size(90, 27),
                    FlatStyle = FlatStyle.Flat,
                    BackColor = Color.FromArgb(241, 245, 249),
                    Cursor = Cursors.Hand
                };
                browseBtn.FlatAppearance.BorderColor = Color.FromArgb(203, 213, 225);
                browseBtn.Click += (s, e) =>
                {
                    using (var dlg = new FolderBrowserDialog())
                    {
                        dlg.SelectedPath = _pathBox.Text;
                        if (dlg.ShowDialog() == DialogResult.OK && !string.IsNullOrWhiteSpace(dlg.SelectedPath))
                        {
                            _pathBox.Text = dlg.SelectedPath;
                        }
                    }
                };

                _desktopCheck = new CheckBox
                {
                    Text = "Create a Desktop shortcut (AirBridge PC)",
                    Checked = _createDesktopShortcut,
                    Location = new Point(26, 102),
                    AutoSize = true,
                    ForeColor = Color.FromArgb(51, 65, 85)
                };
                _startMenuCheck = new CheckBox
                {
                    Text = "Add AirBridge PC to Windows Start Menu",
                    Checked = _createStartMenuShortcut,
                    Location = new Point(26, 132),
                    AutoSize = true,
                    ForeColor = Color.FromArgb(51, 65, 85)
                };

                _contentPanel.Controls.Add(pathLbl);
                _contentPanel.Controls.Add(_pathBox);
                _contentPanel.Controls.Add(browseBtn);
                _contentPanel.Controls.Add(_desktopCheck);
                _contentPanel.Controls.Add(_startMenuCheck);
            }
            else if (_step == 2)
            {
                _headerTitle.Text = "Installing AirBridge PC";
                _headerSub.Text = "Please wait while Setup compiles and installs AirBridgePC.exe...";
                _backBtn.Enabled = false;
                _nextBtn.Enabled = false;
                _cancelBtn.Enabled = false;

                _statusLabel = new Label
                {
                    Text = "Preparing installation folder...",
                    Location = new Point(26, 48),
                    Size = new Size(486, 24),
                    ForeColor = Color.FromArgb(51, 65, 85)
                };
                _progress = new ProgressBar
                {
                    Location = new Point(26, 80),
                    Size = new Size(486, 22),
                    Minimum = 0,
                    Maximum = 100,
                    Value = 10
                };

                _contentPanel.Controls.Add(_statusLabel);
                _contentPanel.Controls.Add(_progress);

                Thread worker = new Thread(RunInstallation);
                worker.IsBackground = true;
                worker.Start();
            }
            else
            {
                _headerTitle.Text = "AirBridge PC Setup Complete";
                _headerSub.Text = "AirBridge PC is installed and ready for wireless iPhone transfers.";
                _backBtn.Enabled = false;
                _nextBtn.Text = "Finish";
                _nextBtn.Enabled = true;
                _cancelBtn.Visible = false;
                _nextBtn.Location = new Point(422, 13);

                Label doneLbl = new Label
                {
                    Text = "Installed cleanly to:\r\n" + _installPath + "\r\n\r\n" +
                           "Click Finish to close Setup and start transferring files between your iPhone and Windows PC.",
                    Location = new Point(26, 24),
                    Size = new Size(488, 110),
                    ForeColor = Color.FromArgb(51, 65, 85)
                };
                _launchCheck = new CheckBox
                {
                    Text = "Launch AirBridge PC now",
                    Checked = _launchOnFinish,
                    Location = new Point(26, 146),
                    AutoSize = true,
                    Font = new Font("Segoe UI Semibold", 9.5f),
                    ForeColor = Color.FromArgb(15, 23, 42)
                };

                _contentPanel.Controls.Add(doneLbl);
                _contentPanel.Controls.Add(_launchCheck);
            }
        }

        private void OnNextClicked(object sender, EventArgs e)
        {
            if (_step == 0)
            {
                _step = 1;
                RenderStep();
            }
            else if (_step == 1)
            {
                _installPath = string.IsNullOrWhiteSpace(_pathBox.Text) ? _installPath : _pathBox.Text.Trim();
                _createDesktopShortcut = _desktopCheck.Checked;
                _createStartMenuShortcut = _startMenuCheck.Checked;
                _step = 2;
                RenderStep();
            }
            else if (_step == 3)
            {
                if (_launchCheck != null && _launchCheck.Checked)
                {
                    string exePath = Path.Combine(_installPath, "AirBridgePC.exe");
                    if (File.Exists(exePath))
                    {
                        try
                        {
                            Process.Start(new ProcessStartInfo(exePath) { WorkingDirectory = _installPath, UseShellExecute = true });
                        }
                        catch { }
                    }
                }
                Close();
            }
        }

        private void SetProgress(int pct, string msg)
        {
            if (InvokeRequired)
            {
                BeginInvoke((Action)(() => SetProgress(pct, msg)));
                return;
            }
            if (_progress != null) _progress.Value = Math.Min(100, Math.Max(0, pct));
            if (_statusLabel != null) _statusLabel.Text = msg;
        }

        private void RunInstallation()
        {
            try
            {
                SetProgress(20, "Creating installation directory...");
                Directory.CreateDirectory(_installPath);

                string csSrc = Path.Combine(_sourceDir, "AirBridgePC.cs");
                string csDest = Path.Combine(_installPath, "AirBridgePC.cs");
                string exeDest = Path.Combine(_installPath, "AirBridgePC.exe");

                if (!File.Exists(csSrc))
                {
                    throw new FileNotFoundException("AirBridgePC.cs was not found next to Setup.");
                }
                File.Copy(csSrc, csDest, true);

                SetProgress(45, "Building AirBridgePC.exe using Windows .NET Framework...");
                string csc = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "Microsoft.NET", "Framework64", "v4.0.30319", "csc.exe");
                if (!File.Exists(csc))
                {
                    csc = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "Microsoft.NET", "Framework", "v4.0.30319", "csc.exe");
                }
                if (!File.Exists(csc))
                {
                    throw new InvalidOperationException("Built-in .NET C# compiler (csc.exe) was not found.");
                }

                var psi = new ProcessStartInfo
                {
                    FileName = csc,
                    Arguments = "/nologo /target:winexe /optimize+ /out:\"" + exeDest + "\" /r:System.Windows.Forms.dll /r:System.Drawing.dll \"" + csDest + "\"",
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    RedirectStandardOutput = true,
                    RedirectStandardError = true
                };
                using (Process p = Process.Start(psi))
                {
                    p.WaitForExit();
                    if (p.ExitCode != 0)
                    {
                        string err = p.StandardOutput.ReadToEnd() + "\n" + p.StandardError.ReadToEnd();
                        throw new InvalidOperationException("Compilation failed: " + err);
                    }
                }

                SetProgress(75, "Creating Start Menu and Desktop shortcuts...");
                if (_createDesktopShortcut)
                {
                    string desktopLnk = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "AirBridge PC.lnk");
                    CreateShortcut(desktopLnk, exeDest, _installPath);
                }
                if (_createStartMenuShortcut)
                {
                    string startMenuDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs));
                    Directory.CreateDirectory(startMenuDir);
                    string startLnk = Path.Combine(startMenuDir, "AirBridge PC.lnk");
                    CreateShortcut(startLnk, exeDest, _installPath);
                }

                SetProgress(90, "Writing uninstaller script...");
                string uninstallBat =
                    "@echo off\r\n" +
                    "echo Removing AirBridge PC...\r\n" +
                    "taskkill /IM AirBridgePC.exe /F >nul 2>&1\r\n" +
                    "del /Q \"%USERPROFILE%\\Desktop\\AirBridge PC.lnk\" >nul 2>&1\r\n" +
                    "del /Q \"%APPDATA%\\Microsoft\\Windows\\Start Menu\\Programs\\AirBridge PC.lnk\" >nul 2>&1\r\n" +
                    "cd /d \"%TEMP%\"\r\n" +
                    "rmdir /S /Q \"" + _installPath + "\" >nul 2>&1\r\n" +
                    "echo AirBridge PC has been removed.\r\n" +
                    "pause\r\n";
                File.WriteAllText(Path.Combine(_installPath, "Uninstall-AirBridgePC.bat"), uninstallBat);

                SetProgress(100, "Installed successfully!");
                Thread.Sleep(350);

                BeginInvoke((Action)(() =>
                {
                    _step = 3;
                    RenderStep();
                }));
            }
            catch (Exception ex)
            {
                BeginInvoke((Action)(() =>
                {
                    MessageBox.Show(this, ex.Message, "AirBridge PC Setup Error", MessageBoxButtons.OK, MessageBoxIcon.Error);
                    _step = 1;
                    RenderStep();
                }));
            }
        }

        private static void CreateShortcut(string shortcutPath, string targetPath, string workingDir)
        {
            try
            {
                string escShortcut = shortcutPath.Replace("'", "''");
                string escTarget = targetPath.Replace("'", "''");
                string escWork = workingDir.Replace("'", "''");
                string cmd = "$ws = New-Object -ComObject WScript.Shell; $s = $ws.CreateShortcut('" + escShortcut + "'); $s.TargetPath = '" + escTarget + "'; $s.WorkingDirectory = '" + escWork + "'; $s.Description = 'AirBridge PC — iPhone & Windows File Transfer'; $s.Save()";
                var psi = new ProcessStartInfo
                {
                    FileName = "powershell.exe",
                    Arguments = "-NoProfile -WindowStyle Hidden -Command \"" + cmd + "\"",
                    UseShellExecute = false,
                    CreateNoWindow = true
                };
                using (Process p = Process.Start(psi))
                {
                    p.WaitForExit();
                }
            }
            catch { }
        }

        [STAThread]
        public static void Main(string[] args)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            string srcDir = args.Length > 0 && Directory.Exists(args[0]) ? args[0] : AppDomain.CurrentDomain.BaseDirectory;
            Application.Run(new SetupForm(srcDir));
        }
    }
}
