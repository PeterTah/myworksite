import { execFile } from 'child_process';

/**
 * Opens the operating system's folder picker on the machine running the server
 * (which, for this local app, is the user's own computer) and returns the chosen path,
 * or null when the user cancels.
 */

const PS_SCRIPT = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Windows.Forms
[System.Windows.Forms.Application]::EnableVisualStyles()
$owner = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true; ShowInTaskbar = $false; WindowState = 'Minimized' }
$dlg = New-Object System.Windows.Forms.FolderBrowserDialog
$dlg.Description = 'Select a folder to map into your notes'
$dlg.ShowNewFolderButton = $true
if ($dlg.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write($dlg.SelectedPath) }
$owner.Dispose()
`;

function run(cmd: string, args: string[]): Promise<{ stdout: string; code: number }> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout: 10 * 60 * 1000, windowsHide: false, encoding: 'utf8' }, (err, stdout) => {
      if (err && typeof (err as NodeJS.ErrnoException).code === 'string') {
        reject(err); // command not found
        return;
      }
      resolve({ stdout: stdout ?? '', code: err ? Number((err as { code?: number }).code ?? 1) : 0 });
    });
  });
}

export async function pickFolder(): Promise<string | null> {
  if (process.platform === 'win32') {
    const { stdout } = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-Command', PS_SCRIPT]);
    return stdout.trim() || null;
  }
  if (process.platform === 'darwin') {
    const { stdout, code } = await run('osascript', ['-e', 'POSIX path of (choose folder with prompt "Select a folder to map into your notes")']);
    return code === 0 && stdout.trim() ? stdout.trim() : null;
  }
  for (const [cmd, args] of [
    ['zenity', ['--file-selection', '--directory', '--title=Select a folder to map']],
    ['kdialog', ['--getexistingdirectory', process.env.HOME ?? '/']],
  ] as const) {
    try {
      const { stdout, code } = await run(cmd, [...args]);
      return code === 0 && stdout.trim() ? stdout.trim() : null;
    } catch {
      // try the next picker
    }
  }
  throw new Error('No native folder picker is available on this system. Type the folder path instead.');
}
