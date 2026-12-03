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
  'America/Phoenix': { city: 'Phoenix', country: 'United States', countryCode: 'US', lat: 33.45, lng: -112.07 },
  'America/Anchorage': { city: 'Anchorage', country: 'United States', countryCode: 'US', lat: 61.22, lng: -149.9 },
  'Pacific/Honolulu': { city: 'Honolulu', country: 'United States', countryCode: 'US', lat: 21.31, lng: -157.86 },
  'America/Toronto': { city: 'Toronto', country: 'Canada', countryCode: 'CA', lat: 43.65, lng: -79.38 },
  'America/Vancouver': { city: 'Vancouver', country: 'Canada', countryCode: 'CA', lat: 49.28, lng: -123.12 },
  'America/Montreal': { city: 'Montreal', country: 'Canada', countryCode: 'CA', lat: 45.5, lng: -73.57 },
  'America/Sao_Paulo': { city: 'Sao Paulo', country: 'Brazil', countryCode: 'BR', lat: -23.55, lng: -46.63 },
  'America/Mexico_City': { city: 'Mexico City', country: 'Mexico', countryCode: 'MX', lat: 19.43, lng: -99.13 },
  'America/Buenos_Aires': { city: 'Buenos Aires', country: 'Argentina', countryCode: 'AR', lat: -34.6, lng: -58.38 },
  'America/Argentina/Buenos_Aires': { city: 'Buenos Aires', country: 'Argentina', countryCode: 'AR', lat: -34.6, lng: -58.38 },
  'America/Bogota': { city: 'Bogota', country: 'Colombia', countryCode: 'CO', lat: 4.71, lng: -74.07 },
  'America/Lima': { city: 'Lima', country: 'Peru', countryCode: 'PE', lat: -12.05, lng: -77.04 },
  'America/Santiago': { city: 'Santiago', country: 'Chile', countryCode: 'CL', lat: -33.45, lng: -70.67 },
  'Europe/London': { city: 'London', country: 'United Kingdom', countryCode: 'GB', lat: 51.51, lng: -0.13 },
  'Europe/Dublin': { city: 'Dublin', country: 'Ireland', countryCode: 'IE', lat: 53.35, lng: -6.26 },
  'Europe/Paris': { city: 'Paris', country: 'France', countryCode: 'FR', lat: 48.86, lng: 2.35 },
  'Europe/Berlin': { city: 'Berlin', country: 'Germany', countryCode: 'DE', lat: 52.52, lng: 13.4 },
  'Europe/Madrid': { city: 'Madrid', country: 'Spain', countryCode: 'ES', lat: 40.42, lng: -3.7 },
  'Europe/Rome': { city: 'Rome', country: 'Italy', countryCode: 'IT', lat: 41.9, lng: 12.5 },
  'Europe/Amsterdam': { city: 'Amsterdam', country: 'Netherlands', countryCode: 'NL', lat: 52.37, lng: 4.9 },
  'Europe/Zurich': { city: 'Zurich', country: 'Switzerland', countryCode: 'CH', lat: 47.37, lng: 8.54 },
  'Europe/Brussels': { city: 'Brussels', country: 'Belgium', countryCode: 'BE', lat: 50.85, lng: 4.35 },
  'Europe/Vienna': { city: 'Vienna', country: 'Austria', countryCode: 'AT', lat: 48.21, lng: 16.37 },
  'Europe/Warsaw': { city: 'Warsaw', country: 'Poland', countryCode: 'PL', lat: 52.23, lng: 21.01 },
  'Europe/Stockholm': { city: 'Stockholm', country: 'Sweden', countryCode: 'SE', lat: 59.33, lng: 18.07 },
  'Europe/Oslo': { city: 'Oslo', country: 'Norway', countryCode: 'NO', lat: 59.91, lng: 10.75 },
  'Europe/Helsinki': { city: 'Helsinki', country: 'Finland', countryCode: 'FI', lat: 60.17, lng: 24.94 },
  'Europe/Lisbon': { city: 'Lisbon', country: 'Portugal', countryCode: 'PT', lat: 38.72, lng: -9.14 },
  'Europe/Athens': { city: 'Athens', country: 'Greece', countryCode: 'GR', lat: 37.98, lng: 23.73 },
  'Europe/Istanbul': { city: 'Istanbul', country: 'Turkey', countryCode: 'TR', lat: 41.01, lng: 28.98 },
  'Asia/Tokyo': { city: 'Tokyo', country: 'Japan', countryCode: 'JP', lat: 35.68, lng: 139.65 },
  'Asia/Seoul': { city: 'Seoul', country: 'South Korea', countryCode: 'KR', lat: 37.57, lng: 126.98 },
  'Asia/Singapore': { city: 'Singapore', country: 'Singapore', countryCode: 'SG', lat: 1.35, lng: 103.82 },
  'Asia/Kolkata': { city: 'Bengaluru', country: 'India', countryCode: 'IN', lat: 12.97, lng: 77.59 },
  'Asia/Calcutta': { city: 'Bengaluru', country: 'India', countryCode: 'IN', lat: 12.97, lng: 77.59 },
  'Asia/Dubai': { city: 'Dubai', country: 'United Arab Emirates', countryCode: 'AE', lat: 25.2, lng: 55.27 },
  'Asia/Riyadh': { city: 'Riyadh', country: 'Saudi Arabia', countryCode: 'SA', lat: 24.71, lng: 46.68 },
  'Asia/Hong_Kong': { city: 'Hong Kong', country: 'Hong Kong', countryCode: 'HK', lat: 22.32, lng: 114.17 },
  'Asia/Taipei': { city: 'Taipei', country: 'Taiwan', countryCode: 'TW', lat: 25.03, lng: 121.57 },
  'Asia/Shanghai': { city: 'Shanghai', country: 'China', countryCode: 'CN', lat: 31.23, lng: 121.47 },
  'Asia/Bangkok': { city: 'Bangkok', country: 'Thailand', countryCode: 'TH', lat: 13.76, lng: 100.5 },
  'Asia/Jakarta': { city: 'Jakarta', country: 'Indonesia', countryCode: 'ID', lat: -6.21, lng: 106.85 },
  'Asia/Manila': { city: 'Manila', country: 'Philippines', countryCode: 'PH', lat: 14.6, lng: 120.98 },
  'Asia/Kuala_Lumpur': { city: 'Kuala Lumpur', country: 'Malaysia', countryCode: 'MY', lat: 3.14, lng: 101.69 },
  'Asia/Ho_Chi_Minh': { city: 'Ho Chi Minh City', country: 'Vietnam', countryCode: 'VN', lat: 10.82, lng: 106.63 },
  'Asia/Karachi': { city: 'Karachi', country: 'Pakistan', countryCode: 'PK', lat: 24.86, lng: 67.0 },
  'Asia/Dhaka': { city: 'Dhaka', country: 'Bangladesh', countryCode: 'BD', lat: 23.81, lng: 90.41 },
  'Africa/Cairo': { city: 'Cairo', country: 'Egypt', countryCode: 'EG', lat: 30.04, lng: 31.24 },
  'Africa/Johannesburg': { city: 'Johannesburg', country: 'South Africa', countryCode: 'ZA', lat: -26.2, lng: 28.05 },
  'Africa/Lagos': { city: 'Lagos', country: 'Nigeria', countryCode: 'NG', lat: 6.52, lng: 3.38 },
  'Africa/Nairobi': { city: 'Nairobi', country: 'Kenya', countryCode: 'KE', lat: -1.29, lng: 36.82 },
  'Australia/Sydney': { city: 'Sydney', country: 'Australia', countryCode: 'AU', lat: -33.87, lng: 151.21 },
  'Australia/Melbourne': { city: 'Melbourne', country: 'Australia', countryCode: 'AU', lat: -37.81, lng: 144.96 },
  'Australia/Brisbane': { city: 'Brisbane', country: 'Australia', countryCode: 'AU', lat: -27.47, lng: 153.03 },
  'Australia/Perth': { city: 'Perth', country: 'Australia', countryCode: 'AU', lat: -31.95, lng: 115.86 },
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
                : region === 'Africa'
                  ? 'AF'
                  : 'GL';
      const regionCoords: Record<string, { lat: number; lng: number }> = {
        America: { lat: 39.83, lng: -98.58 },
        Europe: { lat: 50.11, lng: 8.68 },
        Asia: { lat: 34.04, lng: 100.62 },
        Australia: { lat: -33.87, lng: 151.21 },
        Africa: { lat: 1.29, lng: 36.82 },
      };
      const coords = regionCoords[region] || { lat: 37.77, lng: -122.42 };
      return sanitizeGeoInfo({
        city,
        country: region,
        countryCode: cc,
        lat: coords.lat,
        lng: coords.lng,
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

async function fetchJsonWithTimeout(url: string, timeoutMs: number): Promise<unknown> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function detectPlayerLocation(): Promise<GeoLocationInfo> {
  const fallback = resolveTimezoneLocation();

  // Provider 1: GeoJS (fast, CORS-friendly, generous limits)
  const geojs = (await fetchJsonWithTimeout('https://get.geojs.io/v1/ip/geo.json', 1800)) as {
    city?: string;
    country?: string;
    country_code?: string;
    latitude?: string | number;
    longitude?: string | number;
  } | null;
  if (geojs && geojs.country && geojs.country_code) {
    const latNum = Number(geojs.latitude);
    const lngNum = Number(geojs.longitude);
    return sanitizeGeoInfo({
      city: geojs.city || fallback.city,
      country: geojs.country,
      countryCode: geojs.country_code,
      lat: Number.isFinite(latNum) ? latNum : fallback.lat,
      lng: Number.isFinite(lngNum) ? lngNum : fallback.lng,
      source: 'ip',
    });
  }

  // Provider 2: ipwho.is
  const ipwho = (await fetchJsonWithTimeout('https://ipwho.is/', 1800)) as {
    success?: boolean;
    city?: string;
    country?: string;
    country_code?: string;
    latitude?: number;
    longitude?: number;
  } | null;
  if (ipwho && ipwho.success !== false && ipwho.country && ipwho.country_code) {
    return sanitizeGeoInfo({
      city: ipwho.city || fallback.city,
      country: ipwho.country,
      countryCode: ipwho.country_code,
      lat: typeof ipwho.latitude === 'number' ? ipwho.latitude : fallback.lat,
      lng: typeof ipwho.longitude === 'number' ? ipwho.longitude : fallback.lng,
      source: 'ip',
    });
  }

  // Provider 3: ipapi.co
  const ipapi = (await fetchJsonWithTimeout('https://ipapi.co/json/', 1600)) as {
    city?: string;
    country_name?: string;
    country_code?: string;
    latitude?: number;
    longitude?: number;
  } | null;
  if (ipapi && ipapi.country_name && ipapi.country_code) {
    return sanitizeGeoInfo({
      city: ipapi.city || fallback.city,
      country: ipapi.country_name,
      countryCode: ipapi.country_code,
      lat: typeof ipapi.latitude === 'number' ? ipapi.latitude : fallback.lat,
      lng: typeof ipapi.longitude === 'number' ? ipapi.longitude : fallback.lng,
      source: 'ip',
    });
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
