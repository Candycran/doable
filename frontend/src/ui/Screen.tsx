import { Href, router, usePathname } from "expo-router";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Image, useWindowDimensions, View } from "react-native";
import { access } from "./access";
import { PreferencesForm } from "./Preferences";
import { Backup } from "./Backup";
import { Setup } from "./Setup";
import { Conflicts } from "./Conflicts";
import { Reflection } from "./Reflection";
import { Preparation, startShell, Update, useShell } from "./Shell";
import { Planning } from "./Planning";
import { Daily } from "./Daily";
import { Google } from "./Google";
import { Action, Card, Copy, Frame, Heading, layout, MenuItem, PendingCount, Row, Secret, Tabs, tabs } from "./shared";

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
  const { height } = useWindowDimensions();
  const submit = () => {
    if (model.busy || (setup && !model.online)) return;
    if (!value || (!unlock && !repeat) || (change && !current)) {
      session.invalid(unlock ? "Enter your local passphrase." : "Complete each passphrase field.");
      return;
    }
    if (setup) void session.create(value, repeat);
    else if (change) void session.change(current, value, repeat, recover);
    else void session.unlock(value);
    edit(""); confirm(""); old("");
  };
  return <Frame {...model} lock={change ? session.lock : undefined}
    footer={<Action label={setup ? "Prepare offline access" : change ? "Change passphrase" : "Unlock"}
      disabled={model.busy || (setup && !model.online)} onPress={submit} />}>
    <Heading>{setup ? "Set offline access" : change ? "Change passphrase" : "Unlock Doable"}</Heading>
    {unlock ? <Image source={require("../../assets/mascots/sit.webp")} accessible={false}
      style={{ width: "100%", height: layout.sit(height) }} resizeMode="contain" /> :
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
      {model.alternatives && <Action secondary label="Switch local vault" disabled={model.busy} onPress={session.switchLocal} />}
      <Copy success>Unlock locally on this device.</Copy>
      <Copy small>Google is only needed to enrol or reauthenticate. Offline unlock requires the security worker to be available.</Copy>
    </> : <>
      <Secret label="Confirm passphrase" placeholder="Repeat passphrase" disabled={model.busy} value={repeat} set={confirm} submit={submit} />
      <Copy small>Use at least 16 characters. Six random words are recommended. Save your recovery kit separately.</Copy>
      {setup && !model.online && <Copy alert>Reconnect to finish setting up this device.</Copy>}
      {setup ? <Policies /> : <Action label="Back to Settings" icon="back" link onPress={() => go("/settings")} />}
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
      {readiness && <Preparation />}
      <Row label="Local vault" state={readiness ? "Ready" : undefined} value="Unlocked on this device. Recovery kit verified." />
      <Row label="Account data" state={readiness ? m.data ? "Ready" : "Pending" : undefined} value={m.data ? "Initial snapshot activated" : "Initial download pending"} />
      <Row label="Connection" value={m.online ? "Browser online" : "Offline"} />
      <Row label="Device enrolment" value={m.bound ? "Credential stored locally" : "Not yet enrolled"} />
      {!readiness && <>
        <Row label="Storage" value={m.persistent === undefined ? "Not checked" : m.persistent ? "Persistent storage granted" : "Browser may clear local storage"} />
        {count && <><PendingCount count={count.pending} /><Row label="Needs review" value={count.conflicts + " in conflict, " + count.rejected + " rejected"} /></>}
        {!!count?.conflicts && <Action secondary label="Review conflicts" onPress={() => go("/settings/sync/conflicts")} />}
        <Action link label="Check local status" disabled={m.busy} onPress={() => void session.status()} />
      </>}
    </View>
    {m.restoring ? <Action label="Authorise restored sync" onPress={() => go("/reauthenticate")} /> : m.reason ? <Action label="Review paused sync" onPress={() => go("/reauthenticate")} /> :
      <Action label={m.bound ? "Sync now" : "Enrol and download"} disabled={!m.online || m.busy} onPress={() => void session.sync()} />}
    {!m.online && <Copy small>Reconnect to sync. Local access remains available.</Copy>}
    {readiness && <Action secondary label="Continue in browser" disabled={m.busy} onPress={() => {
      session.enter(); go(m.stage === "ready" && m.data && m.bound ? "/setup/cycle" : "/home");
    }} />}
  </>;
}

