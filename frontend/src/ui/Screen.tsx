import { Href, router, usePathname } from "expo-router";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Image, View } from "react-native";
import { access } from "./access";
import { Google } from "./Google";
import { Action, Card, Copy, Frame, Heading, Row, Secret, Tabs, tabs } from "./shared";

function go(path: string) {
  access().dismiss();
  router.replace(path as Href);
}
function Policies() {
  return <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center" }}>
    <Action label="Terms of Service" link onPress={() => go("/terms")} />
    <Action label="Privacy Policy" link onPress={() => go("/privacy")} />
  </View>;
}

function Form({ mode }: { mode: "setup" | "locked" | "change"; }) {
  const session = access();
  const model = session.snapshot();
  const [value, edit] = useState("");
  const [repeat, confirm] = useState("");
  const [current, old] = useState("");
  const [recover, help] = useState(false);
  const setup = mode === "setup";
  const change = mode === "change";
  const unlock = mode === "locked";
  const submit = () => {
    if (model.busy || !value) return;
    if (setup) void session.create(value, repeat);
    else if (change) void session.change(current, value, repeat, recover);
    else void session.unlock(value);
    edit(""); confirm(""); old("");
  };
  return <Frame {...model} lock={change ? session.lock : undefined}
    footer={<Action label={setup ? "Prepare offline access" : change ? "Change passphrase" : "Unlock"}
      disabled={model.busy || !value || (setup && !model.online) || (!unlock && !repeat) || (change && !current)} onPress={submit} />}>
    <Heading>{setup ? "Set offline access" : change ? "Change passphrase" : "Unlock Doable"}</Heading>
    {unlock ? <Image source={require("../../assets/mascots/sit.webp")} accessible={false}
      style={{ width: "100%", height: 230 }} resizeMode="contain" /> :
      <Copy>{setup ? "Create a passphrase for this phone." : "Keep your recovery kit in a separate, safe place."}</Copy>}
    {change && <>
      <Secret label={recover ? "Recovery code from your kit" : "Current passphrase"} value={current} set={old} disabled={model.busy} />
      <Action link label={recover ? "Use current passphrase" : "Use recovery code"} onPress={() => { help(!recover); old(""); }} />
    </>}
    <Secret label={unlock ? "Local passphrase" : change ? "New passphrase" : "Passphrase"}
      placeholder="Enter passphrase" disabled={model.busy} value={value} set={edit} submit={unlock ? submit : undefined} />
    {unlock ? <>
      <Action label="Forgot passphrase?" link onPress={() => { edit(""); help(!recover); }} />
      {recover && <Card>
        <Copy>Use the recovery kit saved for this vault. Google cannot decrypt local records. Missing data cannot be restored by a key alone.</Copy>
        <Action secondary label="Use saved recovery kit" disabled={model.busy} onPress={session.chooseKit} />
      </Card>}
      <Copy success>Local unlock works offline.</Copy>
      <Copy small>Google sign-in is only required to enrol or reauthenticate.</Copy>
    </> : <>
      <Secret label="Confirm passphrase" placeholder="Repeat passphrase" disabled={model.busy} value={repeat} set={confirm} submit={submit} />
      <Copy small>Use at least 16 characters. Six random words are recommended. Save your recovery kit separately.</Copy>
      {setup && !model.online && <Copy alert>Reconnect to finish setting up this device.</Copy>}
      {setup ? <Policies /> : <Action label="Back to More" icon="back" link onPress={() => go("/more")} />}
    </>}
  </Frame>;
}

function Recovery() {
  const session = access();
  const model = session.snapshot();
  const [value, edit] = useState("");
  return <Frame {...model} lock={session.lock}>
    <Heading>Save your recovery kit</Heading>
    <Copy>Keep this file somewhere secure, separate from this phone. Anyone with the kit and the vault can read your records.</Copy>
    <Copy small>Google cannot unlock your vault. This key cannot replace missing data.</Copy>
    {model.hasKit && <Action icon="download" label="Save recovery kit" onPress={session.download} disabled={model.busy} />}
    <Copy>Choose your saved file to verify it on this device. It stays here.</Copy>
    <Action label="Verify saved kit" secondary={model.hasKit} onPress={session.chooseKit} disabled={model.busy} />
    {!model.hasKit && <>
      <Copy small>If saving was interrupted, use your passphrase to issue a new kit. An older copy can still expose the original key.</Copy>
      <Secret label="Passphrase" value={value} set={edit} disabled={model.busy} />
      <Action secondary label="Issue a new kit" disabled={model.busy || !value} onPress={() => { void session.reissue(value); edit(""); }} />
    </>}
  </Frame>;
}
function Status({ readiness }: { readiness: boolean; }) {
  const session = access();
  const m = session.snapshot();
  const count = m.summary;
  return <>
    <Heading>{readiness ? "Offline readiness" : "Sync and storage"}</Heading>
    <View>
      {readiness && <>
        <Row label="Application files" value="Offline launch and installation are not ready." />
        <Row label="Fonts and mascot assets" value="Bundled with this build. Offline cache not verified." />
      </>}
      <Row label="Local vault" value="Unlocked on this device. Recovery kit verified." />
      <Row label="Account data" value={m.data ? "Initial snapshot activated" : "Initial download pending"} />
      <Row label="Connection" value={m.online ? "Browser online" : "Offline"} />
      <Row label="Device enrolment" value={m.bound ? "Credential stored locally" : "Not yet enrolled"} />
      {!readiness && <>
        <Row label="Storage" value={m.persistent === undefined ? "Not checked" : m.persistent ? "Persistent storage granted" : "Browser may clear local storage"} />
        {count && <Row label="Pending changes" value={count.pending + " pending, " + count.conflicts + " in conflict, " + count.rejected + " rejected"} />}
        <Action link label="Check local status" disabled={m.busy} onPress={() => void session.status()} />
      </>}
    </View>
    {m.reason ? <Action label="Review paused sync" onPress={() => go("/reauthenticate")} /> :
      <Action label={m.bound ? "Sync now" : "Enrol and download"} disabled={!m.online || m.busy} onPress={() => void session.sync()} />}
    {!m.online && <Copy small>Reconnect to sync. Local access remains available.</Copy>}
    {readiness && <Action secondary label="Continue in browser" disabled={m.busy} onPress={() => { session.enter(); go("/home"); }} />}
  </>;
}

