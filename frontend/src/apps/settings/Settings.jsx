import { useEffect, useState } from 'react';
import { Phone, Bell, ChevronRight, Clock3, Moon, Power, Headphones } from 'lucide-react';
import { api, toUint8 } from '../../api.js';
import { clickTone, unlockAudio } from '../../sound.js';
import PwaSettings from '../../PwaSettings.jsx';
import { AiProviderSettings } from './AiProviderSettings.jsx';
import { AutonomySettings } from './AutonomySettings.jsx';
import { ConversationExportSettings } from './ConversationExportSettings.jsx';
import { EngineDiagnostics } from './EngineDiagnostics.jsx';
import { AppHeader } from '../../ui/AppHeader.jsx';
import { Primary } from '../../ui/Primary.jsx';
export function Settings({ state, onBack, onChange, notify, onLogout, pwa, onUpdate, lastSync }) {
  const [cfg, setCfg] = useState({ ...state.settings }),
    [busy, setBusy] = useState(false),
    [providers, setProviders] = useState([]),
    [pushStatus, setPushStatus] = useState(null);
  async function checkPush() {
    try {
      const remote = await api('/push/status');
      const reg = await navigator.serviceWorker?.getRegistration();
      const sub = await reg?.pushManager?.getSubscription();
      const device = sub
        ? await api('/push/device-status', { method: 'POST', body: { endpoint: sub.endpoint } })
        : { registered: false, lastAccepted: null };
      setPushStatus({
        ...remote,
        ...device,
        device: !!sub,
        permission: typeof Notification === 'undefined' ? 'unsupported' : Notification.permission,
      });
    } catch (e) {
      setPushStatus({ error: e.message });
    }
  }
  useEffect(() => {
    void checkPush();
    api('/providers')
      .then(r => setProviders(r.providers))
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (pwa.online && pwa.visible) void checkPush();
  }, [pwa.online, pwa.visible]);
  async function save() {
    setBusy(true);
    try {
      await api('/settings', { method: 'PUT', body: cfg });
      await onChange();
      notify('Preferences saved.');
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function push() {
    try {
      if (
        !('serviceWorker' in navigator) ||
        !('PushManager' in window) ||
        !('Notification' in window) ||
        pwa.worker === 'failed'
      )
        throw Error('Push not supported; install the app on your Home Screen first if using iPhone.');
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') throw Error('Notification permission denied');
      const ready = await navigator.serviceWorker.ready;
      const { key } = await api('/push/public');
      if (!key) throw Error('VAPID credentials not configured on backend');
      let sub = await ready.pushManager.getSubscription();
      const newKey = toUint8(key),
        oldKey = sub?.options?.applicationServerKey;
      if (sub && oldKey && String(new Uint8Array(oldKey)) !== String(newKey)) {
        await api('/push/unsubscribe', { method: 'POST', body: { endpoint: sub.endpoint } }).catch(() => {});
        await sub.unsubscribe();
        sub = null;
      }
      sub =
        sub || (await ready.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: newKey }));
      await api('/push/subscribe', { method: 'POST', body: sub.toJSON() });
      await api('/push/test', { method: 'POST', body: { endpoint: sub.endpoint } });
      notify('Executive notifications enabled. A test alert has been queued.');
      await checkPush();
    } catch (e) {
      notify(e.message);
    }
  }
  async function disablePush() {
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      const sub = await reg?.pushManager?.getSubscription();
      if (sub) {
        await sub.unsubscribe();
        await api('/push/unsubscribe', { method: 'POST', body: { endpoint: sub.endpoint } });
      }
      for (const n of (await reg?.getNotifications?.()) || []) n.close();
      notify('Alerts disabled on this device.');
    } catch (e) {
      notify(e.message);
    } finally {
      await checkPush();
    }
  }
  async function testPush() {
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      const sub = await reg?.pushManager?.getSubscription();
      if (!sub) throw Error('Enable notifications on this device first.');
      await api('/push/test', { method: 'POST', body: { endpoint: sub.endpoint } });
      notify('Test alert queued for this device only. Delivery is not yet confirmed.');
    } catch (e) {
      notify(e.message);
    }
  }
  return (
    <>
      <AppHeader title="Settings" back={onBack} subtitle="Make this device yours" />
      <div className="settings-profile">
        <div className="brand-mini">CO</div>
        <div>
          <b>{state.world.name}</b>
          <small>Executive phone · Private world</small>
        </div>
      </div>
      <PwaSettings pwa={pwa} onUpdate={onUpdate} lastSync={lastSync} />
      <EngineDiagnostics />
      <AutonomySettings notify={notify} />
      <div className="settings-group">
        <h3>Appearance</h3>
        <div className="settings-row">
          <Moon size={20} />
          <div>
            <b>Theme</b>
            <small>Personalize the phone environment</small>
          </div>
          <select
            aria-label="Theme"
            value={cfg.theme}
            onChange={e => setCfg({ ...cfg, theme: e.target.value })}
          >
            <option value="dark">Dark</option>
            <option value="light">Light</option>
          </select>
        </div>
        <div className="settings-row">
          <Headphones size={20} />
          <div>
            <b>Call replies</b>
            <small>Who writes what characters say on calls. Switch back any time.</small>
          </div>
          <select
            aria-label="Call replies"
            value={cfg.voice_engine || 'vapi'}
            onChange={e => setCfg({ ...cfg, voice_engine: e.target.value })}
          >
            <option value="vapi">Vapi assistant</option>
            <option value="own">Our server (test)</option>
          </select>
        </div>
      </div>
      <div className="settings-group">
        <h3>Calls and quiet hours</h3>
        <label className="settings-row">
          <Moon size={20} />
          <div>
            <b>Enable quiet hours</b>
            <small>Off permits unscheduled business calls at any hour.</small>
          </div>
          <input
            type="checkbox"
            checked={!!cfg.quiet_enabled}
            onChange={e => setCfg({ ...cfg, quiet_enabled: e.target.checked })}
          />
        </label>
        {[
          ['morning', 'Morning briefing'],
          ['evening', 'Evening briefing'],
          ['quiet_start', 'Quiet hours begin'],
          ['quiet_end', 'Quiet hours end'],
        ].map(([k, label]) => (
          <label key={k} className="settings-row">
            <Clock3 size={19} />
            <div>
              <b>{label}</b>
            </div>
            <input type="time" value={cfg[k]} onChange={e => setCfg({ ...cfg, [k]: e.target.value })} />
          </label>
        ))}
        <label className="settings-row">
          <Phone size={19} />
          <div>
            <b>Maximum calls per day</b>
          </div>
          <input
            type="number"
            min="0"
            max="8"
            value={cfg.max_daily}
            onChange={e => setCfg({ ...cfg, max_daily: Number(e.target.value) })}
          />
        </label>
      </div>
      <div className="settings-group">
        <h3>Notifications</h3>
        <button className="settings-row" onClick={push}>
          <Bell size={21} />
          <div>
            <b>Enable or repair incoming alerts</b>
            <small>Register this device for executive calls and business updates</small>
          </div>
          <ChevronRight />
        </button>
        {pushStatus && (
          <p className="settings-note">
            {pushStatus.error ||
              'Permission: ' +
                pushStatus.permission +
                ' · This device: ' +
                (pushStatus.device
                  ? pushStatus.registered
                    ? 'registered to this account'
                    : 'browser subscription needs repair'
                  : 'not subscribed') +
                ' · Registered devices: ' +
                pushStatus.devices +
                ' · Server: ' +
                (pushStatus.configured ? 'configured' : 'not configured')}
          </p>
        )}
        {pushStatus?.lastAccepted && (
          <p className="settings-note">
            Last push service acceptance: {new Date(pushStatus.lastAccepted).toLocaleString()} (not proof of
            on-device display).
          </p>
        )}
        <button className="settings-row" onClick={disablePush}>
          <Bell size={21} />
          <div>
            <b>Disable alerts on this device</b>
            <small>Other registered devices remain enabled</small>
          </div>
        </button>
        <button className="settings-row" onClick={testPush}>
          <Bell size={21} />
          <div>
            <b>Send test notification</b>
            <small>Queue an alert to confirm delivery on your phone</small>
          </div>
        </button>
        <button onClick={checkPush}>Refresh notification status</button>
        <button
          onClick={async () => {
            const ok = await unlockAudio();
            if (ok) {
              clickTone();
              notify('In-app sound enabled for this session.');
            } else notify('Audio unavailable. Check browser sound permissions.');
          }}
        >
          Enable and test in-app sound
        </button>
        <p className="settings-note">
          Browser notifications cannot reliably start an audible ringtone while the app is closed. Open the
          alert to answer in-app.
        </p>
      </div>
      <AiProviderSettings notify={notify} />
      <ConversationExportSettings />
      <div className="settings-group">
        <Primary onClick={save} disabled={busy}>
          Save preferences
        </Primary>
        <button className="logout-btn" onClick={onLogout}>
          <Power size={18} /> Sign out
        </button>
      </div>
    </>
  );
}
