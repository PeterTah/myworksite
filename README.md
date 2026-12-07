# My Logbook

A support-engineer note app: knowledge base, meetings, local folders. Built with Next.js.

Your notes are **not** stored in this repository. They live in the app folder on each PC
(`notes\`, `.settings\`, `backups\`), and git ignores them, so updates never touch them.

## Install on the work PC

1. Install **Node.js LTS** (https://nodejs.org) and **Git for Windows** (https://git-scm.com), with default options.
2. Open PowerShell and download the app:
   ```powershell
   git clone https://github.com/PeterTah/myworksite.git C:\MyLogbook
   cd C:\MyLogbook
   ```
   If the repository is private, a GitHub sign-in window opens once. Git remembers the sign-in.
3. Make it start in the background every time you log in:
   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts\windows\install-startup.ps1
   ```
   The first start installs packages and builds the app (a few minutes). Then open http://localhost:3000.

   To start at boot instead (before anyone logs in), run PowerShell **as Administrator** and add `-AtBoot`.
4. Optional: copy your existing notes from another PC. Copy its `notes\` folder (and `.settings\banner.json` for the banner)
   into `C:\MyLogbook`, then refresh the page.

### Updates

The work PC checks GitHub every 15 minutes. When there's a new version it downloads it, rebuilds, and restarts,
which takes about 1–2 minutes of downtime. If a new version fails to build, it goes back to the version that worked
and keeps running that one.

- Logs: `logs\logbook.log` (start-ups, updates, builds) and `logs\server.log` (the server).
- Stop and remove the auto-start: `powershell -ExecutionPolicy Bypass -File scripts\windows\uninstall-startup.ps1`

## Development (dev PC)

```powershell
npm install
npm run dev        # http://localhost:3000
```

To publish a change to the work PC:

```powershell
git add -A
git commit -m "What changed"
git push
```