function Private({ path }: { path: string; }) {
  const session = access();
  const m = session.snapshot();
  const tab = tabs.find(t => path === "/" + t.toLowerCase()) ?? (path.startsWith("/settings") || path === "/reauthenticate" ? "More" : "Home");
  const reauth = path === "/reauthenticate";
  const readiness = m.stage === "ready" || path === "/setup/readiness";
  if (!readiness && path === "/settings/passphrase") return <Form mode="change" />;
  return <Frame {...m} lock={session.lock} navigation={!readiness &&
    <Tabs current={tab} select={t => go("/" + t.toLowerCase())} />}>
    {reauth ? <>
      <Heading>{m.reason ? "Sync paused" : "Google reauthentication"}</Heading>
      <View>
        <Row label="Local access" value="Available" />
        <Row label="Reason" value={m.reason || "Sign in online to link this device to your session."} />
      </View>
      <Copy>Continue offline or sign in online to resume sync. Pending changes stay on this device.</Copy>
      {!m.reason && m.notice ? <Action label="View sync status" onPress={() => go("/settings/sync")} /> :
        <Google resume online={m.online} />}
      <Action label="Continue offline" secondary onPress={() => { session.enter(); go("/home"); }} />
    </> : readiness || path === "/settings/sync" ? <Status readiness={readiness} /> :
      tab === "More" ? <>
        <Heading>More</Heading>
        <Action label="Sync and storage" secondary icon="sync" onPress={() => go("/settings/sync")} />
        <Action label="Offline readiness" secondary onPress={() => go("/setup/readiness")} />
        <Action label="Change passphrase" secondary onPress={() => go("/settings/passphrase")} />
        <Copy small>Doable locks after five minutes of inactivity or when hidden. Locking keeps your data and pending changes on this device.</Copy>
        <Policies />
      </> : <>
        <Heading>{tab === "Home" ? "Good morning, Miracle." : tab}</Heading>
        <Copy>{tab} is in development.</Copy>
        {m.reason ? <Action label="Review paused sync" onPress={() => go("/reauthenticate")} /> :
          <Action secondary label="Sync and storage" icon="sync" onPress={() => go("/settings/sync")} />}
      </>}
  </Frame>;
}

function Guard({ path }: { path: string; }) {
  const session = access();
  const m = session.snapshot();
  if (m.stage === "loading") return <Frame><Copy>Checking this device…</Copy></Frame>;
  if (m.stage === "unsupported") return <Frame><Heading>Vault unavailable</Heading>
    <Copy>Use a supported secure browser. Check storage access and keep any existing vault data. Setup is paused.</Copy></Frame>;
  if (path === "/terms" || path === "/privacy") {
    const back = m.stage === "setup" ? "/setup/offline" : m.stage === "open" ? "/more" : "/";
    return <Frame lock={m.stage === "open" ? session.lock : undefined}>
      <Heading>{path === "/terms" ? "Terms of Service" : "Privacy Policy"}</Heading>
      <Copy>{path === "/terms" ? "This development build is for the authorised owner. Keep a separate recovery kit. Browser storage can be cleared and offline launch is not ready."
        : "Google verifies your identity online. The encrypted local vault uses a separate passphrase. Sync sends data to the server, which can read it. Keep your passphrase and recovery kit private."}</Copy>
      <Copy small>Development information only. Final hosting, retention and release terms are pending.</Copy>
      <Action label="Back" icon="back" secondary onPress={() => go(back)} />
    </Frame>;
  }
  if (m.stage === "signin") return <Frame {...m} signin footer={<>
    <Google online={m.online} />
    <Copy center small>Internet required for first sign-in.</Copy>
    <Policies />
  </>}>
    <Heading hero>Turning your plans into habits.</Heading>
    <Copy center>Plan your 12 weeks. Build habits one day at a time.</Copy>
    <Image accessible={false} source={require("../../assets/mascots/walk.webp")} style={{ width: "100%", height: 258, marginTop: 8 }} resizeMode="contain" />
  </Frame>;
  if (m.stage === "kit") return <Recovery />;
  if (m.stage === "setup" || m.stage === "locked") return <Form mode={m.stage} />;
  return <Private path={path} />;
}
export default function Screen() {
  const session = access();
  const path = usePathname();
  const model = useSyncExternalStore(session.subscribe, session.snapshot, session.snapshot);
  useEffect(session.start, [session]);
  return <Guard key={model.epoch + ":" + model.stage + ":" + path} path={path} />;
}