function Settings() {
  const session = access();
  const m = session.snapshot();
  const [confirm, show] = useState(false);
  return <>
    <Heading>Settings</Heading>
    <View>
      <Row label="Google account" value={m.reason || "Online access requires an authorised session."} />
      <MenuItem label="Sync and storage" detail="Pending changes and connection" onPress={() => go("/settings/sync")} />
      <MenuItem label="Preferences" detail="Display, check-ins and auto-lock" onPress={() => go("/settings/preferences")} />
      <MenuItem label="Backup and restore" detail="Encrypted files and activity CSV" onPress={() => go("/settings/backup")} />
      <MenuItem label="Change passphrase" detail="Local unlock" onPress={() => go("/settings/passphrase")} />
    </View>
    <Copy small>Doable locks after {m.preferences ? m.preferences.idle + (m.preferences.idle === 1 ? " minute" : " minutes") : "five minutes"} of inactivity or when hidden. Locking keeps your data and pending changes on this device.</Copy>
    {confirm ? <>
      <Card><Copy>Signing out ends the server session and locks Doable. Pending changes stay here. Sign in again to sync them. This does not revoke this device or erase local data.</Copy></Card>
      <Action label="Sign out and lock" disabled={!m.online || m.busy} onPress={session.signOut} />
      <Action label="Cancel" link onPress={() => show(false)} />
    </> : <Action label="Sign out" secondary disabled={!m.online || m.busy} onPress={() => show(true)} />}
    {!m.online && <Copy small>Signing out of the server requires internet.</Copy>}
  </>;
}

function Private({ path }: { path: string; }) {
  const session = access();
  const m = session.snapshot();
  const shell = useShell();
  const tab = tabs.find(t => path === "/" + t.toLowerCase()) ?? (path.startsWith("/settings") || path === "/reauthenticate" ? "More" : "Home");
  const reauth = path === "/reauthenticate";
  const readiness = m.stage === "ready" || path === "/setup/readiness";
  if (!readiness && path === "/settings/sync/conflicts") return <Conflicts close={() => go("/settings/sync")} />;
  if (!readiness && ["/insights", "/reviews", "/archive"].includes(path))
    return <Reflection initial={path === "/archive" ? "archive" : path === "/reviews" ? "reviews" : "insights"} go={go} />;
  if (!readiness && ["/plan", "/goals", "/habits", "/habits/new"].includes(path))
    return <Planning initial={path === "/goals" ? "goals" : path === "/habits/new" ? "newHabit" : path === "/habits" ? "habits" : "plan"} go={go} />;
  if (!readiness && path === "/setup/cycle" && m.bound && m.data) return <Setup home={() => go("/home")} />;
  if (!readiness && (tab === "Home" || tab === "Today")) return <Daily home={tab === "Home"} go={go} />;
  if (!readiness && path === "/settings/passphrase") return <Form mode="change" />;
  return <Frame {...m} lock={session.lock} navigation={!readiness &&
    <Tabs current={tab} select={t => go("/" + t.toLowerCase())} />}>
    {path === "/settings/preferences" && !readiness ? <PreferencesForm close={() => go("/settings")} /> : path === "/settings/backup" && !readiness ? <Backup go={go} /> : path === "/settings/update" && !readiness ? <Update close={() => go("/more")} /> : reauth ? <>
      <Heading>{m.reason ? "Sync paused" : "Google reauthentication"}</Heading>
      <View>
        <Row label="Local access" value="Available" />
        <Row label="Reason" value={m.reason || "Sign in online to link this device to your session."} />
      </View>
      {m.restoring ? <Copy>Signing in authorises a new device to request audited access to missing receipts and adopt unknown changes from this restore. Only sign in if you approve. You can keep working offline.</Copy> : <Copy>Continue offline or sign in online to resume sync.</Copy>}
      {!m.restoring && !m.reason && m.notice ? <Action label="View sync status" onPress={() => go("/settings/sync")} /> :
        <Google resume online={m.online} />}
      <Action label="Continue offline" secondary onPress={() => { session.enter(); go("/home"); }} />
      <Row label="Pending changes" value="Retained on this device" />
    </> : readiness || path === "/settings/sync" ? <Status readiness={readiness} /> :
      path === "/settings" ? <Settings /> : tab === "More" ? <>
        <Heading>More</Heading>
        {shell.waiting && <Action label="App update available" onPress={() => go("/settings/update")} />}
        <View>
          <MenuItem label="Archive" detail="Past cycles and retrospectives" onPress={() => go("/archive")} />
          {m.restoring && <MenuItem label="Authorise restored sync" detail="Google sign-in required" onPress={() => go("/reauthenticate")} />}
          <MenuItem label="Settings" detail="Account and local access" onPress={() => go("/settings")} />
          <MenuItem label="Sync and storage" detail="Connection and changes" onPress={() => go("/settings/sync")} />
          <MenuItem label="Offline readiness" detail="Vault and application files" onPress={() => go("/setup/readiness")} />
          <MenuItem label="Privacy and terms" detail="Local data and online services" onPress={() => go("/privacy")} />
        </View>
        <Action secondary label="Lock Doable" onPress={session.lock} />
      </> : <>
        <Heading>{tab}</Heading>
        <Copy>{tab} is in development.</Copy>
        {m.reason ? <Action label="Review paused sync" onPress={() => go("/reauthenticate")} /> :
          <Action secondary label="Sync and storage" icon="sync" onPress={() => go("/settings/sync")} />}
      </>}
  </Frame>;
}

