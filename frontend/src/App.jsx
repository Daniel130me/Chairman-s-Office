import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Phone, PhoneOff, Mic, MicOff, Volume2, VolumeX, ClipboardList } from 'lucide-react';
import Vapi from '@vapi-ai/web';
import { buildVapiCallConfig } from '../../lib/vapi-call-config.mjs';
import { BUILT_VERSION, isStale, liveVersion } from '../../lib/app-version.mjs';
import {
  describeVapiFailure,
  callScreenStatus,
  MID_CALL_WARNING_MESSAGE,
} from '../../lib/vapi-client-errors.mjs';
import { authClient } from '../../lib/auth/client.js';
import { api, toUint8 } from './api.js';
import { playRing, stopRing } from './sound.js';
import { usePwa } from './usePwa.js';
import { notificationIntent, liveInvite, shouldPoll } from './pwa-rules.mjs';
import { Activity } from './apps/activity/Activity.jsx';
import { Approvals } from './apps/approvals/Approvals.jsx';
import { Assistant } from './apps/assistant/Assistant.jsx';
import { Boardroom } from './apps/board/Boardroom.jsx';
import { Meeting } from './apps/board/Meeting.jsx';
import { Calendar } from './apps/calendar/Calendar.jsx';
import { CalendarEvent } from './apps/calendar/CalendarEvent.jsx';
import { ContactView } from './apps/contacts/ContactView.jsx';
import { Contacts } from './apps/contacts/Contacts.jsx';
import { Deals } from './apps/deals/Deals.jsx';
import { Document } from './apps/documents/Document.jsx';
import { Documents } from './apps/documents/Documents.jsx';
import { Employees } from './apps/employees/Employees.jsx';
import { FamilyOffice } from './apps/family/FamilyOffice.jsx';
import { Finance } from './apps/finance/Finance.jsx';
import { Intelligence } from './apps/intelligence/Intelligence.jsx';
import { Inventory } from './apps/inventory/Inventory.jsx';
import { Investigations } from './apps/investigations/Investigations.jsx';
import { Acquisitions } from './apps/investments/Acquisitions.jsx';
import { Loans } from './apps/loans/Loans.jsx';
import { MailApp } from './apps/mail/MailApp.jsx';
import { MailThread } from './apps/mail/MailThread.jsx';
import { Matter } from './apps/matters/Matter.jsx';
import { Conversation } from './apps/messages/Conversation.jsx';
import { Messages } from './apps/messages/Messages.jsx';
import { WorldConversation } from './apps/messages/WorldConversation.jsx';
import { News } from './apps/news/News.jsx';
import { Operations } from './apps/operations/Operations.jsx';
import { Philanthropy } from './apps/philanthropy/Philanthropy.jsx';
import { Calls } from './apps/phone/Calls.jsx';
import { Portfolio } from './apps/portfolio/Portfolio.jsx';
import { Security } from './apps/security/Security.jsx';
import { Settings } from './apps/settings/Settings.jsx';
import { Travel } from './apps/travel/Travel.jsx';
import { Auth } from './auth/Auth.jsx';
import { Onboarding } from './auth/Onboarding.jsx';
import { Avatar } from './ui/Avatar.jsx';
import { AppDrawer } from './shell/AppDrawer.jsx';
import { HomeScreen } from './shell/HomeScreen.jsx';
import { LockScreen } from './shell/LockScreen.jsx';
import { NavigationBar } from './shell/NavigationBar.jsx';
import { NotificationSetupCard } from './shell/NotificationSetupCard.jsx';
import { NotificationShade } from './shell/NotificationShade.jsx';
import { RecentApps } from './shell/RecentApps.jsx';
import { StatusBar } from './shell/StatusBar.jsx';
import { isAppId } from './apps/registry.js';
import {
  appBadges,
  clockLabel,
  shortPersonLabel,
  nextAgendaItem,
  phoneNotifications,
  recentAppSummaries,
  rememberRecentApp,
  waitingMeetingRequests,
  wealthSummary,
  weatherSummary,
} from './shell/home-data.js';
import shellStyles from './shell/shell.module.css';
import { useDeviceStatus } from './shell/useDeviceStatus.js';
import { useDrawnStatusBar } from './shell/useDrawnStatusBar.js';
import { useSystemBack } from './shell/useSystemBack.js';
import { MOTION, originOf, runMotion } from './shell/motion.js';
import { hapticTick, suppressBrowserMenu } from './shell/native-feel.js';
import { SheetHost } from './ui/sheet/SheetHost.jsx';
import { themeClass } from './theme/theme.js';
import { SheetProvider, useSheetController } from './ui/sheet/useSheet.js';
import { dayLabel } from './ui/format.js';
function App({}) {
  const [user, setUser] = useState(null),
    [world, setWorld] = useState(null),
    [loading, setLoading] = useState(true),
    [page, setPage] = useState('home'),
    [stack, setStack] = useState([]),
    [locked, setLocked] = useState(false),
    [shade, setShade] = useState(false),
    [drawer, setDrawer] = useState(false),
    [detail, setDetail] = useState(null),
    [toast, setToast] = useState(''),
    [clock, setClock] = useState(new Date()),
    [incoming, setIncoming] = useState(null),
    [ringing, setRinging] = useState(false),
    [call, setCall] = useState(null),
    [transcript, setTranscript] = useState([]),
    [muted, setMuted] = useState(false),
    [speaker, setSpeaker] = useState(true),
    [targetEventId, setTargetEventId] = useState(null);
  const pwa = usePwa(),
    [bootError, setBootError] = useState(''),
    [syncError, setSyncError] = useState(''),
    [lastSync, setLastSync] = useState(null),
    [updateDismissed, setUpdateDismissed] = useState(false),
    [notificationSetup, setNotificationSetup] = useState(null),
    [notificationSetupBusy, setNotificationSetupBusy] = useState(false);
  const sessionEpoch = useRef(0),
    requestSeq = useRef(0),
    appliedSeq = useRef(0),
    pollBusy = useRef(false),
    sessionChannel = useRef(null),
    loggingOut = useRef(false),
    sessionUser = useRef(null),
    notificationSync = useRef(false);
  const checkpointRef = useRef({ id: null, saved: 0, task: null });
  // Where the open app was launched from (its icon or Recent apps card), so Home
  // shrinks it back into the same spot. Null when it was opened some other way.
  const launchOrigin = useRef(null);
  // The open app page, and where to scroll it to after Back: a phone returns you to
  // the same place in a list, not to its top. Null when there is nothing to restore.
  const surfaceRef = useRef(null),
    restoreScroll = useRef(null);
  // Phone shell state: recently opened apps, the Recent apps screen and the quiet-hours tile.
  const [recents, setRecents] = useState([]),
    [showRecents, setShowRecents] = useState(false),
    [quietSaving, setQuietSaving] = useState(false);
  const device = useDeviceStatus(),
    drawnStatusBar = useDrawnStatusBar(),
    sheet = useSheetController();
  const vapiRef = useRef(null),
    transcriptRef = useRef([]),
    callRef = useRef(null),
    dialingRef = useRef(false),
    finishingRef = useRef(false),
    lastInvite = useRef(null),
    targetInvite = useRef(null),
    knownInviteIds = useRef(new Set()),
    toastTimer = useRef(null),
    callStartTimer = useRef(null),
    callOutcomeRef = useRef(null),
    callFailureReasonRef = useRef(''),
    callFailureRef = useRef(null),
    vapiCallIdRef = useRef(null),
    updatePendingRef = useRef(false),
    callConnectedRef = useRef(false);
  const notify = s => {
    setToast(s);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 4500);
  };
  const reload = async () => {
    const epoch = sessionEpoch.current,
      seq = ++requestSeq.current;
    try {
      const r = await api('/state');
      if (epoch !== sessionEpoch.current || loggingOut.current) return r.state;
      if (seq >= appliedSeq.current) {
        if (sessionUser.current && sessionUser.current !== r.user.id) clearSession();
        sessionUser.current = r.user.id;
        appliedSeq.current = seq;
        setUser(r.user);
        setWorld(r.state);
        setLastSync(Date.now());
        setSyncError('');
      }
      return r.state;
    } catch (e) {
      if (epoch === sessionEpoch.current && seq >= appliedSeq.current) {
        setSyncError(e.message);
        if ((e.status === 401 || e.status === 403) && sessionUser.current) {
          clearSession();
        }
      }
      throw e;
    }
  };
  async function refreshNotificationSetup() {
    try {
      const remote = await api('/push/status');
      // The reason alerts are unavailable is for the owner, not the player's home screen.
      if (remote.configured === false) console.warn('[alerts] push not configured:', remote.configurationIssue);
      const registration = await navigator.serviceWorker?.getRegistration();
      const subscription = await registration?.pushManager?.getSubscription();
      const device = subscription
        ? await api('/push/device-status', { method: 'POST', body: { endpoint: subscription.endpoint } })
        : { registered: false, lastAccepted: null };
      setNotificationSetup({
        ...remote,
        ...device,
        device: !!subscription,
        permission: typeof Notification === 'undefined' ? 'unsupported' : Notification.permission,
      });
    } catch (error) {
      console.warn('[alerts] status check failed:', error.message);
      setNotificationSetup({
        error: 'Couldn’t check alerts on this phone. Try again in a moment.',
        permission: typeof Notification === 'undefined' ? 'unsupported' : Notification.permission,
      });
    }
  }
  async function enableNotifications() {
    if (notificationSetupBusy) return;
    setNotificationSetupBusy(true);
    try {
      if (
        !('serviceWorker' in navigator) ||
        !('PushManager' in window) ||
        !('Notification' in window) ||
        pwa.worker === 'failed'
      )
        throw Error(
          'This browser has not registered the office service worker. Update or reinstall the PWA, then try again.',
        );
      const permission = await Notification.requestPermission();
      if (permission !== 'granted')
        throw Error(
          permission === 'denied'
            ? 'Notifications are blocked in your browser settings. Allow them for Chairman’s Office, then retry.'
            : 'Notification permission was not granted.',
        );
      const registration = await navigator.serviceWorker.ready;
      const { key } = await api('/push/public');
      if (!key) throw Error('The server does not have a valid notification key pair yet.');
      let subscription = await registration.pushManager.getSubscription();
      const newKey = toUint8(key),
        oldKey = subscription?.options?.applicationServerKey;
      if (subscription && oldKey && String(new Uint8Array(oldKey)) !== String(newKey)) {
        await api('/push/unsubscribe', { method: 'POST', body: { endpoint: subscription.endpoint } }).catch(
          () => {},
        );
        await subscription.unsubscribe();
        subscription = null;
      }
      subscription =
        subscription ||
        (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: newKey }));
      await api('/push/subscribe', { method: 'POST', body: subscription.toJSON() });
      await api('/push/test', { method: 'POST', body: { endpoint: subscription.endpoint } });
      await refreshNotificationSetup();
      notify('Notifications enabled. A test alert has been queued for this phone.');
    } catch (error) {
      notify(error.message || 'Unable to enable notifications.');
      await refreshNotificationSetup();
    } finally {
      setNotificationSetupBusy(false);
    }
  }
  function clearSession() {
    sessionEpoch.current++;
    sessionUser.current = null;
    stopRing();
    clearTimeout(callStartTimer.current);
    callStartTimer.current = null;
    callConnectedRef.current = false;
    callOutcomeRef.current = null;
    callFailureReasonRef.current = '';
    callRef.current = null;
    try {
      vapiRef.current?.stop();
    } catch {}
    vapiRef.current = null;
    setCall(null);
    setIncoming(null);
    setRinging(false);
    transcriptRef.current = [];
    setTranscript([]);
    lastInvite.current = null;
    targetInvite.current = null;
    setTargetEventId(null);
    setUser(null);
    setWorld(null);
    setLastSync(null);
    setSyncError('');
    home();
  }
  async function boot() {
    setLoading(true);
    setBootError('');
    try {
      await reload();
    } catch (e) {
      if (e.status !== 401 && e.status !== 403) setBootError(e.message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    if (!pwa.update) setUpdateDismissed(false);
  }, [pwa.update]);
  function updateApp() {
    if (callRef.current || dialingRef.current || incoming || page === 'meeting') {
      notify('Finish your call or leave the boardroom before updating.');
      return;
    }
    sheet
      .confirm({
        title: 'Update your phone?',
        message: 'Save any unfinished work first. Updating reloads your phone.',
        confirmLabel: 'Update now',
      })
      .then(ok => {
        if (ok) pwa.applyUpdate();
      });
  }
  useEffect(() => {
    const url = new URL(window.location.href);
    const intent = notificationIntent({
      inviteId: url.searchParams.get('invite'),
      eventId: url.searchParams.get('event'),
      target: url.searchParams.get('app'),
    });
    targetInvite.current = intent.inviteId;
    if (intent.eventId) {
      setTargetEventId(intent.eventId);
      setPage(intent.target);
    } else if (url.searchParams.has('app')) setPage(intent.target);
    if (url.searchParams.has('invite') || url.searchParams.has('event') || url.searchParams.has('app')) {
      for (const key of ['invite', 'event', 'app']) url.searchParams.delete(key);
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    }
    if ('BroadcastChannel' in window) {
      const channel = new BroadcastChannel('co-session');
      sessionChannel.current = channel;
      channel.onmessage = e => {
        if (e.data?.type === 'SIGNED_OUT') {
          clearSession();
          setBootError('');
          setLoading(false);
        }
      };
      return () => {
        channel.close();
        sessionChannel.current = null;
      };
    }
  }, []);
  useEffect(() => {
    void boot();
    return () => {
      sessionEpoch.current++;
      stopRing();
    };
  }, []);
  useEffect(() => {
    if (!user?.id || !pwa.online || !pwa.visible) return;
    let stopped = false;
    const check = () => {
      if (!stopped) void refreshNotificationSetup();
    };
    check();
    const timer = setInterval(check, 60000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [user?.id, pwa.online, pwa.visible, pwa.worker]);
  useEffect(() => {
    if (!pwa.visible) return;
    setClock(new Date());
    const timer = setInterval(() => setClock(new Date()), 1000);
    return () => clearInterval(timer);
  }, [pwa.visible]);
  useEffect(() => {
    if (!bootError) return;
    const retry = () => void boot();
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [bootError]);
  useEffect(() => {
    if (!user?.id || !pwa.online || !pwa.visible) return;
    const activate = () => api('/engine/activate', { method: 'POST', body: {} }).catch(() => {});
    activate();
    const watchdog = setInterval(activate, 5 * 60 * 1000);
    return () => clearInterval(watchdog);
  }, [user?.id, pwa.online, pwa.visible]);
  useEffect(() => {
    if (!user?.id || !world || !pwa.online || !pwa.visible) return;
    let stopped = false;
    const refresh = async () => {
      if (stopped || pollBusy.current || navigator.onLine === false || document.visibilityState !== 'visible')
        return;
      pollBusy.current = true;
      try {
        await reload();
      } catch {
      } finally {
        pollBusy.current = false;
      }
    };
    void refresh();
    const t = setInterval(refresh, 20000);
    window.addEventListener('pageshow', refresh);
    return () => {
      stopped = true;
      clearInterval(t);
      window.removeEventListener('pageshow', refresh);
    };
  }, [user?.id, !!world, pwa.online, pwa.visible]);
  useEffect(() => {
    const onMessage = e => {
      if (e.data?.type !== 'EXECUTIVE_REFRESH') return;
      const intent = notificationIntent(e.data);
      e.ports?.[0]?.postMessage({ type: 'EXECUTIVE_REFRESH_ACK' });
      if (intent.inviteId) targetInvite.current = intent.inviteId;
      if (intent.eventId || !intent.inviteId) {
        setTargetEventId(intent.eventId);
        setPage(intent.target);
        setStack([]);
        setDetail(null);
        setLocked(false);
      }
      if (user?.id && navigator.onLine !== false) {
        notificationSync.current = !!intent.inviteId;
        reload()
          .catch(() => {})
          .finally(() => {
            notificationSync.current = false;
          });
      }
    };
    navigator.serviceWorker?.addEventListener('message', onMessage);
    return () => navigator.serviceWorker?.removeEventListener('message', onMessage);
  }, [user?.id]);
  useEffect(() => {
    knownInviteIds.current = new Set((world?.invites || []).map(invite => invite.id));
  }, [world?.invites]);
  useEffect(() => {
    if (!user || !world || !pwa.online || !pwa.visible) return;
    let stopped = false,
      checking = false;
    const poll = async () => {
      if (
        stopped ||
        !shouldPoll({
          online: navigator.onLine !== false,
          visible: document.visibilityState === 'visible',
          activeCall: !!callRef.current,
          checking: checking || pollBusy.current,
        })
      )
        return;
      checking = true;
      try {
        const result = await api('/invites/pending');
        if (!stopped && result.invites?.some(invite => !knownInviteIds.current.has(invite.id)))
          await reload();
      } catch {
      } finally {
        checking = false;
      }
    };
    const timer = setInterval(poll, 3000);
    poll();
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [user?.id, !!world, pwa.online, pwa.visible]);
  useEffect(() => {
    if (!world || call || !pwa.visible || !pwa.online || syncError || notificationSync.current) return;
    const active = world.invites?.find(x => x.id === incoming?.id);
    if (incoming && !liveInvite(active)) {
      stopRing();
      setRinging(false);
      setIncoming(null);
    }
    const due = (world.invites || []).filter(x => liveInvite(x));
    const target = targetInvite.current ? due.find(x => x.id === targetInvite.current) : null;
    if (targetInvite.current && !target) {
      targetInvite.current = null;
      setPage('activity');
      setDetail(null);
      setStack([]);
      notify('This call invitation is no longer available. Check your Activity timeline.');
    }
    if (incoming && liveInvite(active) && (!target || target.id === incoming.id)) return;
    if (target && target.id !== incoming?.id) {
      stopRing();
      lastInvite.current = null;
      targetInvite.current = null;
    }
    const invite = target || due[0];
    if (invite && lastInvite.current !== invite.id) {
      lastInvite.current = invite.id;
      setIncoming(invite);
    }
  }, [world?.invites, call, clock, incoming, pwa.visible, pwa.online, syncError]);
  useEffect(() => {
    if (!incoming || call || !pwa.visible || !pwa.online || syncError || !liveInvite(incoming)) {
      stopRing();
      setRinging(false);
      return;
    }
    setRinging(true);
    playRing();
    try {
      navigator.vibrate?.([250, 150, 250, 150, 350]);
    } catch {}
    return () => {
      stopRing();
      try {
        navigator.vibrate?.(0);
      } catch {}
    };
  }, [incoming?.id, call, pwa.visible, pwa.online, syncError]);
  // Keep an installed app on the live version. Checks run on returning to the app and every
  // 10 minutes, never during a call; a pending update is applied when it is safe.
  useEffect(() => {
    let stopped = false;
    async function check(applyNow) {
      const live = await liveVersion();
      if (stopped || !isStale(BUILT_VERSION, live)) return;
      updatePendingRef.current = true;
      if (applyNow && !callRef.current && !dialingRef.current) window.location.reload();
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') void check(true);
    };
    document.addEventListener('visibilitychange', onVisible);
    void check(true);
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void check(false);
    }, 600000);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', onVisible);
      clearInterval(timer);
    };
  }, []);
  // The state change behind every move to a page. Call it inside runMotion (see go).
  function navigateTo(dest, entry = null) {
    const scroll = page === 'home' ? 0 : surfaceRef.current?.scrollTop || 0;
    setStack(s => [...s, { page, detail, scroll }]);
    setPage(dest);
    setDetail(entry);
    setDrawer(false);
    setShade(false);
    setShowRecents(false);
    if (isAppId(dest)) setRecents(r => rememberRecentApp(r, dest));
  }
  // Opens a page. From the home screen it is an app opening: it grows out of
  // `fromElement` (the icon or card tapped) when there is one. Inside an app it
  // slides in as the next page.
  function go(dest, entry = null, fromElement = null) {
    const opening = page === 'home';
    const origin = opening ? originOf(fromElement) : null;
    if (opening) launchOrigin.current = origin;
    runMotion(opening ? MOTION.OPEN : MOTION.FORWARD, () => navigateTo(dest, entry), origin);
  }
  // Opens a page from the shade or a notification, unlocking the phone on the way.
  function goFromShade(dest, entry = null) {
    const kind = locked ? MOTION.UNLOCK : page === 'home' ? MOTION.OPEN : MOTION.FORWARD;
    if (page === 'home') launchOrigin.current = null;
    runMotion(kind, () => {
      setLocked(false);
      navigateTo(dest, entry);
    });
  }
  // A step back inside an app slides the previous page in; the last step leaves for home.
  function back() {
    if (page === 'home') return;
    const leavingApp = !stack.length || stack[stack.length - 1].page === 'home';
    runMotion(leavingApp ? MOTION.CLOSE : MOTION.BACK, stepBack, leavingApp ? launchOrigin.current : null);
  }
  function stepBack() {
    setStack(s => {
      const n = [...s],
        last = n.pop();
      if (last) {
        restoreScroll.current = last.scroll || null;
        setPage(last.page);
        setDetail(last.detail);
      } else {
        setPage('home');
        setDetail(null);
      }
      return n;
    });
  }
  function home() {
    const leavingApp = page !== 'home';
    if (!leavingApp && !drawer && !shade && !showRecents) return;
    runMotion(leavingApp ? MOTION.CLOSE : MOTION.OVERLAY, () => {
      setPage('home');
      setStack([]);
      setDetail(null);
      setDrawer(false);
      setShade(false);
      setShowRecents(false);
    }, leavingApp ? launchOrigin.current : null);
  }
  // Recent apps: the chosen app grows out of its card.
  function openRecent(id, fromElement) {
    const origin = originOf(fromElement);
    launchOrigin.current = origin;
    runMotion(MOTION.OPEN, () => navigateTo(id), origin);
  }
  // Drawer, shade and Recent apps open and close with their own slide or fade.
  const overlay = update => runMotion(MOTION.OVERLAY, update);
  // Back closes whatever sits on top first (shade, drawer, recent apps), then steps back through pages.
  function systemBack() {
    if (sheet.request) {
      sheet.cancel();
      return;
    }
    if (shade) {
      overlay(() => setShade(false));
      return;
    }
    if (showRecents) {
      overlay(() => setShowRecents(false));
      return;
    }
    if (drawer) {
      overlay(() => setDrawer(false));
      return;
    }
    back();
  }
  async function toggleQuietHours() {
    if (quietSaving) return;
    setQuietSaving(true);
    try {
      await api('/settings', { method: 'PUT', body: { quiet_enabled: !world?.settings?.quiet_enabled } });
      await reload();
    } catch (e) {
      notify(e.message);
    } finally {
      setQuietSaving(false);
    }
  }
  function openNotification(notification) {
    goFromShade(notification.target.page, notification.target.detail || null);
  }
  async function logout() {
    if (loggingOut.current) return;
    loggingOut.current = true;
    try {
      try {
        const registration = await navigator.serviceWorker?.getRegistration();
        const sub = await registration?.pushManager?.getSubscription();
        if (sub) {
          await api('/push/unsubscribe', { method: 'POST', body: { endpoint: sub.endpoint } }).catch(
            () => {},
          );
          await sub.unsubscribe().catch(() => {});
        }
        for (const n of (await registration?.getNotifications?.()) || []) n.close();
      } catch {}
      const result = await authClient.signOut();
      if (result.error) throw Error(result.error.message);
      clearSession();
      sessionChannel.current?.postMessage({ type: 'SIGNED_OUT' });
    } catch (e) {
      notify(e.message || 'Unable to sign out');
    } finally {
      loggingOut.current = false;
    }
  }
  async function decline() {
    if (!incoming) return;
    try {
      await api(`/invites/${incoming.id}/decline`, { method: 'POST', body: {} });
      stopRing();
      setRinging(false);
      setIncoming(null);
      await reload();
    } catch (e) {
      notify(e.message);
    }
  }
  // A second tap cannot start another connection while the first is connecting.
  async function connect(c, inviteId) {
    if (!c || dialingRef.current || callRef.current) return;
    // A newer version is live: load it first so the call uses current behaviour (no network wait here).
    if (updatePendingRef.current) {
      notify('Updating to the latest version. Please call again in a moment.');
      window.location.reload();
      return;
    }
    dialingRef.current = true;
    stopRing();
    setRinging(false);
    try {
      const data = await api('/calls/start', { method: 'POST', body: { contactId: c.id, inviteId } });
      if (data.unavailable) {
        notify(c.name + ' is unavailable. You can leave a message.');
        go('conversation', { ...c, missedCallId: data.call.id });
        await reload();
        return;
      }
      callRef.current = data.call.id;
      checkpointRef.current = { id: data.call.id, saved: 0, task: null };
      callOutcomeRef.current = null;
      callFailureReasonRef.current = '';
      callConnectedRef.current = false;
      clearTimeout(callStartTimer.current);
      callStartTimer.current = null;
      transcriptRef.current = [];
      setTranscript([]);
      setCall({ ...data, contact: c, live: false });
      setIncoming(null);
      await startVapi(data, c);
    } catch (e) {
      notify(e.message);
      setIncoming(null);
      reload().catch(() => {});
    } finally {
      dialingRef.current = false;
    }
  }
  async function answer() {
    await connect(
      world.contacts.find(x => x.id === incoming?.contact_id),
      incoming?.id,
    );
  }
  async function dial(c) {
    await connect(c, null);
  }
  function failVapiConnection(event) {
    if (!callRef.current || callOutcomeRef.current === 'failed') return;
    const failure = describeVapiFailure(event);
    callOutcomeRef.current = 'failed';
    callFailureReasonRef.current = failure.summary;
    callFailureRef.current = { type: failure.type, stage: failure.stage, detail: failure.detail };
    clearTimeout(callStartTimer.current);
    callStartTimer.current = null;
    console.error('[Vapi] call connection failed', {
      type: failure.type,
      stage: failure.stage,
      detail: failure.detail,
    });
    notify(failure.userMessage);
    void finishVoice(true, 'failed', failure.summary);
  }
  async function startVapi(data, c) {
    const key = process.env.NEXT_PUBLIC_VAPI_PUBLIC_KEY;
    const assistant = data.assistantId || process.env.NEXT_PUBLIC_VAPI_ASSISTANT_ID;
    if (!key || !assistant) {
      failVapiConnection({
        type: 'configuration-error',
        stage: 'configuration',
        error: 'The production Vapi public key or assistant ID is missing.',
      });
      return;
    }
    try {
      const v = new Vapi(key);
      vapiRef.current = v;
      const markConnected = () => {
        callConnectedRef.current = true;
        clearTimeout(callStartTimer.current);
        callStartTimer.current = null;
        setCall(t =>
          t ? { ...t, live: true, connectionStage: 'connected', connectionStatus: 'completed' } : t,
        );
      };
      v.on('call-start', markConnected);
      v.on('call-start-success', markConnected);
      v.on('call-start-progress', event => {
        if (!callConnectedRef.current)
          setCall(t =>
            t
              ? {
                  ...t,
                  connectionStage: event?.stage || 'initialization',
                  connectionStatus: event?.status || 'started',
                }
              : t,
          );
      });
      v.on('call-start-failed', event => failVapiConnection(event));
      v.on('message', m => {
        if (m.type === 'transcript' && m.transcriptType === 'final') {
          transcriptRef.current = [
            ...transcriptRef.current,
            { role: m.role || 'speaker', text: m.transcript, at: new Date().toISOString() },
          ];
          setTranscript(transcriptRef.current);
        }
      });
      v.on('error', event => {
        const failure = describeVapiFailure(event);
        console.warn('[Vapi] client error', {
          type: failure.type,
          stage: failure.stage,
          detail: failure.detail,
          recoverable: failure.recoverable,
        });
        // Vapi 3.x also emits error events for non-fatal audio observers. Do not
        // tear down a call that has already connected for a recoverable warning.
        if (failure.recoverable) return;
        if (callConnectedRef.current) {
          notify(MID_CALL_WARNING_MESSAGE);
          return;
        }
        failVapiConnection(event);
      });
      v.on('call-end', () => {
        clearTimeout(callStartTimer.current);
        callStartTimer.current = null;
        const failed = callOutcomeRef.current === 'failed';
        void finishVoice(false, failed ? 'failed' : 'completed', failed ? callFailureReasonRef.current : '');
      });

      // One shared builder (lib/vapi-call-config.mjs) so the exact request can be validated against Vapi.
      const { overrides, systemPrompt, injectSystemPrompt } = buildVapiCallConfig({
        data,
        contact: c,
        chairmanName: user?.name,
        origin: window.location.origin,
        modelProvider: process.env.NEXT_PUBLIC_VAPI_MODEL_PROVIDER,
        modelName: process.env.NEXT_PUBLIC_VAPI_MODEL,
      });
      // Do not label the call connected until the SDK confirms the live session.
      callStartTimer.current = setTimeout(() => {
        if (!callConnectedRef.current && callRef.current)
          failVapiConnection({
            type: 'connection-timeout',
            stage: 'daily-call-join',
            error: 'Vapi did not confirm a live audio connection within 22 seconds.',
          });
      }, 22000);
      const session = await v.start(assistant, overrides);
      vapiCallIdRef.current = typeof session?.id === 'string' ? session.id : null;
      if (!session && !callConnectedRef.current)
        failVapiConnection({
          type: 'empty-session',
          stage: 'web-call-creation',
          error: 'Vapi returned no active web-call session.',
        });
      // Context injection is useful but must not terminate an otherwise live call.
      if (injectSystemPrompt)
        try {
          v.send({
            type: 'add-message',
            message: {
              role: 'system',
              content:
                'IMPORTANT: The following call-specific instructions supersede any conflicting saved Vapi assistant identity or prompt. ' +
                systemPrompt,
            },
            triggerResponseEnabled: false,
          });
        } catch (error) {
          console.warn('[Vapi] call context injection failed', String(error?.message || error).slice(0, 180));
        }
    } catch (error) {
      failVapiConnection({
        type: 'client-start-error',
        stage: 'web-call-creation',
        error: error?.message || 'Unable to start Vapi web call.',
      });
    }
  }
  // Keep the transcript in memory until Neon confirms it was saved. Hang up again to retry.
  async function saveCallCheckpoint(id) {
    const checkpoint = checkpointRef.current;
    if (checkpoint.id !== id) return;
    if (checkpoint.task) await checkpoint.task;
    if (checkpointRef.current !== checkpoint || callRef.current !== id) return;
    const task = (async () => {
      const snapshot = transcriptRef.current
        .slice(0, 150)
        .filter(x => typeof x.text === 'string' && x.text.trim())
        .map(x => ({
          role: String(x.role || 'speaker').slice(0, 30),
          text: x.text.slice(0, 3000),
          at: x.at,
        }));
      do {
        const offset = checkpoint.saved;
        const r = await api('/calls/' + id + '/checkpoint', {
          method: 'POST',
          body: { offset, transcript: snapshot.slice(offset, offset + 4) },
        });
        if (r.status !== 'active') return;
        if (r.saved < offset || (r.saved === offset && offset < snapshot.length))
          throw Error('Transcript checkpoint was not accepted');
        checkpoint.saved = r.saved;
      } while (checkpoint.saved < snapshot.length);
    })();
    checkpoint.task = task;
    try {
      await task;
    } finally {
      if (checkpoint.task === task) checkpoint.task = null;
    }
  }
  async function finishVoice(stop, status = 'completed', failureReason = '') {
    if (finishingRef.current || !callRef.current) return;
    finishingRef.current = true;
    clearTimeout(callStartTimer.current);
    callStartTimer.current = null;
    callConnectedRef.current = false;
    setCall(t => (t ? { ...t, live: false } : t));
    try {
      if (stop) {
        try {
          vapiRef.current?.stop();
        } catch {}
      }
      vapiRef.current = null;
      await saveCallCheckpoint(callRef.current);
      await api('/calls/' + callRef.current + '/end', {
        method: 'POST',
        body: {
          transcript: [],
          status,
          failureReason,
          failure: status === 'failed' ? callFailureRef.current : null,
          vapiCallId: vapiCallIdRef.current,
        },
      });
      callRef.current = null;
      callOutcomeRef.current = null;
      callFailureReasonRef.current = '';
      callFailureRef.current = null;
      vapiCallIdRef.current = null;
      setCall(null);
      transcriptRef.current = [];
      setTranscript([]);
      reload().catch(() => {});
    } catch (e) {
      notify('Call ended. Tap hang up again to retry saving the transcript.');
    } finally {
      finishingRef.current = false;
    }
  }
  async function hangup() {
    await finishVoice(true);
  }
  useEffect(() => {
    if (!call?.call?.id) return;
    const id = call.call.id;
    const save = () => {
      if (callRef.current !== id) return;
      saveCallCheckpoint(id).catch(() => {});
    };
    save();
    const timer = setInterval(save, 15000);
    window.addEventListener('online', save);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', save);
    };
  }, [call?.call?.id]);
  // Back to a page: put its scroll position back before the browser paints it (and,
  // during a transition, before the new picture is taken).
  useLayoutEffect(() => {
    if (restoreScroll.current === null) return;
    if (surfaceRef.current) surfaceRef.current.scrollTop = restoreScroll.current;
    restoreScroll.current = null;
  }, [page, detail]);
  useSystemBack({
    canGoBack: !!sheet.request || (!locked && (shade || drawer || showRecents || page !== 'home')),
    onBack: systemBack,
    blocked: !!(call || incoming),
  });
  const currentContact = contact => world?.contacts?.find(c => c.id === contact);
  const pending = world?.invites?.filter(x => liveInvite(x)) || [];
  const chief = world?.contacts?.find(x => x.title === 'Chief of Staff');
  const chiefName = chief?.name || 'Chief of Staff';
  // Under the dock and drawer icon: the first name, as a phone labels a contact shortcut.
  const chiefLabel = shortPersonLabel(chief?.name) || undefined;
  // The shell's clock (status bar, lock and home) follows the phone's locale, without AM/PM.
  const hour = clockLabel(clock, undefined, { withPeriod: false });
  if (loading)
    return (
      <div className="boot-screen">
        <div className="boot-mark">CO</div>
        <div className="boot-name">CHAIRMAN'S OFFICE</div>
        <div className="boot-caption">Your private executive world</div>
        <div className="boot-loader" />
      </div>
    );
  if (bootError && !user)
    return (
      <div className="boot-screen">
        <div className="boot-mark">CO</div>
        <div className="boot-name">OFFICE CONNECTION</div>
        <p role="alert">{bootError}</p>
        <button className="primary-btn" onClick={boot}>
          Reconnect
        </button>
        <p>Private data has not been loaded. Your session may still be valid.</p>
      </div>
    );
  if (!user) return <Auth onAuth={() => reload().then(() => setLoading(false))} notify={notify} />;
  if (!world)
    return (
      <Onboarding
        user={user}
        onDone={() =>
          reload().then(() => {
            setLocked(true);
            notify('Your executive world is ready.');
          })
        }
        notify={notify}
      />
    );
  const notifications = phoneNotifications(world, pending),
    badges = appBadges(world, pending),
    dateLabel = dayLabel(clock),
    weather = weatherSummary(world);
  const onWallpaper = locked || page === 'home';
  const quietHours = {
    enabled: !!world.settings?.quiet_enabled,
    start: String(world.settings?.quiet_start || '').slice(0, 5),
    end: String(world.settings?.quiet_end || '').slice(0, 5),
    saving: quietSaving,
  };
  const nextItem = nextAgendaItem(world, clock.getTime());
  return (
    <SheetProvider value={sheet}>
      <div className={'phone-environment ' + themeClass(world.settings)} onContextMenu={suppressBrowserMenu}>
        <div
          className={
            'phone-screen' +
            (drawnStatusBar ? '' : ' system-status-bar') +
            (onWallpaper ? ' ' + shellStyles.wallpaper : '')
          }
        >
          {drawnStatusBar && (
            <StatusBar
              time={hour}
              network={device.network}
              battery={device.battery}
              onDark={onWallpaper}
              onOpenShade={() => overlay(() => setShade(true))}
            />
          )}
          {(!pwa.online || syncError) && (
            <div className="pwa-connection" role="status">
              {!pwa.online
                ? 'Offline · showing what was last loaded'
                : 'Connection interrupted · ' + syncError}
              {lastSync ? ' · Last sync ' + new Date(lastSync).toLocaleTimeString() : ''}
              <button onClick={() => reload().catch(() => {})} disabled={!pwa.online}>
                Retry
              </button>
            </div>
          )}
          {locked ? (
            <LockScreen
              time={hour}
              dateLabel={dateLabel}
              weather={weather}
              notifications={notifications}
              now={clock.getTime()}
              onUnlock={() => {
                hapticTick();
                runMotion(MOTION.UNLOCK, () => setLocked(false));
              }}
              onOpenNotification={openNotification}
            />
          ) : (
            <>
              {page === 'home' ? (
                <HomeScreen
                  time={hour}
                  dateLabel={dateLabel}
                  weather={weather}
                  wealth={wealthSummary(world)}
                  nextItem={nextItem}
                  meetingRequests={waitingMeetingRequests(world)}
                  badges={badges}
                  chiefName={chiefName}
              chiefLabel={chiefLabel}
                  onOpenApp={(id, from) => go(id, null, from)}
                  onOpenNext={() =>
                    nextItem.kind === 'meeting'
                      ? go('meeting', nextItem.record)
                      : nextItem.kind === 'call'
                        ? go('calendar')
                        : go('calendar-event', {
                          ...nextItem.record,
                          calendarType: 'appointment',
                          start_at: nextItem.record.starts_at,
                        })
                  }
                  onOpenDrawer={() => overlay(() => setDrawer(true))}
                  onOpenShade={() => overlay(() => setShade(true))}
                  notice={
                    notificationSetup && !notificationSetup.registered ? (
                      <NotificationSetupCard
                        setup={notificationSetup}
                        busy={notificationSetupBusy}
                        onEnable={enableNotifications}
                      />
                    ) : null
                  }
                />
              ) : (
                <div className="app-surface" data-screen="" ref={surfaceRef} key={page + String(detail?.id || '')}>
                  {page === 'phone' && (
                    <Calls
                      state={world}
                      onBack={back}
                      openContact={c => go('contact', c)}
                      onDial={dial}
                      onMessage={c => go('conversation', c)}
                      onOpenGroup={c => go('world-conversation', c)}
                    />
                  )}
                  {page === 'contacts' && (
                    <Contacts state={world} onBack={back} openContact={c => go('contact', c)} />
                  )}
                  {page === 'contact' && (
                    <ContactView
                      c={detail}
                      state={world}
                      onBack={back}
                      onCall={dial}
                      onMessage={() => go('conversation', detail)}
                      onEmail={() => go('mail-thread', detail)}
                      onOpenGroup={c => go('world-conversation', c)}
                      onVoice={async ids => {
                        await api(`/contacts/${detail.id}/voice`, { method: 'PUT', body: ids });
                        notify('Voice identity saved');
                        await reload();
                      }}
                    />
                  )}
                  {page === 'messages' && (
                    <Messages
                      state={world}
                      onBack={back}
                      onOpen={c => go('conversation', c)}
                      onGroupOpen={c => go('world-conversation', c)}
                      onChange={reload}
                      notify={notify}
                    />
                  )}
                  {page === 'mail' && (
                    <MailApp
                      state={world}
                      onBack={back}
                      onOpen={c => go('mail-thread', c)}
                      onChange={reload}
                      notify={notify}
                    />
                  )}
                  {page === 'mail-thread' && (
                    <MailThread
                      state={world}
                      contact={detail}
                      onBack={back}
                      onChange={reload}
                      notify={notify}
                      onOpenDocument={d => go('document', d)}
                    />
                  )}
                  {page === 'conversation' && (
                    <Conversation
                      state={world}
                      contact={detail}
                      onBack={back}
                      onCall={dial}
                      onSent={reload}
                      notify={notify}
                    />
                  )}
                  {page === 'world-conversation' && (
                    <WorldConversation
                      state={world}
                      // The live record (participants, topic) once the state has it, so a
                      // group just started from a stub still shows who is in it.
                      conversation={world.worldConversations?.find(c => c.id === detail?.id) || detail}
                      onBack={back}
                      onSent={reload}
                      notify={notify}
                    />
                  )}
                  {page === 'assistant' && (
                    <Assistant
                      state={world}
                      user={user}
                      onBack={back}
                      onMessage={() =>
                        go(
                          'conversation',
                          world.contacts.find(c => c.title === 'Chief of Staff'),
                        )
                      }
                      onCall={() => dial(world.contacts.find(c => c.title === 'Chief of Staff'))}
                      onOpen={t => go('matter', t)}
                    />
                  )}
                  {page === 'calendar' && (
                    <Calendar
                      state={world}
                      openNew={detail?.newMeeting === true}
                      onNewOpened={() => setDetail(d => (d?.newMeeting ? { ...d, newMeeting: false } : d))}
                      onBack={back}
                      onChanged={reload}
                      notify={notify}
                      onCreate={async data => {
                        await api('/meetings', { method: 'POST', body: data });
                        await reload();
                        notify('Meeting scheduled');
                      }}
                      onCoordinate={async id => {
                        await api('/calendar/proposals/' + id + '/coordinate', { method: 'POST', body: {} });
                        await reload();
                        notify('Amara is coordinating with the executive now.');
                      }}
                      onChooseSlot={async (id, optionText) => {
                        await api('/calendar/proposals/' + id + '/prefer', {
                          method: 'POST',
                          body: { optionText },
                        });
                        await reload();
                        notify('Preferred time saved. Ask Amara to confirm it with the attendee.');
                      }}
                      onOpen={m =>
                        m.calendarType === 'appointment' ? go('calendar-event', m) : go('meeting', m)
                      }
                    />
                  )}
                  {page === 'calendar-event' && (
                    <CalendarEvent
                      event={detail}
                      state={world}
                      onBack={back}
                      onChanged={async () => {
                        await reload();
                        back();
                      }}
                      notify={notify}
                    />
                  )}
                  {page === 'board' && (
                    <Boardroom
                      state={world}
                      onBack={back}
                      onOpen={m => go('meeting', m)}
                      onNew={() => go('calendar', { newMeeting: true })}
                    />
                  )}
                  {page === 'meeting' && (
                    <Meeting m={detail} state={world} onBack={back} onChange={reload} notify={notify} />
                  )}
                  {page === 'finance' && (
                    <Finance state={world} onBack={back} onChange={reload} notify={notify} />
                  )}
                  {page === 'companies' && <Portfolio state={world} onBack={back} />}
                  {page === 'employees' && (
                    <Employees state={world} onBack={back} onChange={reload} notify={notify} />
                  )}
                  {page === 'activity' && (
                    <Activity
                      state={world}
                      user={user}
                      onBack={back}
                      targetEventId={targetEventId}
                      onOpen={item => {
                        if (item.threadId) {
                          const thread = world.threads.find(t => t.id === item.threadId);
                          if (thread) {
                            go('matter', thread);
                            return;
                          }
                        }
                        if (
                          ['group-message', 'colleague-call'].includes(item.kind) &&
                          item.record?.conversation_id
                        ) {
                          const conversation = (world.worldConversations || []).find(
                            c => c.id === item.record.conversation_id,
                          );
                          if (conversation) {
                            go('world-conversation', conversation);
                            return;
                          }
                        }
                        if (item.target === 'messages' || item.target === 'mail') {
                          const contact = world.contacts.find(c => c.id === item.contactId);
                          if (contact) {
                            go(item.target === 'mail' ? 'mail-thread' : 'conversation', contact);
                          } else go(item.target);
                          return;
                        }
                        if (item.target === 'phone' && item.contactId) {
                          const contact = world.contacts.find(c => c.id === item.contactId);
                          if (contact) go('contact', contact);
                          else go('phone');
                          return;
                        }
                        if (item.target === 'calendar') {
                          const event = world.calendarEvents?.find(e => e.id === item.record?.id);
                          if (event) go('calendar-event', event);
                          else go('calendar');
                          return;
                        }
                        if (item.target === 'board') {
                          const meeting = world.meetings.find(
                            m => m.id === item.meetingId || m.id === item.record?.id,
                          );
                          if (meeting) go('meeting', meeting);
                          else go('board');
                          return;
                        }
                        if (item.target === 'documents' && item.record?.id) {
                          const document = world.documents.find(d => d.id === item.record.id);
                          if (document) go('document', document);
                          else go('documents');
                          return;
                        }
                        go(item.target || 'activity', item.record || null);
                      }}
                    />
                  )}
                  {page === 'operations' && (
                    <Operations state={world} onBack={back} onChange={reload} notify={notify} />
                  )}
                  {page === 'investigations' && (
                    <Investigations state={world} onBack={back} onChange={reload} notify={notify} />
                  )}
                  {page === 'approvals' && (
                    <Approvals state={world} onBack={back} onChange={reload} notify={notify} />
                  )}
                  {page === 'family' && (
                    <FamilyOffice state={world} onBack={back} onChange={reload} notify={notify} />
                  )}
                  {page === 'travel' && (
                    <Travel state={world} onBack={back} onChange={reload} notify={notify} />
                  )}
                  {page === 'security' && (
                    <Security state={world} onBack={back} onChange={reload} notify={notify} />
                  )}
                  {page === 'giving' && (
                    <Philanthropy state={world} onBack={back} onChange={reload} notify={notify} />
                  )}
                  {page === 'inventory' && (
                    <Inventory state={world} onBack={back} onChange={reload} notify={notify} />
                  )}
                  {page === 'loans' && (
                    <Loans state={world} onBack={back} onChange={reload} notify={notify} />
                  )}
                  {page === 'acquisitions' && (
                    <Acquisitions state={world} onBack={back} onChange={reload} notify={notify} />
                  )}
                  {page === 'documents' && (
                    <Documents state={world} onBack={back} onOpen={d => go('document', d)} />
                  )}
                  {page === 'document' && (
                    <Document
                      d={detail}
                      state={world}
                      onBack={back}
                      onMessage={c => go('conversation', c)}
                      notify={async text => {
                        notify(text);
                        await reload();
                      }}
                    />
                  )}
                  {page === 'deals' && (
                    <Deals state={world} onBack={back} onChange={reload} notify={notify} />
                  )}
                  {page === 'intelligence' && (
                    <Intelligence
                      state={world}
                      onBack={back}
                      onOpen={t => go('matter', t)}
                      onChange={reload}
                      notify={notify}
                    />
                  )}
                  {page === 'news' && <News state={world} onBack={back} onRefresh={reload} notify={notify} />}
                  {page === 'matter' && (
                    <Matter t={detail} state={world} onBack={back} onChange={reload} notify={notify} />
                  )}
                  {page === 'settings' && (
                    <Settings
                      state={world}
                      onBack={back}
                      onChange={reload}
                      notify={notify}
                      onLogout={logout}
                      pwa={pwa}
                      onUpdate={updateApp}
                      lastSync={lastSync}
                    />
                  )}
                </div>
              )}
              <NavigationBar
                onWallpaper={onWallpaper}
                onRecents={() =>
                  overlay(() => {
                    setDrawer(false);
                    setShade(false);
                    setShowRecents(v => !v);
                  })
                }
                onHome={home}
                onBack={systemBack}
              />
            </>
          )}
          {shade && (
            <NotificationShade
              dateLabel={dateLabel}
              network={device.network}
              quietHours={quietHours}
              notifications={notifications}
              now={clock.getTime()}
              onClose={() => overlay(() => setShade(false))}
              onOpenNotification={openNotification}
              onToggleQuietHours={toggleQuietHours}
              onLock={() =>
                runMotion(MOTION.LOCK, () => {
                  setShade(false);
                  setLocked(true);
                })
              }
              onOpenSettings={() => goFromShade('settings')}
              onOpenHistory={() => goFromShade('activity')}
            />
          )}
          {drawer && (
            <AppDrawer
              badges={badges}
              chiefName={chiefName}
              chiefLabel={chiefLabel}
              onOpenApp={(id, from) => go(id, null, from)}
              onClose={() => overlay(() => setDrawer(false))}
            />
          )}
          {showRecents && (
            <RecentApps
              recents={recents}
              summaries={recentAppSummaries(world, pending)}
              onOpen={(id, from) => openRecent(id, from)}
              onCloseApp={id => setRecents(r => r.filter(x => x !== id))}
              onCloseAll={() =>
                overlay(() => {
                  setRecents([]);
                  setShowRecents(false);
                })
              }
              onDismiss={() => overlay(() => setShowRecents(false))}
            />
          )}
          {incoming && !call && pwa.online && !syncError && (
            <div className="call-overlay incoming">
              <div className="call-top">
                <small>INCOMING EXECUTIVE CALL</small>
                <span className="call-network">Chairman's Office · Secure line</span>
              </div>
              <div className="caller-ident">
                <div className="caller-rings">
                  <Avatar name={currentContact(incoming.contact_id)?.name || 'Executive'} size={112} />
                </div>
                <h2>{currentContact(incoming.contact_id)?.name}</h2>
                <p>{currentContact(incoming.contact_id)?.title}</p>
                <small>{currentContact(incoming.contact_id)?.company}</small>
                <div className="call-reason">{incoming.preview}</div>
              </div>
              <div className="call-actions">
                <button className="call-decline" onClick={decline}>
                  <PhoneOff />
                  <span>Decline</span>
                </button>
                <button className="call-accept" onClick={answer}>
                  <Phone />
                  <span>Answer</span>
                </button>
              </div>
            </div>
          )}
          {call && (
            <div className="call-overlay active-call">
              <div className="call-top">
                <small>{call.live ? 'CONNECTED' : 'EXECUTIVE LINE'}</small>
                <span aria-live="polite">
                  {call.live ? 'Live voice conversation' : callScreenStatus(call.connectionStage)}
                </span>
              </div>
              <div className="caller-ident">
                <Avatar name={call.contact.name} size={108} />
                <h2>{call.contact.name}</h2>
                <p>{call.contact.title}</p>
                <small>{call.contact.company}</small>
              </div>
              <div className="call-transcripts">
                {transcript.slice(-3).map((x, i) => (
                  <p key={i}>
                    <b>{x.role}:</b> {x.text}
                  </p>
                ))}
              </div>
              <div className="incall-controls">
                <button
                  onClick={() => {
                    vapiRef.current?.setMuted(!muted);
                    setMuted(!muted);
                  }}
                >
                  {muted ? <MicOff /> : <Mic />}
                  <span>Mute</span>
                </button>
                <button
                  onClick={() => {
                    setSpeaker(!speaker);
                    notify('Audio output is controlled by your device.');
                  }}
                >
                  {speaker ? <Volume2 /> : <VolumeX />}
                  <span>Speaker</span>
                </button>
                <button onClick={() => notify('Call transcript is saved securely when the call ends.')}>
                  <ClipboardList />
                  <span>Notes</span>
                </button>
              </div>
              <button className="hangup" onClick={hangup} aria-label="End call">
                <PhoneOff size={27} />
              </button>
            </div>
          )}
          {pwa.update && !updateDismissed && !call && !incoming && page === 'home' && (
            <div className="pwa-update-notice" role="status">
              Office update available<button onClick={updateApp}>Update</button>
              <button onClick={() => setUpdateDismissed(true)} aria-label="Dismiss update notice">
                Later
              </button>
            </div>
          )}
          <SheetHost controller={sheet} />
          {toast && <div className="toast">{toast}</div>}
        </div>
      </div>
    </SheetProvider>
  );
}
export default App;
