import { execFile } from "node:child_process";
// Sample working sets only for this harness's browser descendants; no command lines/tokens.
// RSS includes shared pages and is a sampled high-water mark, not exclusive physical memory.
export function memoryMonitor() {
  let peak = null, samples = 0, busy = false;
  const sample = () => {
    if (busy || process.platform !== "win32") return;
    busy = true;
    const script = `$all=Get-CimInstance Win32_Process; $ids=@(${process.pid}); $found=@(); for($i=0;$i -lt 8;$i++){ $next=@($all | Where-Object { $_.ParentProcessId -in $ids -and $_.Name -notin @('powershell.exe','conhost.exe') }); if(!$next.Count){break}; $found+=$next; $ids=@($next.ProcessId) }; ($found | Measure-Object -Property WorkingSetSize -Sum).Sum`;
    execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { windowsHide: true, timeout: 8000 }, (error, stdout) => {
      if (!error && Number(stdout) > 0) { peak = Math.max(peak ?? 0, Number(stdout)); samples++; }
      busy = false;
    });
  };
  sample(); const timer = setInterval(sample, 10000);
  return () => { clearInterval(timer); return { sampledBrowserWorkingSetPeakBytes: peak, samples, intervalMilliseconds: 10000 }; };
}
