import { GeoLocationInfo } from '../game/types';

interface TzLocationSeed {
  city: string;
  country: string;
  countryCode: string;
  lat: number;
  lng: number;
}

const TIMEZONE_FALLBACKS: Record<string, TzLocationSeed> = {
  'America/Los_Angeles': { city: 'San Francisco', country: 'United States', countryCode: 'US', lat: 37.77, lng: -122.42 },
  'America/New_York': { city: 'New York', country: 'United States', countryCode: 'US', lat: 40.71, lng: -74.01 },
  'America/Chicago': { city: 'Chicago', country: 'United States', countryCode: 'US', lat: 41.88, lng: -87.63 },
  'America/Denver': { city: 'Denver', country: 'United States', countryCode: 'US', lat: 39.74, lng: -104.99 },
  'America/Toronto': { city: 'Toronto', country: 'Canada', countryCode: 'CA', lat: 43.65, lng: -79.38 },
  'America/Vancouver': { city: 'Vancouver', country: 'Canada', countryCode: 'CA', lat: 49.28, lng: -123.12 },
  'America/Sao_Paulo': { city: 'Sao Paulo', country: 'Brazil', countryCode: 'BR', lat: -23.55, lng: -46.63 },
  'America/Mexico_City': { city: 'Mexico City', country: 'Mexico', countryCode: 'MX', lat: 19.43, lng: -99.13 },
  'Europe/London': { city: 'London', country: 'United Kingdom', countryCode: 'GB', lat: 51.51, lng: -0.13 },
  'Europe/Paris': { city: 'Paris', country: 'France', countryCode: 'FR', lat: 48.86, lng: 2.35 },
  'Europe/Berlin': { city: 'Berlin', country: 'Germany', countryCode: 'DE', lat: 52.52, lng: 13.4 },
  'Europe/Madrid': { city: 'Madrid', country: 'Spain', countryCode: 'ES', lat: 40.42, lng: -3.7 },
  'Europe/Rome': { city: 'Rome', country: 'Italy', countryCode: 'IT', lat: 41.9, lng: 12.5 },
  'Europe/Amsterdam': { city: 'Amsterdam', country: 'Netherlands', countryCode: 'NL', lat: 52.37, lng: 4.9 },
  'Europe/Stockholm': { city: 'Stockholm', country: 'Sweden', countryCode: 'SE', lat: 59.33, lng: 18.07 },
  'Asia/Tokyo': { city: 'Tokyo', country: 'Japan', countryCode: 'JP', lat: 35.68, lng: 139.65 },
  'Asia/Seoul': { city: 'Seoul', country: 'South Korea', countryCode: 'KR', lat: 37.57, lng: 126.98 },
  'Asia/Singapore': { city: 'Singapore', country: 'Singapore', countryCode: 'SG', lat: 1.35, lng: 103.82 },
  'Asia/Kolkata': { city: 'Bengaluru', country: 'India', countryCode: 'IN', lat: 12.97, lng: 77.59 },
  'Asia/Calcutta': { city: 'Mumbai', country: 'India', countryCode: 'IN', lat: 19.08, lng: 72.88 },
  'Asia/Dubai': { city: 'Dubai', country: 'United Arab Emirates', countryCode: 'AE', lat: 25.2, lng: 55.27 },
  'Asia/Hong_Kong': { city: 'Hong Kong', country: 'Hong Kong', countryCode: 'HK', lat: 22.32, lng: 114.17 },
  'Asia/Taipei': { city: 'Taipei', country: 'Taiwan', countryCode: 'TW', lat: 25.03, lng: 121.57 },
  'Australia/Sydney': { city: 'Sydney', country: 'Australia', countryCode: 'AU', lat: -33.87, lng: 151.21 },
  'Australia/Melbourne': { city: 'Melbourne', country: 'Australia', countryCode: 'AU', lat: -37.81, lng: 144.96 },
  'Pacific/Auckland': { city: 'Auckland', country: 'New Zealand', countryCode: 'NZ', lat: -36.85, lng: 174.76 },
};

export function sanitizeLocationKey(countryCode: string, city: string): string {
  const cc = countryCode.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3) || 'GL';
  const cleanCity = city
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 50) || 'Orbital';
  return `${cc}-${cleanCity}`.slice(0, 64);
}

