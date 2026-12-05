import type { Request, Response } from 'express';
import { requireFirebaseUser } from '../requireFirebaseUser/requireFirebaseUser.ts';

const WEATHER_TIMEOUT_MS = 8000;

function describeWmoWeatherCode(code: number): string {
  if (code === 0) return 'Sunny / Clear';
  if (code <= 3) return 'Partly cloudy';
  if (code === 45 || code === 48) return 'Foggy';
  if (code >= 51 && code <= 57) return 'Drizzle';
  if (code >= 61 && code <= 67) return 'Rain';
  if (code >= 71 && code <= 77) return 'Snow';
  if (code >= 80 && code <= 82) return 'Rain showers';
  if (code >= 85 && code <= 86) return 'Snow showers';
  if (code >= 95) return 'Thunderstorm';
  return 'Mixed conditions';
}

function formatTimezoneLocation(timezone?: string, lat?: number, lon?: number): string {
  if (typeof timezone === 'string' && timezone.includes('/')) {
    const cityPart = timezone.split('/').pop()?.replace(/_/g, ' ').trim();
    if (cityPart) return cityPart;
  }
  if (typeof lat === 'number' && typeof lon === 'number') {
    return `${lat.toFixed(2)}, ${lon.toFixed(2)}`;
  }
  return 'Local Area';
}

async function resolveCoordinates(params: {
  city?: string;
  latitude?: number;
  longitude?: number;
}): Promise<{ latitude: number; longitude: number; locationLabel: string; usedGpsCoords: boolean }> {
  const lat = params.latitude;
  const lon = params.longitude;
  if (
    typeof lat === 'number' &&
    typeof lon === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -90 &&
    lat <= 90 &&
    lon >= -180 &&
    lon <= 180
  ) {
    const customCity = params.city?.trim();
    const isGenericLabel = !customCity || /^current location$/i.test(customCity);
    return {
      latitude: lat,
      longitude: lon,
      locationLabel: isGenericLabel ? '' : customCity,
      usedGpsCoords: isGenericLabel,
    };
  }

  const cityQuery = (params.city ?? '').trim();
  if (!cityQuery) {
    throw new Error('Set a city or enable location in Settings > Telegram Notifications for weather.');
  }
  if (cityQuery.length > 120) {
    throw new Error('City name must be 120 characters or fewer.');
  }

  const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cityQuery)}&count=1&language=en&format=json`;
  const geoRes = await fetch(geoUrl, { signal: AbortSignal.timeout(WEATHER_TIMEOUT_MS) });
  if (!geoRes.ok) {
    throw new Error(`Could not look up city "${cityQuery}".`);
  }
  const geoJson = (await geoRes.json()) as {
    results?: Array<{ name: string; country?: string; admin1?: string; latitude: number; longitude: number }>;
  };
  const first = geoJson.results?.[0];
  if (!first) {
    throw new Error(`No location match found for "${cityQuery}".`);
  }
  const region = [first.name, first.admin1, first.country].filter(Boolean).join(', ');
  return {
    latitude: first.latitude,
    longitude: first.longitude,
    locationLabel: region,
    usedGpsCoords: false,
  };
}

export async function handleWeatherForecastRequest(req: Request, res: Response): Promise<void> {
  const user = await requireFirebaseUser(req, res);
  if (!user) return;

  const body = (req.body ?? {}) as { city?: string; latitude?: number; longitude?: number };
  try {
    const coords = await resolveCoordinates(body);
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(String(coords.latitude))}` +
      `&longitude=${encodeURIComponent(String(coords.longitude))}` +
      '&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m' +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
      '&timezone=auto&forecast_days=1';

    const forecastRes = await fetch(url, { signal: AbortSignal.timeout(WEATHER_TIMEOUT_MS) });
    if (!forecastRes.ok) {
      throw new Error(`Weather API returned status ${forecastRes.status}.`);
    }

    const data = (await forecastRes.json()) as {
      timezone?: string;
      current?: { temperature_2m?: number; apparent_temperature?: number; weather_code?: number; wind_speed_10m?: number };
      daily?: {
        weather_code?: number[];
        temperature_2m_max?: number[];
        temperature_2m_min?: number[];
        precipitation_probability_max?: number[];
      };
    };

    const resolvedLabel = coords.usedGpsCoords
      ? formatTimezoneLocation(data.timezone, coords.latitude, coords.longitude)
      : coords.locationLabel;

    const currentTemp = data.current?.temperature_2m;
    const feelsLike = data.current?.apparent_temperature;
    const wind = data.current?.wind_speed_10m;
    const code = data.current?.weather_code ?? data.daily?.weather_code?.[0] ?? 0;
    const condition = describeWmoWeatherCode(code);
    const high = data.daily?.temperature_2m_max?.[0];
    const low = data.daily?.temperature_2m_min?.[0];
    const rainChance = data.daily?.precipitation_probability_max?.[0];

    const summaryParts = [
      `${resolvedLabel}: ${condition}`,
      typeof currentTemp === 'number' ? `${Math.round(currentTemp)}°C` : null,
      typeof high === 'number' && typeof low === 'number'
        ? `High ${Math.round(high)}°C / Low ${Math.round(low)}°C`
        : null,
    ].filter(Boolean);

    const bullets = [
      `Condition: ${condition}`,
      typeof currentTemp === 'number'
        ? `Current: ${Math.round(currentTemp)}°C${typeof feelsLike === 'number' ? ` (feels like ${Math.round(feelsLike)}°C)` : ''}`
        : '',
      typeof high === 'number' && typeof low === 'number'
        ? `Today range: ${Math.round(low)}°C – ${Math.round(high)}°C`
        : '',
      typeof rainChance === 'number' ? `Precipitation chance: ${Math.round(rainChance)}%` : '',
      typeof wind === 'number' ? `Wind: ${Math.round(wind)} km/h` : '',
    ].filter(Boolean);

    res.json({
      locationLabel: resolvedLabel,
      condition,
      temperatureC: currentTemp ?? null,
      summary: summaryParts.join(' · '),
      bullets,
    });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Weather lookup failed.',
    });
  }
}
