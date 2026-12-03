import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  Unsubscribe,
  where,
} from 'firebase/firestore';
import {
  GeoLocationInfo,
  GlobalStatsSummary,
  LeaderboardEntry,
  LocationStatEntry,
  PlayEventEntry,
} from '../game/types';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { sanitizeGeoInfo } from './geolocation';

export function sanitizePilotName(name: string): string {
  const trimmed = name.trim().slice(0, 24);
  return trimmed.length > 0 ? trimmed : 'Pilot';
}

function generateInvertedScoreId(scoreInt: number): string {
  const invScore = String(Math.max(0, 10000000 - scoreInt)).padStart(8, '0');
  const invTs = String(Math.max(0, 9999999999999 - Date.now())).padStart(13, '0');
  const rand = Math.random().toString(36).slice(2, 8);
  return `sc_${invScore}_${invTs}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function generateInvertedEventId(): string {
  const invTs = String(Math.max(0, 9999999999999 - Date.now())).padStart(13, '0');
  const rand = Math.random().toString(36).slice(2, 8);
  return `ev_${invTs}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function subscribeGlobalStats(
  onData: (stats: GlobalStatsSummary | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'globalStats/worldwide';
  return onSnapshot(
    doc(db, 'globalStats', 'worldwide'),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const d = snap.data();
      onData({
        totalPlays: Number(d.totalPlays || 0),
        totalScoreAccumulated: Number(d.totalScoreAccumulated || 0),
        highestWave: Number(d.highestWave || 1),
        lastLocation: String(d.lastLocation || ''),
        lastPilot: String(d.lastPilot || ''),
      });
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export function subscribeLeaderboard(
  onData: (entries: LeaderboardEntry[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'scores';
  const q = query(
    collection(db, 'scores'),
    where('isPublic', '==', true),
    limit(100)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const rows: LeaderboardEntry[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        const createdAtMs =
          d.createdAt && typeof d.createdAt.toMillis === 'function'
            ? d.createdAt.toMillis()
            : Date.now();
        return {
          id: docSnap.id,
          userId: String(d.userId || ''),
          pilotName: String(d.pilotName || 'Pilot'),
          score: Number(d.score || 0),
          wave: Number(d.wave || 1),
          kills: Number(d.kills || 0),
          maxCombo: Number(d.maxCombo || 1),
          country: String(d.country || 'Global'),
          countryCode: String(d.countryCode || 'GL'),
          city: String(d.city || 'Orbital'),
          lat: Number(d.lat || 0),
          lng: Number(d.lng || 0),
          createdAtMs,
        };
      });
      rows.sort((a, b) => b.score - a.score || b.wave - a.wave);
      onData(rows.slice(0, 25));
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeLocationStats(
  onData: (locations: LocationStatEntry[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'locationStats';
  const q = query(
    collection(db, 'locationStats'),
    where('isPublic', '==', true),
    limit(250)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const rows: LocationStatEntry[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          locationKey: String(d.locationKey || docSnap.id),
          country: String(d.country || 'Global'),
          countryCode: String(d.countryCode || 'GL'),
          city: String(d.city || 'Orbital'),
          lat: Number(d.lat || 0),
          lng: Number(d.lng || 0),
          plays: Number(d.plays || 0),
          bestScore: Number(d.bestScore || 0),
        };
      });
      rows.sort((a, b) => b.plays - a.plays || b.bestScore - a.bestScore);
      onData(rows);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeRecentPlayEvents(
  onData: (events: PlayEventEntry[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'playEvents';
  const q = query(
    collection(db, 'playEvents'),
    where('isPublic', '==', true),
    limit(40)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const rows: PlayEventEntry[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        const createdAtMs =
          d.createdAt && typeof d.createdAt.toMillis === 'function'
            ? d.createdAt.toMillis()
            : Date.now();
        return {
          id: docSnap.id,
          pilotName: String(d.pilotName || 'Pilot'),
          country: String(d.country || 'Global'),
          countryCode: String(d.countryCode || 'GL'),
          city: String(d.city || 'Orbital'),
          score: Number(d.score || 0),
          wave: Number(d.wave || 1),
          createdAtMs,
        };
      });
      rows.sort((a, b) => b.createdAtMs - a.createdAtMs);
      onData(rows.slice(0, 12));
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export interface PlayStartResult {
  globalLogged: boolean;
  userLogged: boolean;
}

/**
 * Logs a play start immediately into worldwide + regional analytics for all players (guest or signed-in).
 * Signed-in verified pilots also increment their personal profile play count.
 */
export async function recordPlayStartToFirebase(params: {
  pilotName: string;
  location: GeoLocationInfo;
}): Promise<PlayStartResult> {
  const user = auth.currentUser;
  const isVerifiedUser = Boolean(user && user.emailVerified);
  const pilotLabel = isVerifiedUser ? sanitizePilotName(params.pilotName) : 'Guest';
  const safeGeo = sanitizeGeoInfo(params.location);

  const globalRef = doc(db, 'globalStats', 'worldwide');
  const locRef = doc(db, 'locationStats', safeGeo.locationKey);
  const userRef = isVerifiedUser && user ? doc(db, 'users', user.uid) : null;

  try {
    await runTransaction(db, async (tx) => {
      const [globalSnap, locSnap, userSnap] = await Promise.all([
        tx.get(globalRef),
        tx.get(locRef),
        userRef ? tx.get(userRef) : Promise.resolve(null),
      ]);

      const lastLocLabel = `${safeGeo.city}, ${safeGeo.countryCode}`.slice(0, 80);

      if (!globalSnap.exists()) {
        tx.set(globalRef, {
          totalPlays: 1,
          totalScoreAccumulated: 0,
          highestWave: 1,
          lastLocation: lastLocLabel,
          lastPilot: pilotLabel,
          isPublic: true,
          updatedAt: serverTimestamp(),
        });
      } else {
        const g = globalSnap.data();
        tx.update(globalRef, {
          totalPlays: Number(g.totalPlays || 0) + 1,
          lastLocation: lastLocLabel,
          lastPilot: pilotLabel,
          updatedAt: serverTimestamp(),
        });
      }

      if (!locSnap.exists()) {
        tx.set(locRef, {
          locationKey: safeGeo.locationKey,
          country: safeGeo.country,
          countryCode: safeGeo.countryCode,
          city: safeGeo.city,
          lat: safeGeo.lat,
          lng: safeGeo.lng,
          plays: 1,
          bestScore: 0,
          isPublic: true,
          updatedAt: serverTimestamp(),
        });
      } else {
        const l = locSnap.data();
        tx.update(locRef, {
          plays: Number(l.plays || 0) + 1,
          updatedAt: serverTimestamp(),
        });
      }

      if (userRef && isVerifiedUser && user) {
        if (!userSnap || !userSnap.exists()) {
          tx.set(userRef, {
            userId: user.uid,
            pilotName: pilotLabel,
            bestScore: 0,
            bestWave: 1,
            totalPlays: 1,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          const u = userSnap.data();
          tx.update(userRef, {
            pilotName: pilotLabel,
            totalPlays: Number(u.totalPlays || 0) + 1,
            updatedAt: serverTimestamp(),
          });
        }
      }
    });
    return { globalLogged: true, userLogged: isVerifiedUser };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'globalStats/locationStats');
  }
}

export async function submitMatchToFirebase(params: {
  pilotName: string;
  score: number;
  wave: number;
  kills: number;
  maxCombo: number;
  location: GeoLocationInfo;
  countPlay?: boolean;
  countUserPlay?: boolean;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Sign in with a verified Google account to sync scores globally.');
  }

  const shouldCountPlay = params.countPlay !== false;
  const shouldCountUserPlay =
    params.countUserPlay !== undefined ? params.countUserPlay : shouldCountPlay;
  const safePilot = sanitizePilotName(params.pilotName);
  const safeGeo = sanitizeGeoInfo(params.location);
  const scoreInt = Math.min(10000000, Math.max(0, Math.floor(params.score)));
  const waveInt = Math.min(999, Math.max(1, Math.floor(params.wave)));
  const killsInt = Math.min(100000, Math.max(0, Math.floor(params.kills)));
  const comboInt = Math.min(99, Math.max(1, Math.floor(params.maxCombo)));

  const scoreId = generateInvertedScoreId(scoreInt);
  const eventId = generateInvertedEventId();

  const globalRef = doc(db, 'globalStats', 'worldwide');
  const locRef = doc(db, 'locationStats', safeGeo.locationKey);
  const userRef = doc(db, 'users', user.uid);
  const scoreRef = doc(db, 'scores', scoreId);
  const eventRef = doc(db, 'playEvents', eventId);

  try {
    await runTransaction(db, async (tx) => {
      const [globalSnap, locSnap, userSnap] = await Promise.all([
        tx.get(globalRef),
        tx.get(locRef),
        tx.get(userRef),
      ]);

      const lastLocLabel = `${safeGeo.city}, ${safeGeo.countryCode}`.slice(0, 80);

      // 1. Update or create globalStats/worldwide
      if (!globalSnap.exists()) {
        tx.set(globalRef, {
          totalPlays: 1,
          totalScoreAccumulated: scoreInt,
          highestWave: waveInt,
          lastLocation: lastLocLabel,
          lastPilot: safePilot,
          isPublic: true,
          updatedAt: serverTimestamp(),
        });
      } else {
        const g = globalSnap.data();
        const globalUpdate: Record<string, unknown> = {
          totalScoreAccumulated: Number(g.totalScoreAccumulated || 0) + scoreInt,
          highestWave: Math.max(Number(g.highestWave || 1), waveInt),
          lastLocation: lastLocLabel,
          lastPilot: safePilot,
          updatedAt: serverTimestamp(),
        };
        if (shouldCountPlay) {
          globalUpdate.totalPlays = Number(g.totalPlays || 0) + 1;
        }
        tx.update(globalRef, globalUpdate);
      }

      // 2. Update or create locationStats/{locationKey}
      if (!locSnap.exists()) {
        tx.set(locRef, {
          locationKey: safeGeo.locationKey,
          country: safeGeo.country,
          countryCode: safeGeo.countryCode,
          city: safeGeo.city,
          lat: safeGeo.lat,
          lng: safeGeo.lng,
          plays: 1,
          bestScore: scoreInt,
          isPublic: true,
          updatedAt: serverTimestamp(),
        });
      } else {
        const l = locSnap.data();
        const locUpdate: Record<string, unknown> = {
          bestScore: Math.max(Number(l.bestScore || 0), scoreInt),
          updatedAt: serverTimestamp(),
        };
        if (shouldCountPlay) {
          locUpdate.plays = Number(l.plays || 0) + 1;
        }
        tx.update(locRef, locUpdate);
      }

      // 3. Update or create user profile
      if (!userSnap.exists()) {
        tx.set(userRef, {
          userId: user.uid,
          pilotName: safePilot,
          bestScore: scoreInt,
          bestWave: waveInt,
          totalPlays: 1,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        const u = userSnap.data();
        tx.update(userRef, {
          pilotName: safePilot,
          bestScore: Math.max(Number(u.bestScore || 0), scoreInt),
          bestWave: Math.max(Number(u.bestWave || 1), waveInt),
          totalPlays: Number(u.totalPlays || 0) + (shouldCountUserPlay ? 1 : 0),
          updatedAt: serverTimestamp(),
        });
      }

      // 4. Record score entry on leaderboard
      tx.set(scoreRef, {
        userId: user.uid,
        pilotName: safePilot,
        score: scoreInt,
        wave: waveInt,
        kills: killsInt,
        maxCombo: comboInt,
        country: safeGeo.country,
        countryCode: safeGeo.countryCode,
        city: safeGeo.city,
        lat: safeGeo.lat,
        lng: safeGeo.lng,
        isPublic: true,
        createdAt: serverTimestamp(),
      });

      // 5. Record play event for live worldwide feed
      tx.set(eventRef, {
        userId: user.uid,
        pilotName: safePilot,
        country: safeGeo.country,
        countryCode: safeGeo.countryCode,
        city: safeGeo.city,
        lat: safeGeo.lat,
        lng: safeGeo.lng,
        score: scoreInt,
        wave: waveInt,
        isPublic: true,
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'scores/globalStats/locationStats');
  }
}