export function sanitizeGeoInfo(raw: Partial<GeoLocationInfo>): GeoLocationInfo {
  const countryCode =
    (raw.countryCode || 'GL')
      .toUpperCase()
      .replace(/[^A-Z]/g, '')
      .slice(0, 3)
      .padEnd(2, 'X');
  const country = (raw.country || 'Global').trim().slice(0, 64) || 'Global';
  const city = (raw.city || 'Orbital Station').trim().slice(0, 64) || 'Orbital Station';
  const lat = Math.max(-90, Math.min(90, Number.isFinite(raw.lat) ? Number(raw.lat) : 0));
  const lng = Math.max(-180, Math.min(180, Number.isFinite(raw.lng) ? Number(raw.lng) : 0));
  return {
    country: country.length >= 2 ? country : 'Global',
    countryCode: /^[A-Z]{2,3}$/.test(countryCode) ? countryCode : 'GL',
    city,
    lat: Math.round(lat * 100) / 100,
    lng: Math.round(lng * 100) / 100,
    locationKey: sanitizeLocationKey(countryCode, city),
    source: raw.source || 'timezone',
  };
}

export function resolveTimezoneLocation(): GeoLocationInfo {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    const match = TIMEZONE_FALLBACKS[tz];
    if (match) {
      return sanitizeGeoInfo({ ...match, source: 'timezone' });
    }
    if (tz.includes('/')) {
      const parts = tz.split('/');
      const city = parts[parts.length - 1].replace(/_/g, ' ');
      const region = parts[0];
      const cc =
        region === 'America'
          ? 'US'
          : region === 'Europe'
            ? 'EU'
            : region === 'Asia'
              ? 'AS'
              : region === 'Australia'
                ? 'AU'
                : 'GL';
      return sanitizeGeoInfo({
        city,
        country: region,
        countryCode: cc,
        lat: 20,
        lng: 0,
        source: 'timezone',
      });
    }
  } catch {
    // ignore Intl error
  }
  return sanitizeGeoInfo({
    city: 'San Francisco',
    country: 'United States',
    countryCode: 'US',
    lat: 37.77,
    lng: -122.42,
    source: 'timezone',
  });
}

export async function detectPlayerLocation(): Promise<GeoLocationInfo> {
  const fallback = resolveTimezoneLocation();

  // Attempt lightweight IP geolocation with strict 1.6s timeout
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 1600);
  try {
    const res = await fetch('https://ipapi.co/json/', {
      signal: controller.signal,
    });
    if (res.ok) {
      const data = (await res.json()) as {
        city?: string;
        country_name?: string;
        country_code?: string;
        latitude?: number;
        longitude?: number;
      };
      if (data && data.country_name && data.country_code) {
        return sanitizeGeoInfo({
          city: data.city || fallback.city,
          country: data.country_name,
          countryCode: data.country_code,
          lat: typeof data.latitude === 'number' ? data.latitude : fallback.lat,
          lng: typeof data.longitude === 'number' ? data.longitude : fallback.lng,
          source: 'ip',
        });
      }
    }
  } catch {
    // Ignore network / sandbox block and return timezone fallback
  } finally {
    window.clearTimeout(timeout);
  }

  return fallback;
}

export function requestPreciseGpsLocation(
  current: GeoLocationInfo
): Promise<GeoLocationInfo> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Geolocation not supported by this browser.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        // Try reverse geocode cleanly with short timeout; fallback to keeping city/country with exact coords
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 2000);
        try {
          const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat.toFixed(3)}&longitude=${lng.toFixed(3)}&localityLanguage=en`;
          const res = await fetch(url, { signal: controller.signal });
          if (res.ok) {
            const data = (await res.json()) as {
              city?: string;
              locality?: string;
              countryName?: string;
              countryCode?: string;
            };
            resolve(
              sanitizeGeoInfo({
                city: data.city || data.locality || current.city,
                country: data.countryName || current.country,
                countryCode: data.countryCode || current.countryCode,
                lat,
                lng,
                source: 'gps',
              })
            );
            return;
          }
        } catch {
          // ignore
        } finally {
          window.clearTimeout(timer);
        }
        resolve(
          sanitizeGeoInfo({
            ...current,
            lat,
            lng,
            source: 'gps',
          })
        );
      },
      (err) => reject(err),
      { enableHighAccuracy: false, timeout: 6000, maximumAge: 300000 }
    );
  });
}
