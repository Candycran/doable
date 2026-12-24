import { useEffect, useSyncExternalStore } from "react";
import { Action, Copy, Heading, Row } from "./shared";
import { access } from "./access";

const listeners = new Set<() => void>();
let state = { ready: false, version: "", waiting: false, checking: false };
let registration: ServiceWorkerRegistration | undefined;
function update(patch: Partial<typeof state>) {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}
function verify(worker: ServiceWorker) {
  return new Promise<string>((resolve, reject) => {
    const pair = new MessageChannel();
    const timer = setTimeout(() => { pair.port1.close(); reject(); }, 20000);
    pair.port1.onmessage = e => {
      clearTimeout(timer); pair.port1.close();
      if (typeof e.data === "string" && /^[a-f0-9]{64}$/.test(e.data)) resolve(e.data);
      else reject();
    };
    worker.postMessage("verify-shell", [pair.port2]);
  });
}
export async function checkShell(refresh = false) {
  if (state.checking || !registration) return;
  update({ checking: true });
  try {
    if (refresh && navigator.onLine) await registration.update().catch(() => undefined);
    const active = navigator.serviceWorker.controller;
    if (!active) throw Error();
    const version = await verify(active);
    update({ version, ready: active === navigator.serviceWorker.controller, waiting: !!registration.waiting });
  } catch { update({ ready: false }); }
  finally { update({ checking: false }); }
}
let started = false;
export function startShell() {
  if (started || !("serviceWorker" in navigator) || !document.querySelector('link[rel="manifest"]')) return;
  started = true;
  navigator.serviceWorker.addEventListener("controllerchange", () => void checkShell());
  void navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).then(reg => {
    registration = reg;
    const watch = () => reg.installing?.addEventListener("statechange", () => {
      update({ waiting: !!reg.waiting && !!reg.active });
    });
    watch(); reg.addEventListener("updatefound", watch);
    update({ waiting: !!reg.waiting && !!reg.active });
    void navigator.serviceWorker.ready.then(() => checkShell());
  }).catch(() => update({ ready: false }));
}
export function useShell() {
  return useSyncExternalStore(fn => { listeners.add(fn); return () => { listeners.delete(fn); }; }, () => state);
}
export function Preparation() {
  const shell = useShell();
  useEffect(() => { void checkShell(); }, []);
  return <>
    <Row label="Application files" state={shell.ready ? "Ready" : "Pending"}
      value={shell.ready ? "Verified offline shell " + shell.version.slice(0, 8) : "Reconnect to prepare or repair offline files."} />
    <Row label="Fonts and mascot assets" state={shell.ready ? "Ready" : "Pending"}
      value={shell.ready ? "Verified on this device." : "Offline cache not verified."} />
    <Action link label="Check offline files" disabled={shell.checking} onPress={() => void checkShell(true)} />
    <Copy small>Android Chrome · menu → Install app. iPhone Safari · Share → Add to Home Screen. Open the installed app online and verify readiness there before going offline.</Copy>
    <Copy small>Browser storage can be cleared. Keep an encrypted backup and a separate recovery kit.</Copy>
  </>;
}

export function Update({ close }: { close: () => void; }) {
  const shell = useShell(), session = access(), model = session.snapshot();
  useEffect(() => { void session.status(); }, [session]);
  return <>
    <Heading>{shell.waiting ? "App update available" : "Application files"}</Heading>
    <Row label="Current version" value={shell.ready ? "Offline files verified · " + shell.version.slice(0, 8) : "Check offline files before leaving."} />
    <Row label="Pending changes" value={(model.summary ? model.summary.pending + " pending · " : "") + "Local changes retained"} />
    <Copy>Finish saving in every tab. Lock and close all Doable windows to let the browser activate the prepared update. Reopen to verify offline files. This keeps the encrypted vault and pending changes.</Copy>
    <Action label="Lock for update" disabled={model.busy || !shell.waiting || shell.checking}
      onPress={() => session.lock()} />
    <Action secondary label="Continue current version" onPress={close} />
    <Action link label="Check offline files" disabled={shell.checking} onPress={() => void checkShell(true)} />
  </>;
}
