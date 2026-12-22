import { ComponentRef, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { access } from "./access";
import { Action, Copy } from "./shared";

type GIS = {
  initialize(settings: { client_id: string; nonce: string; callback: (response: { credential: string; }) => void; }): void;
  renderButton(host: HTMLElement, options: Record<string, string | number>): void;
};

async function provider(signal: AbortSignal) {
  const service = () => (window as Window & { google?: { accounts: { id: GIS; }; }; }).google?.accounts.id;
  if (!service()) {
    await new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.referrerPolicy = "strict-origin-when-cross-origin";
      script.onload = () => resolve();
      script.onerror = () => reject();
      signal.addEventListener("abort", () => { script.remove(); reject(); }, { once: true });
      document.head.append(script);
    });
  }
  return service();
}

// Google draws the entire control. The only exchange is a same-origin JSON POST.
export function Google({ resume, online }: { resume?: boolean; online: boolean; }) {
  const client = process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID;
  const [attempt, retry] = useState(0);
  const [status, setStatus] = useState("");
  const [failed, setFailed] = useState(false);
  const ref = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => {
    if (!online || !client || document.hidden) return;
    const host = ref.current as unknown as HTMLElement;
    const request = new AbortController();
    const signal = request.signal;
    const options = { signal, credentials: "same-origin", cache: "no-store", redirect: "error" } as const;
    const epoch = access().snapshot().epoch;
    const live = () => !signal.aborted && !document.hidden && epoch === access().snapshot().epoch && host.isConnected;
    const leave = () => request.abort();
    window.addEventListener("pagehide", leave);
    let used = false;
    let observer: ResizeObserver | undefined;
    const fail = (text: string) => {
      if (live()) { host.replaceChildren(); setStatus(text); setFailed(true); }
    };
    setFailed(false);
    setStatus("Loading Google sign-in…");
    const expired = "Sign-in expired or unavailable. Check your connection and try again.";
    const timer = setTimeout(() => { if (!used) { used = true; fail(expired); } }, 295000);
    async function load() {
      if (!isSecureContext) throw new Error();
      const challenge = await fetch("/api/v1/auth/challenge", options);
      if (!challenge.ok) throw new Error();
      const { nonce, csrf_token } = await challenge.json();
      if (typeof nonce !== "string" || !nonce || !/^[a-f0-9]{64}$/.test(csrf_token)) throw new Error();
      const google = await provider(signal);
      if (!google || !live() || used) return;
      google.initialize({
        client_id: client!, nonce,
        callback: async ({ credential }) => {
          if (used || !live() || !credential) return;
          used = true;
          setStatus("Verifying sign-in…");
          try {
            const response = await fetch("/api/v1/auth/google", {
              ...options, method: "POST", body: JSON.stringify({ credential }),
              headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf_token }
            });
            if (response.status === 403) { fail("This account is not authorised. Use the owner’s Google account."); return; }
            if (!response.ok || (await response.json()).authenticated !== true) throw new Error();
            if (!live()) return;
            if (!resume) { location.replace("/setup/offline"); return; }
            await access().sync(true);
            if (live()) fail("Sign-in finished. Check the device status before retrying.");
          } catch { fail(expired); }
        }
      });
      let previous = 0;
      const render = () => {
        const width = Math.min(400, host.clientWidth);
        if (width === previous || !width || !live() || used) return;
        previous = width;
        host.replaceChildren();
        google.renderButton(host, { theme: "outline", text: "continue_with", size: "large", shape: "rectangular", width });
      };
      render();
      observer = new ResizeObserver(render);
      observer.observe(host);
      setStatus("");
    }
    void load().catch(() => fail(expired));
    return () => { clearTimeout(timer); observer?.disconnect(); window.removeEventListener("pagehide", leave); request.abort(); host.replaceChildren(); };
  }, [client, online, resume, attempt]);
  if (!online) return <Copy center>Connect to the internet to sign in.</Copy>;
  if (!client) return <Copy center>Google sign-in is not configured for this build.</Copy>;
  return <View style={{ gap: 8 }}>
    <View ref={ref} style={{ minHeight: failed ? 0 : 48, alignItems: "center", justifyContent: "center" }} />
    {!!status && <Copy center alert={failed}>{status}</Copy>}
    {failed && <Action secondary label="Retry sign-in" onPress={() => retry(n => n + 1)} />}
  </View>;
}
