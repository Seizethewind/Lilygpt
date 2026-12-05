import { useCallback, useEffect, useRef, useState } from 'react';
import type { WorkspaceConfirmRequest } from '../agentTypes/agentTypes.ts';
import type {
  TelegramCategoryPrefs,
  TelegramChannelStatus,
  TelegramNotificationPrefs,
  WeatherLocationPref,
} from '../notificationTypes/notificationTypes.ts';
import {
  connectTelegramBot,
  disableTelegramWebhook,
  disconnectTelegramChannel,
  enableTelegramWebhook,
  fetchTelegramStatus,
  sendTelegramNotification,
  verifyTelegramPairing,
} from './telegramService.ts';

const MAX_AUTO_POLLS = 30;

export function useTelegramSettings(params: {
  telegramPrefs: TelegramNotificationPrefs;
  weatherLocation: WeatherLocationPref;
  onUpdateTelegramPrefs: (next: TelegramNotificationPrefs) => void;
  onUpdateWeatherLocation: (next: WeatherLocationPref) => void;
  onRequestConfirm: (req: WorkspaceConfirmRequest) => void;
}) {
  const [status, setStatus] = useState<TelegramChannelStatus | null>(null);
  const [botTokenInput, setBotTokenInput] = useState('');
  const [cityInput, setCityInput] = useState(params.weatherLocation.city);
  const [busyAction, setBusyAction] = useState<'connect' | 'pair' | 'test' | 'geo' | 'webhook' | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const autoPollCountRef = useRef(0);

  const loadStatus = useCallback(async () => {
    try { setStatus(await fetchTelegramStatus()); } catch { /* ignore offline error */ }
  }, []);

  useEffect(() => { void loadStatus(); }, [loadStatus]);
  useEffect(() => { setCityInput(params.weatherLocation.city); }, [params.weatherLocation.city]);

  const checkPairing = useCallback(async (silent = false) => {
    if (!silent) setBusyAction('pair');
    try {
      const res = await verifyTelegramPairing();
      if (res.paired) {
        autoPollCountRef.current = 0;
        await loadStatus();
        setFeedback({ kind: 'ok', text: `Paired with ${res.pairedLabel ?? 'Telegram'}.` });
      } else if (!silent) {
        setFeedback({ kind: 'err', text: 'Tap Start in Telegram first, then verify again.' });
      }
    } catch (err) {
      if (!silent) setFeedback({ kind: 'err', text: err instanceof Error ? err.message : 'Pairing check failed.' });
    } finally {
      if (!silent) setBusyAction(null);
    }
  }, [loadStatus]);

  useEffect(() => {
    if (!status?.hasPendingPair || status.paired) return;
    autoPollCountRef.current = 0;
    const timer = window.setInterval(() => {
      autoPollCountRef.current += 1;
      if (autoPollCountRef.current > MAX_AUTO_POLLS) {
        window.clearInterval(timer);
        setFeedback({ kind: 'err', text: 'Still waiting for /start. Tap Verify Pairing after pressing Start.' });
        return;
      }
      void checkPairing(true);
    }, 3500);
    return () => window.clearInterval(timer);
  }, [status?.hasPendingPair, status?.paired, checkPairing]);

  const handleConnectBot = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction('connect');
    setFeedback(null);
    try {
      const next = await connectTelegramBot(botTokenInput);
      setStatus(next);
      setBotTokenInput('');
      setFeedback({ kind: 'ok', text: `Bot @${next.botUsername} connected. Tap Open in Telegram and press Start.` });
    } catch (err) {
      setFeedback({ kind: 'err', text: err instanceof Error ? err.message : 'Failed to connect bot.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleWebhook = async () => {
    setBusyAction('webhook');
    setFeedback(null);
    try {
      if (status?.webhookEnabled) {
        await disableTelegramWebhook();
        await loadStatus();
        setFeedback({ kind: 'ok', text: 'Two-Way Telegram bot control paused.' });
      } else {
        const res = await enableTelegramWebhook();
        await loadStatus();
        setFeedback({ kind: 'ok', text: `Two-Way bot active! Message @${status?.botUsername || 'your bot'} directly (${res.webhookUrl}).` });
      }
    } catch (err) {
      setFeedback({ kind: 'err', text: err instanceof Error ? err.message : 'Webhook update failed.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSendTest = async () => {
    setBusyAction('test');
    setFeedback(null);
    try {
      await sendTelegramNotification({
        kind: 'Notice', title: 'Test Notification',
        detail: 'Your Telegram notification channel is active and delivering alerts.',
        bullets: ['Daily Digest & Unread Mail', 'Daily Weather Forecast', 'Chat & Task Alerts'],
      });
      setFeedback({ kind: 'ok', text: 'Test notification sent to Telegram.' });
    } catch (err) {
      setFeedback({ kind: 'err', text: err instanceof Error ? err.message : 'Could not send test notification.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDisconnect = () => {
    params.onRequestConfirm({
      title: 'Disconnect Telegram',
      summary: 'Unpair your Telegram chat? Your Bot Token will remain saved for quick re-pairing.',
      details: [`Current target: ${status?.pairedLabel || 'Paired Telegram chat'}`],
      confirmLabel: 'Unpair Chat',
      danger: true,
      onConfirm: async () => {
        await disconnectTelegramChannel();
        await loadStatus();
        setFeedback({ kind: 'ok', text: 'Telegram chat unpaired. Bot token kept for re-pairing.' });
      },
    });
  };

  const toggleCategory = (key: keyof TelegramCategoryPrefs) => {
    params.onUpdateTelegramPrefs({
      ...params.telegramPrefs,
      categories: { ...params.telegramPrefs.categories, [key]: !params.telegramPrefs.categories[key] },
    });
  };

  const saveCityInput = (explicitSave = false) => {
    const cleanCity = cityInput.trim();
    const prevCity = params.weatherLocation.city.trim();
    if (!explicitSave && cleanCity === prevCity) return;
    if (explicitSave && cleanCity === prevCity && params.weatherLocation.latitude !== undefined) return;
    params.onUpdateWeatherLocation({ city: cleanCity });
    if (explicitSave) setFeedback({ kind: 'ok', text: cleanCity ? `Weather city saved: ${cleanCity}.` : 'Cleared saved weather city.' });
  };

  const clearGpsLocation = () => {
    const cleanCity = /^current location$/i.test(cityInput.trim()) ? '' : cityInput.trim();
    setCityInput(cleanCity);
    params.onUpdateWeatherLocation({ city: cleanCity });
    setFeedback({ kind: 'ok', text: 'Cleared saved GPS coordinates.' });
  };

  const handleDetectLocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setFeedback({ kind: 'err', text: 'Browser geolocation is unavailable. Enter a city name instead.' });
      return;
    }
    setBusyAction('geo');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        params.onUpdateWeatherLocation({
          city: cityInput.trim() || 'Current Location',
          latitude: Number(pos.coords.latitude.toFixed(4)),
          longitude: Number(pos.coords.longitude.toFixed(4)),
        });
        setBusyAction(null);
        setFeedback({ kind: 'ok', text: 'Saved GPS coordinates for Daily Weather Forecast.' });
      },
      () => {
        setBusyAction(null);
        setFeedback({ kind: 'err', text: 'Location permission denied. Enter your city name instead.' });
      },
      { timeout: 8000 }
    );
  };

  return {
    status, botTokenInput, setBotTokenInput, cityInput, setCityInput, busyAction, feedback,
    checkPairing, handleConnectBot, handleToggleWebhook, handleSendTest, handleDisconnect,
    toggleCategory, saveCityInput, clearGpsLocation, handleDetectLocation,
  };
}
