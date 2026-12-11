// Best-effort cross-platform input injection, executed on the machine that is
// being controlled (the employee client). Windows uses PowerShell + user32,
// Linux uses xdotool, macOS uses osascript (mouse control requires cliclick).
// The main process only calls this for an active session with control=true.

const { execFile } = require("child_process");

function run(file, args) {
  return new Promise((resolve) => {
    execFile(file, args, { windowsHide: true, timeout: 8000, maxBuffer: 1024 * 1024 }, (err, stdout, stderr) => {
      resolve({ ok: !err, error: err ? String(err.message || err) : null, stderr: stderr || "" });
    });
  });
}

function escapeSendKeys(text) {
  // SendKeys treats + ^ % ~ ( ) { } [ ] as syntax characters.
  return String(text).replace(/[+^%~()\[\]{}]/g, (m) => "{" + m + "}");
}

function psLiteral(text) {
  return "'" + String(text).replace(/'/g, "''") + "'";
}

function clickWin(xPct, yPct) {
  const x = Number(xPct) || 0;
  const y = Number(yPct) || 0;
  const script =
    "Add-Type -AssemblyName System.Windows.Forms; " +
    "$b=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds; " +
    "$x=[int]($b.Width * (" + x + "/100)) + $b.X; " +
    "$y=[int]($b.Height * (" + y + "/100)) + $b.Y; " +
    "Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class NsMouse { [DllImport(\"user32.dll\")] public static extern bool SetCursorPos(int x, int y); [DllImport(\"user32.dll\")] public static extern void mouse_event(uint f, uint dx, uint dy, uint d, IntPtr e); }'; " +
    "[void][NsMouse]::SetCursorPos($x,$y); " +
    "Start-Sleep -Milliseconds 50; " +
    "[NsMouse]::mouse_event(0x0002,0,0,0,[IntPtr]::Zero); " +
    "Start-Sleep -Milliseconds 60; " +
    "[NsMouse]::mouse_event(0x0004,0,0,0,[IntPtr]::Zero)";
  return run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script]);
}

function clickLinux(xPct, yPct) {
  const script =
    'w=$(xdotool getdisplaygeometry | cut -d" " -f1); h=$(xdotool getdisplaygeometry | cut -d" " -f2); ' +
    "xdotool mousemove --sync $(( w * $1 / 100 )) $(( h * $2 / 100 )); xdotool click 1";
  return run("bash", ["-c", script, "nitro", String(Math.round(xPct)), String(Math.round(yPct))]);
}

function clickMac() {
  return Promise.resolve({
    ok: false,
    error: "macOS mouse control requires the cliclick utility (brew install cliclick)"
  });
}

async function inject(event) {
  if (!event || !event.kind) return { ok: false, error: "Empty input event" };
  const pctX = Number(event.xPct);
  const pctY = Number(event.yPct);

  if (event.kind === "click") {
    if (process.platform === "win32") return clickWin(pctX, pctY);
    if (process.platform === "darwin") return clickMac();
    return clickLinux(pctX, pctY);
  }

  if (event.kind === "type") {
    const text = String(event.text || "");
    if (!text) return { ok: false, error: "No text to type" };
    if (process.platform === "win32") {
      const script =
        "Add-Type -AssemblyName System.Windows.Forms; " +
        "[System.Windows.Forms.SendKeys]::SendWait(" + psLiteral(escapeSendKeys(text)) + ")";
      return run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script]);
    }
    if (process.platform === "darwin") {
      const lit = '"' + text.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';
      return run("osascript", ["-e", 'tell application "System Events" to keystroke ' + lit]);
    }
    return run("xdotool", ["type", "--clearmodifiers", "--delay", "20", text]);
  }

  return { ok: false, error: "Unsupported input event: " + event.kind };
}

module.exports = { inject };