function Guard({ path }: { path: string; }) {
  const session = access();
  const m = session.snapshot();
  const { height } = useWindowDimensions();
  if (__DEV__ && path === "/development/controls" && m.stage === "signin") {
    return <Frame>
      <Heading>Development controls</Heading>
      <Card><Copy success>Success feedback</Copy><Copy alert>Validation feedback</Copy></Card>
      <Secret label="Disabled field" disabled value="" set={() => { }} />
      <Action label="Unavailable" disabled onPress={() => { }} />
      <Action label="Back to sign-in" icon="back" onPress={() => go("/")} />
    </Frame>;
  }
  if (m.stage === "loading") return <Frame><Copy>Checking this device…</Copy></Frame>;
  if (m.stage === "unsupported") return <Frame><Heading>Vault unavailable</Heading>
    <Copy>Use a supported secure browser. Check storage access and keep any existing vault data. Setup is paused.</Copy></Frame>;
  if (path === "/terms" || path === "/privacy") {
    const back = m.stage === "setup" ? "/setup/offline" : m.stage === "open" ? "/more" : "/";
    return <Frame lock={m.stage === "open" ? session.lock : undefined}>
      <Heading>{path === "/terms" ? "Terms of Service" : "Privacy Policy"}</Heading>
      <Copy>{path === "/terms" ? "This development build is for the authorised owner. Keep a separate recovery kit. Browser storage can be cleared. Verify offline readiness on each installed device."
        : "Google verifies your identity online. The encrypted local vault uses a separate passphrase. Sync sends data to the server, which can read it. Keep your passphrase and recovery kit private."}</Copy>
      {path === "/privacy" ? <>
        <Copy>Doable uses no advertising or analytics trackers. Online Google sign-in exchanges identity information with Google. The server verifies the authorised account and uses a session cookie. Local unlock does not sign you in.</Copy>
        <Copy>Private records and pending changes stay encrypted locally. Synchronisation sends records over HTTPS to the owner’s hosted database. The server can read them. Public application files are cached separately.</Copy>
        <Copy>Archived records, audit history and receipts are retained for recovery and duplicate prevention. Archiving and signing out do not delete them. Ask the service operator about account deletion and retained backups before removing local storage.</Copy>
      </> : <>
        <Copy>Use this personal planning service only with the authorised account. Protect your device, passphrase, recovery kit and exports. Keep encrypted backups separate from their recovery secrets.</Copy>
        <Copy>CSV downloads are readable by anyone with the file. Loss of device storage can permanently remove unsynced work. Verify synchronisation and backups before changing devices.</Copy>
      </>}
      <Copy small>Development information only. Final hosting, retention and release terms are pending.</Copy>
      <Action label={path === "/terms" ? "Privacy Policy" : "Terms of Service"} link onPress={() => go(path === "/terms" ? "/privacy" : "/terms")} />
      <Action label="Back" icon="back" secondary onPress={() => go(back)} />
    </Frame>;
  }
  if (m.stage === "signin" && path === "/restore") return <Frame><Backup go={go} fresh /></Frame>;
  if (m.stage === "signin") return <Frame {...m} signin footer={<>
    <Google online={m.online} />
    <Copy center small>Internet required for first sign-in.</Copy>
    <Action link label="Restore encrypted backup" onPress={() => go("/restore")} />
    <Policies />
  </>}>
    <Heading hero>Turning your plans into habits.</Heading>
    <View style={{ alignSelf: "center", maxWidth: layout.caption }}><Copy center>Plan your 12 weeks. Build habits one day at a time.</Copy></View>
    <Image accessible={false} source={require("../../assets/mascots/walk.webp")} style={{ width: "100%", height: layout.walk(height), marginTop: layout.gap }} resizeMode="contain" />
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
  useEffect(startShell, []);
  return <Guard key={model.epoch + ":" + model.stage + ":" + path} path={path} />;
}
