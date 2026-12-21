import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  isFirestoreQuotaExhaustedToday,
  OperationType,
  resumeFirestoreNetwork,
} from '../firebase';

function assertWriteQuotaAvailable(): void {
  if (isFirestoreQuotaExhaustedToday()) {
    throw new Error('FIRESTORE_WRITE_QUOTA_COOLDOWN');
  }
}
import {
  CardTier,
  MAX_CARD_LIBRARY_CAPACITY,
  MatchRecord,
  PlayerCard,
  Position,
  Squad,
} from '../types/fifa';

export const DEFAULT_CLUB_ID = 'amr-fc-main';
export const PRIMARY_ADMIN_EMAIL = 'maro_199450@yahoo.com';
const CLUB_STORAGE_KEY = 'amr_fc_club_id';

export function isPrimaryAdminUser(user: User | null | undefined): boolean {
  return Boolean(user?.email && user.email.toLowerCase() === PRIMARY_ADMIN_EMAIL);
}

export interface CloudClub {
  id: string;
  name: string;
  ownerId: string;
  ownerName: string;
  isOpenJoin: boolean;
  allowMemberWrites: boolean;
}

export interface CloudMember {
  userId: string;
  displayName: string;
  role: 'owner' | 'member';
}

export function normalizeClubId(raw: string | null | undefined): string {
  const cleaned = (raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
  return cleaned.length >= 2 ? cleaned : DEFAULT_CLUB_ID;
}

export function getInitialClubId(): string {
  if (typeof window === 'undefined') return DEFAULT_CLUB_ID;
  const params = new URLSearchParams(window.location.search);
  const fromUrl = params.get('club');
  if (fromUrl && /^[a-zA-Z0-9_-]{2,64}$/.test(fromUrl.trim())) {
    const id = fromUrl.trim();
    localStorage.setItem(CLUB_STORAGE_KEY, id);
    return id;
  }
  const saved = localStorage.getItem(CLUB_STORAGE_KEY);
  if (saved && /^[a-zA-Z0-9_-]{2,64}$/.test(saved)) {
    return saved;
  }
  return DEFAULT_CLUB_ID;
}

export function saveActiveClubId(clubId: string): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(CLUB_STORAGE_KEY, clubId);
}

function clampInt(n: unknown, min: number, max: number, fallback: number): number {
  const v = Number(n);
  if (!Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, Math.round(v)));
}

function clampStr(s: unknown, maxLen: number, fallback = ''): string {
  const t = typeof s === 'string' ? s.trim() : '';
  return (t || fallback).slice(0, maxLen);
}

interface SanitizedCardPayload {
  id: string;
  name: string;
  cardLabel?: string;
  ovr: number;
  position: Position;
  tier: CardTier;
  displayMode: 'full-card' | 'portrait';
  imageUrl?: string;
  club?: string;
  nationality?: string;
  stats: {
    pac: number;
    sho: number;
    pas: number;
    dri: number;
    def: number;
    phy: number;
  };
  isCustom: boolean;
  clientCreatedAt: number;
}

function sanitizeCardBase(card: PlayerCard): SanitizedCardPayload {
  const imageUrl =
    typeof card.imageUrl === 'string' &&
    card.imageUrl.length > 0 &&
    card.imageUrl.length <= 650_000
      ? card.imageUrl
      : undefined;

  const cardLabel =
    typeof card.cardLabel === 'string' && card.cardLabel.trim().length > 0
      ? card.cardLabel.trim().slice(0, 80)
      : undefined;

  const club =
    typeof card.club === 'string' && card.club.trim().length > 0
      ? card.club.trim().slice(0, 80)
      : undefined;

  const nationality =
    typeof card.nationality === 'string' && card.nationality.trim().length > 0
      ? card.nationality.trim().slice(0, 80)
      : undefined;

  const allowedPositions: Position[] = [
    'GK', 'CB', 'LB', 'RB', 'CDM', 'CM', 'CAM', 'LM', 'RM', 'LW', 'RW', 'CF', 'ST',
  ];
  const safePosition: Position = allowedPositions.includes(card.position)
    ? card.position
    : 'CM';
  const allowedTiers: CardTier[] = ['gold', 'icon', 'silver', 'bronze', 'totw', 'toty', 'hero'];
  const safeTier: CardTier = allowedTiers.includes(card.tier) ? card.tier : 'gold';
  const safeDisplayMode: 'full-card' | 'portrait' =
    card.displayMode === 'full-card' ? 'full-card' : 'portrait';

  const result: SanitizedCardPayload = {
    id: normalizeClubId(card.id),
    name: clampStr(card.name, 80, 'لاعب مخصص'),
    ovr: clampInt(card.ovr, 40, 99, 85),
    position: safePosition,
    tier: safeTier,
    displayMode: safeDisplayMode,
    stats: {
      pac: clampInt(card.stats?.pac, 1, 99, 75),
      sho: clampInt(card.stats?.sho, 1, 99, 75),
      pas: clampInt(card.stats?.pas, 1, 99, 75),
      dri: clampInt(card.stats?.dri, 1, 99, 75),
      def: clampInt(card.stats?.def, 1, 99, 75),
      phy: clampInt(card.stats?.phy, 1, 99, 75),
    },
    isCustom: Boolean(card.isCustom),
    clientCreatedAt: Number.isFinite(card.createdAt) ? card.createdAt : Date.now(),
  };

  if (cardLabel) result.cardLabel = cardLabel;
  if (imageUrl) result.imageUrl = imageUrl;
  if (club) result.club = club;
  if (nationality) result.nationality = nationality;

  return result;
}

async function shrinkDataUrlForCloud(
  dataUrl: string | undefined,
  maxChars = 180_000
): Promise<string | undefined> {
  if (!dataUrl || !dataUrl.startsWith('data:image/')) return dataUrl;
  if (dataUrl.length <= maxChars || typeof document === 'undefined') {
    return dataUrl;
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 680;
      const scale = Math.min(maxDim / img.width, maxDim / img.height, 1);
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, w, h);
      let out = canvas.toDataURL('image/webp', 0.9);
      if (out.length > maxChars) out = canvas.toDataURL('image/webp', 0.82);
      if (out.length > maxChars) out = canvas.toDataURL('image/webp', 0.74);
      if (out.length > maxChars) out = canvas.toDataURL('image/jpeg', 0.82);
      resolve(out.length < dataUrl.length ? out : dataUrl);
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

async function prepareCardForCloud(card: PlayerCard): Promise<SanitizedCardPayload> {
  const shrunkImageUrl = await shrinkDataUrlForCloud(card.imageUrl);
  return sanitizeCardBase({
    ...card,
    imageUrl: shrunkImageUrl,
  });
}

function sanitizeSquadBase(squad: Squad) {
  const starters = Array.from({ length: 11 }, (_, idx) => {
    const val = squad.starters?.[idx];
    return typeof val === 'string' && val.length > 0 ? val.slice(0, 128) : null;
  });
  const bench = Array.from({ length: 7 }, (_, idx) => {
    const val = squad.bench?.[idx];
    return typeof val === 'string' && val.length > 0 ? val.slice(0, 128) : null;
  });
  const rawAccent = clampStr(squad.accentColor, 20, '#10B981');
  const safeAccent = rawAccent.length >= 4 ? rawAccent : '#10B981';

  return {
    id: normalizeClubId(squad.id),
    name: clampStr(squad.name, 80, 'فريقي'),
    accentColor: safeAccent,
    formation: squad.formation || '4-3-3',
    tacticalStyle: squad.tacticalStyle || 'balanced',
    starters,
    bench,
    clientUpdatedAt: Number.isFinite(squad.updatedAt) ? squad.updatedAt : Date.now(),
  };
}

function sanitizeTeamStats(stats: MatchRecord['homeStats'] | undefined) {
  const num = (val: unknown) => (typeof val === 'number' && Number.isFinite(val) ? val : 0);
  return {
    possession: num(stats?.possession),
    shots: num(stats?.shots),
    shotsOnTarget: num(stats?.shotsOnTarget),
    xg: num(stats?.xg),
    passes: num(stats?.passes),
    tackles: num(stats?.tackles),
    corners: num(stats?.corners),
    yellowCards: num(stats?.yellowCards),
    redCards: num(stats?.redCards),
  };
}

function sanitizeMatchBase(match: MatchRecord) {
  const cleanEvents = (match.events ?? []).slice(0, 80).map((ev) => {
    const item: Record<string, unknown> = {
      id: clampStr(ev.id, 128, 'ev'),
      minute: clampInt(ev.minute, 0, 130, 0),
      side: ev.side === 'home' || ev.side === 'away' ? ev.side : 'neutral',
      type: ev.type || 'chance',
      text: clampStr(ev.text, 400, ''),
    };
    if (typeof ev.primaryPlayerId === 'string' && ev.primaryPlayerId.length > 0) {
      item.primaryPlayerId = ev.primaryPlayerId.slice(0, 128);
    }
    if (typeof ev.secondaryPlayerId === 'string' && ev.secondaryPlayerId.length > 0) {
      item.secondaryPlayerId = ev.secondaryPlayerId.slice(0, 128);
    }
    return item;
  });

  const payload: Record<string, unknown> = {
    id: normalizeClubId(match.id),
    playedAt: Number.isFinite(match.playedAt) ? match.playedAt : Date.now(),
    homeSquadId: clampStr(match.homeSquadId, 128, 'squad-home'),
    awaySquadId: clampStr(match.awaySquadId, 128, 'squad-away'),
    homeSquadName: clampStr(match.homeSquadName, 80, 'الفريق الأول'),
    awaySquadName: clampStr(match.awaySquadName, 80, 'الفريق الثاني'),
    homeFormation: clampStr(match.homeFormation, 20, '4-3-3'),
    awayFormation: clampStr(match.awayFormation, 20, '4-4-2'),
    homeScore: clampInt(match.homeScore, 0, 99, 0),
    awayScore: clampInt(match.awayScore, 0, 99, 0),
    homeStats: sanitizeTeamStats(match.homeStats),
    awayStats: sanitizeTeamStats(match.awayStats),
    events: cleanEvents,
  };

  if (match.motmCardId) payload.motmCardId = match.motmCardId.slice(0, 128);
  if (match.motmName) payload.motmName = match.motmName.slice(0, 80);
  if (typeof match.motmRating === 'number' && Number.isFinite(match.motmRating)) {
    payload.motmRating = Math.max(0, Math.min(10, Number(match.motmRating.toFixed(1))));
  }

  return payload;
}

export async function ensureClubAndMembership(
  user: User,
  rawClubId: string,
  localSeed: { cards: PlayerCard[]; squads: Squad[]; matches: MatchRecord[] }
): Promise<CloudClub> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('FIRESTORE_CLIENT_OFFLINE');
  }
  await resumeFirestoreNetwork();

  const clubId = normalizeClubId(rawClubId);
  const clubRef = doc(db, 'clubs', clubId);
  const clubPath = `clubs/${clubId}`;

  let clubSnap;
  try {
    clubSnap = await getDoc(clubRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, clubPath);
  }

  const displayName = clampStr(
    user.displayName || user.email?.split('@')[0],
    80,
    'مدرب'
  );

  if (!clubSnap.exists()) {
    assertWriteQuotaAvailable();
    const newClub: CloudClub = {
      id: clubId,
      name: clubId === DEFAULT_CLUB_ID ? 'دوري Amr FC المشترك' : `نادي ${clubId}`,
      ownerId: user.uid,
      ownerName: displayName,
      isOpenJoin: true,
      allowMemberWrites: true,
    };

    try {
      await setDoc(clubRef, {
        ...newClub,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, clubPath);
    }

    const memberPath = `clubs/${clubId}/members/${user.uid}`;
    try {
      await setDoc(doc(db, 'clubs', clubId, 'members', user.uid), {
        userId: user.uid,
        displayName,
        role: 'owner',
        joinedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, memberPath);
    }

    // Push initial local cards, squads, and matches to the newly created cloud club
    await uploadLocalStateToClub(clubId, user.uid, localSeed, new Set());
    return newClub;
  }

  const clubData = clubSnap.data() as CloudClub;
  const memberRef = doc(db, 'clubs', clubId, 'members', user.uid);
  const memberPath = `clubs/${clubId}/members/${user.uid}`;

  let memberSnap;
  try {
    memberSnap = await getDoc(memberRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, memberPath);
  }

  if (!memberSnap.exists()) {
    if (clubData.ownerId !== user.uid && !clubData.isOpenJoin) {
      throw new Error(
        'هذا النادي مغلق حالياً أمام الانضمام التلقائي. اطلب من مالك النادي فتح الانضمام بالرابط.'
      );
    }
    if (isFirestoreQuotaExhaustedToday()) {
      return clubData;
    }

    try {
      await setDoc(memberRef, {
        userId: user.uid,
        displayName,
        role: clubData.ownerId === user.uid ? 'owner' : 'member',
        joinedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, memberPath);
    }
  }

  return clubData;
}

export async function uploadLocalStateToClub(
  clubId: string,
  authorId: string,
  localState: { cards: PlayerCard[]; squads: Squad[]; matches: MatchRecord[] },
  existingCardIds: Set<string>
): Promise<number> {
  assertWriteQuotaAvailable();
  let uploadedCount = 0;
  const remainingSlots = Math.max(0, MAX_CARD_LIBRARY_CAPACITY - existingCardIds.size);
  const cardsToUpload = localState.cards
    .filter((c) => !existingCardIds.has(c.id))
    .slice(0, remainingSlots);

  const BATCH_SIZE = 10;
  for (let i = 0; i < cardsToUpload.length; i += BATCH_SIZE) {
    const chunk = cardsToUpload.slice(i, i + BATCH_SIZE);
    const prepared = await Promise.all(chunk.map((c) => prepareCardForCloud(c)));
    const batch = writeBatch(db);
    prepared.forEach((clean) => {
      const docPayload: Record<string, unknown> = {
        id: clean.id,
        name: clean.name,
        ovr: clean.ovr,
        position: clean.position,
        tier: clean.tier,
        displayMode: clean.displayMode,
        stats: clean.stats,
        isCustom: clean.isCustom,
        authorId,
        clientCreatedAt: clean.clientCreatedAt,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (clean.cardLabel) docPayload.cardLabel = clean.cardLabel;
      if (clean.imageUrl) docPayload.imageUrl = clean.imageUrl;
      if (clean.club) docPayload.club = clean.club;
      if (clean.nationality) docPayload.nationality = clean.nationality;
      batch.set(doc(db, 'clubs', clubId, 'cards', clean.id), docPayload);
    });

    try {
      await batch.commit();
      uploadedCount += prepared.length;
    } catch (err) {
      const firstPath = prepared[0]
        ? `clubs/${clubId}/cards/${prepared[0].id}`
        : `clubs/${clubId}/cards`;
      handleFirestoreError(err, OperationType.CREATE, firstPath);
    }
  }

  if (existingCardIds.size === 0) {
    if (localState.squads.length > 0) {
      const squadBatch = writeBatch(db);
      localState.squads.forEach((squad) => {
        const clean = sanitizeSquadBase(squad);
        squadBatch.set(doc(db, 'clubs', clubId, 'squads', clean.id), {
          ...clean,
          authorId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      try {
        await squadBatch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `clubs/${clubId}/squads`);
      }
    }

    const recentMatches = localState.matches.slice(0, 20);
    if (recentMatches.length > 0) {
      const matchBatch = writeBatch(db);
      recentMatches.forEach((match) => {
        const clean = sanitizeMatchBase(match);
        matchBatch.set(doc(db, 'clubs', clubId, 'matches', String(clean.id)), {
          ...clean,
          authorId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      try {
        await matchBatch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `clubs/${clubId}/matches`);
      }
    }
  }

  return uploadedCount;
}

export async function fetchUserOwnedClubs(userId: string): Promise<CloudClub[]> {
  if (!userId) return [];
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return [];
  }
  try {
    await resumeFirestoreNetwork();
    const snap = await getDocs(
      query(collection(db, 'clubs'), where('ownerId', '==', userId), limit(20))
    );
    return snap.docs.map((d) => {
      const data = d.data() as Partial<CloudClub>;
      return {
        id: data.id || d.id,
        name: data.name || d.id,
        ownerId: data.ownerId || userId,
        ownerName: data.ownerName || '',
        isOpenJoin: Boolean(data.isOpenJoin),
        allowMemberWrites: Boolean(data.allowMemberWrites),
      };
    });
  } catch {
    return [];
  }
}

export function subscribeToClubRoom(
  clubId: string,
  callbacks: {
    onClub: (club: CloudClub | null) => void;
    onMembers: (members: CloudMember[]) => void;
    onCards: (cards: PlayerCard[]) => void;
    onSquads: (squads: Squad[]) => void;
    onMatches: (matches: MatchRecord[]) => void;
    onError: (err: Error) => void;
  }
): () => void {
  let cancelled = false;

  const safeError = (err: unknown, op: OperationType, path: string) => {
    try {
      handleFirestoreError(err, op, path);
    } catch (wrapped) {
      callbacks.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
    }
  };

  const unsubClub = onSnapshot(
    doc(db, 'clubs', clubId),
    (snap) => {
      callbacks.onClub(snap.exists() ? (snap.data() as CloudClub) : null);
    },
    (err) => safeError(err, OperationType.GET, `clubs/${clubId}`)
  );

  getDocs(query(collection(db, 'clubs', clubId, 'members'), limit(25)))
    .then((snap) => {
      if (!cancelled) {
        callbacks.onMembers(snap.docs.map((d) => d.data() as CloudMember));
      }
    })
    .catch((err) => {
      if (!cancelled) safeError(err, OperationType.LIST, `clubs/${clubId}/members`);
    });

  const unsubCards = onSnapshot(
    query(
      collection(db, 'clubs', clubId, 'cards'),
      limit(MAX_CARD_LIBRARY_CAPACITY)
    ),
    (snap) => {
      const parsed: PlayerCard[] = snap.docs.map((d) => {
        const data = d.data();
        const fallbackStats = { pac: 75, sho: 75, pas: 75, dri: 75, def: 75, phy: 75 };
        return {
          id: d.id,
          name: typeof data.name === 'string' && data.name ? data.name : 'لاعب مخصص',
          cardLabel: typeof data.cardLabel === 'string' ? data.cardLabel : undefined,
          ovr: typeof data.ovr === 'number' && Number.isFinite(data.ovr) ? data.ovr : 85,
          position: (typeof data.position === 'string' ? data.position : 'CM') as Position,
          tier: (typeof data.tier === 'string' ? data.tier : 'gold') as CardTier,
          displayMode: data.displayMode === 'full-card' ? 'full-card' : 'portrait',
          imageUrl: typeof data.imageUrl === 'string' ? data.imageUrl : undefined,
          club: typeof data.club === 'string' ? data.club : undefined,
          nationality: typeof data.nationality === 'string' ? data.nationality : undefined,
          stats:
            data.stats && typeof data.stats === 'object'
              ? {
                  pac: clampInt(data.stats.pac, 1, 99, 75),
                  sho: clampInt(data.stats.sho, 1, 99, 75),
                  pas: clampInt(data.stats.pas, 1, 99, 75),
                  dri: clampInt(data.stats.dri, 1, 99, 75),
                  def: clampInt(data.stats.def, 1, 99, 75),
                  phy: clampInt(data.stats.phy, 1, 99, 75),
                }
              : fallbackStats,
          isCustom: data.isCustom !== false,
          createdAt: typeof data.clientCreatedAt === 'number' ? data.clientCreatedAt : 0,
        };
      });
      parsed.sort((a, b) => b.createdAt - a.createdAt);
      callbacks.onCards(parsed);
    },
    (err) => safeError(err, OperationType.LIST, `clubs/${clubId}/cards`)
  );

  const unsubSquads = onSnapshot(
    query(collection(db, 'clubs', clubId, 'squads'), limit(20)),
    (snap) => {
      const parsed: Squad[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: data.id,
          name: data.name,
          accentColor: data.accentColor,
          formation: data.formation,
          tacticalStyle: data.tacticalStyle,
          starters: Array.from({ length: 11 }, (_, idx) => {
            const val = data.starters?.[idx];
            return typeof val === 'string' && val.length > 0 ? val : null;
          }),
          bench: Array.from({ length: 7 }, (_, idx) => {
            const val = data.bench?.[idx];
            return typeof val === 'string' && val.length > 0 ? val : null;
          }),
          updatedAt:
            typeof data.clientUpdatedAt === 'number' ? data.clientUpdatedAt : Date.now(),
        };
      });
      parsed.sort((a, b) => a.id.localeCompare(b.id));
      callbacks.onSquads(parsed);
    },
    (err) => safeError(err, OperationType.LIST, `clubs/${clubId}/squads`)
  );

  getDocs(
    query(
      collection(db, 'clubs', clubId, 'matches'),
      limit(25)
    )
  )
    .then((snap) => {
      if (cancelled) return;
      const parsed: MatchRecord[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: data.id,
          playedAt: data.playedAt,
          homeSquadId: data.homeSquadId,
          awaySquadId: data.awaySquadId,
          homeSquadName: data.homeSquadName,
          awaySquadName: data.awaySquadName,
          homeFormation: data.homeFormation,
          awayFormation: data.awayFormation,
          homeScore: data.homeScore,
          awayScore: data.awayScore,
          motmCardId: data.motmCardId,
          motmName: data.motmName,
          motmRating: data.motmRating,
          homeStats: data.homeStats,
          awayStats: data.awayStats,
          events: data.events,
        };
      });
      parsed.sort((a, b) => (b.playedAt ?? 0) - (a.playedAt ?? 0));
      callbacks.onMatches(parsed);
    })
    .catch((err) => {
      if (!cancelled) safeError(err, OperationType.LIST, `clubs/${clubId}/matches`);
    });

  return () => {
    cancelled = true;
    unsubClub();
    unsubCards();
    unsubSquads();
  };
}

export async function saveCardToCloud(
  clubId: string,
  authorId: string,
  card: PlayerCard,
  existsInCloud: boolean
): Promise<void> {
  assertWriteQuotaAvailable();
  const clean = await prepareCardForCloud(card);
  const path = `clubs/${clubId}/cards/${clean.id}`;
  const ref = doc(db, 'clubs', clubId, 'cards', clean.id);

  try {
    if (!existsInCloud) {
      const docPayload: Record<string, unknown> = {
        id: clean.id,
        name: clean.name,
        ovr: clean.ovr,
        position: clean.position,
        tier: clean.tier,
        displayMode: clean.displayMode,
        stats: clean.stats,
        isCustom: clean.isCustom,
        authorId,
        clientCreatedAt: clean.clientCreatedAt,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (clean.cardLabel) docPayload.cardLabel = clean.cardLabel;
      if (clean.imageUrl) docPayload.imageUrl = clean.imageUrl;
      if (clean.club) docPayload.club = clean.club;
      if (clean.nationality) docPayload.nationality = clean.nationality;
      await setDoc(ref, docPayload);
    } else {
      await updateDoc(ref, {
        name: clean.name,
        cardLabel: clean.cardLabel ? clean.cardLabel : deleteField(),
        ovr: clean.ovr,
        position: clean.position,
        tier: clean.tier,
        displayMode: clean.displayMode,
        stats: clean.stats,
        imageUrl: clean.imageUrl ? clean.imageUrl : deleteField(),
        club: clean.club ? clean.club : deleteField(),
        nationality: clean.nationality ? clean.nationality : deleteField(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(
      err,
      existsInCloud ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}

export async function saveCardsBatchToCloud(
  clubId: string,
  authorId: string,
  cards: PlayerCard[],
  cloudCardIds: Set<string>
): Promise<void> {
  assertWriteQuotaAvailable();
  const BATCH_SIZE = 10;
  for (let i = 0; i < cards.length; i += BATCH_SIZE) {
    const chunk = cards.slice(i, i + BATCH_SIZE);
    const prepared = await Promise.all(chunk.map((c) => prepareCardForCloud(c)));
    const batch = writeBatch(db);
    let hasUpdate = false;

    prepared.forEach((clean) => {
      const ref = doc(db, 'clubs', clubId, 'cards', clean.id);
      const exists = cloudCardIds.has(clean.id);
      if (!exists) {
        const docPayload: Record<string, unknown> = {
          id: clean.id,
          name: clean.name,
          ovr: clean.ovr,
          position: clean.position,
          tier: clean.tier,
          displayMode: clean.displayMode,
          stats: clean.stats,
          isCustom: clean.isCustom,
          authorId,
          clientCreatedAt: clean.clientCreatedAt,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (clean.cardLabel) docPayload.cardLabel = clean.cardLabel;
        if (clean.imageUrl) docPayload.imageUrl = clean.imageUrl;
        if (clean.club) docPayload.club = clean.club;
        if (clean.nationality) docPayload.nationality = clean.nationality;
        batch.set(ref, docPayload);
      } else {
        hasUpdate = true;
        batch.update(ref, {
          name: clean.name,
          cardLabel: clean.cardLabel ? clean.cardLabel : deleteField(),
          ovr: clean.ovr,
          position: clean.position,
          tier: clean.tier,
          displayMode: clean.displayMode,
          stats: clean.stats,
          imageUrl: clean.imageUrl ? clean.imageUrl : deleteField(),
          club: clean.club ? clean.club : deleteField(),
          nationality: clean.nationality ? clean.nationality : deleteField(),
          updatedAt: serverTimestamp(),
        });
      }
    });

    try {
      await batch.commit();
      prepared.forEach((clean) => cloudCardIds.add(clean.id));
    } catch (err) {
      const firstPath = prepared[0]
        ? `clubs/${clubId}/cards/${prepared[0].id}`
        : `clubs/${clubId}/cards`;
      handleFirestoreError(
        err,
        hasUpdate ? OperationType.UPDATE : OperationType.CREATE,
        firstPath
      );
    }
  }
}

export async function deleteCardFromCloud(clubId: string, cardId: string): Promise<void> {
  assertWriteQuotaAvailable();
  const cleanId = normalizeClubId(cardId);
  const path = `clubs/${clubId}/cards/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'clubs', clubId, 'cards', cleanId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function deleteCardsBatchFromCloud(
  clubId: string,
  cardIds: string[],
  cloudCardIds: Set<string>
): Promise<void> {
  assertWriteQuotaAvailable();
  const targetIds = cardIds
    .map((id) => normalizeClubId(id))
    .filter((cleanId) => cloudCardIds.has(cleanId));
  if (targetIds.length === 0) return;

  const BATCH_SIZE = 100;
  for (let i = 0; i < targetIds.length; i += BATCH_SIZE) {
    const chunk = targetIds.slice(i, i + BATCH_SIZE);
    const batch = writeBatch(db);
    chunk.forEach((cleanId) => {
      batch.delete(doc(db, 'clubs', clubId, 'cards', cleanId));
    });
    try {
      await batch.commit();
      chunk.forEach((cleanId) => cloudCardIds.delete(cleanId));
    } catch (err) {
      const firstPath = chunk[0]
        ? `clubs/${clubId}/cards/${chunk[0]}`
        : `clubs/${clubId}/cards`;
      handleFirestoreError(err, OperationType.DELETE, firstPath);
    }
  }
}

function hasCardChangedInCloud(
  clean: SanitizedCardPayload,
  existing: Record<string, unknown>,
  rawImageUrl?: string
): boolean {
  const strOrEmpty = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const existingStats =
    existing.stats && typeof existing.stats === 'object'
      ? (existing.stats as Record<string, unknown>)
      : {};

  if (strOrEmpty(existing.name) !== clean.name) return true;
  if (strOrEmpty(existing.cardLabel) !== (clean.cardLabel ?? '')) return true;
  if (Number(existing.ovr) !== clean.ovr) return true;
  if (strOrEmpty(existing.position) !== clean.position) return true;
  if (strOrEmpty(existing.tier) !== clean.tier) return true;
  if ((existing.displayMode === 'full-card' ? 'full-card' : 'portrait') !== clean.displayMode) {
    return true;
  }
  if (strOrEmpty(existing.club) !== (clean.club ?? '')) return true;
  if (strOrEmpty(existing.nationality) !== (clean.nationality ?? '')) return true;

  if (
    Number(existingStats.pac) !== clean.stats.pac ||
    Number(existingStats.sho) !== clean.stats.sho ||
    Number(existingStats.pas) !== clean.stats.pas ||
    Number(existingStats.dri) !== clean.stats.dri ||
    Number(existingStats.def) !== clean.stats.def ||
    Number(existingStats.phy) !== clean.stats.phy
  ) {
    return true;
  }

  const existingImg = typeof existing.imageUrl === 'string' ? existing.imageUrl : '';
  const incomingImg = clean.imageUrl ?? '';
  if (existingImg !== incomingImg) {
    if (rawImageUrl && rawImageUrl === existingImg) {
      return false;
    }
    return true;
  }

  return false;
}

/**
 * Reconciles Firestore `clubs/{clubId}/cards` so it contains ONLY the cards currently
 * inside `libraryCards`: deletes any remote card absent from `libraryCards`, creates
 * missing cards, and updates cards whose fields/stats/image changed (skipping no-ops).
 */
export async function reconcileCardsInCloud(
  clubId: string,
  authorId: string,
  libraryCards: PlayerCard[],
  cloudCardIds: Set<string>
): Promise<{ created: number; updated: number; deleted: number; activeIds: string[] }> {
  assertWriteQuotaAvailable();
  const cardsColPath = `clubs/${clubId}/cards`;

  let snap;
  try {
    snap = await getDocs(
      query(collection(db, 'clubs', clubId, 'cards'), limit(MAX_CARD_LIBRARY_CAPACITY))
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, cardsColPath);
  }

  const existingDocs = new Map<string, Record<string, unknown>>();
  snap.docs.forEach((d) => {
    existingDocs.set(d.id, d.data() as Record<string, unknown>);
  });

  const keepById = new Map<string, PlayerCard>();
  for (const card of libraryCards) {
    if (!card || !card.id) continue;
    const cleanId = normalizeClubId(card.id);
    if (!keepById.has(cleanId)) {
      keepById.set(cleanId, card);
    }
  }

  const idsToDelete: string[] = [];
  existingDocs.forEach((_data, docId) => {
    if (!keepById.has(docId)) {
      idsToDelete.push(docId);
    }
  });

  let deleted = 0;
  const DELETE_BATCH_SIZE = 100;
  for (let i = 0; i < idsToDelete.length; i += DELETE_BATCH_SIZE) {
    const chunk = idsToDelete.slice(i, i + DELETE_BATCH_SIZE);
    const batch = writeBatch(db);
    chunk.forEach((docId) => {
      batch.delete(doc(db, 'clubs', clubId, 'cards', docId));
    });
    try {
      await batch.commit();
      deleted += chunk.length;
    } catch (err) {
      const firstPath = chunk[0] ? `${cardsColPath}/${chunk[0]}` : cardsColPath;
      handleFirestoreError(err, OperationType.DELETE, firstPath);
    }
  }

  const toCreate: PlayerCard[] = [];
  const toUpdate: Array<{ card: PlayerCard; existing: Record<string, unknown> }> = [];
  keepById.forEach((card, cleanId) => {
    const existing = existingDocs.get(cleanId);
    if (!existing) {
      toCreate.push(card);
    } else {
      const rawSanitized = sanitizeCardBase(card);
      const rawImg = typeof card.imageUrl === 'string' ? card.imageUrl : '';
      if (hasCardChangedInCloud(rawSanitized, existing, rawImg)) {
        toUpdate.push({ card, existing });
      }
    }
  });

  let created = 0;
  let updated = 0;
  const WRITE_BATCH_SIZE = 10;

  for (let i = 0; i < toCreate.length; i += WRITE_BATCH_SIZE) {
    const chunk = toCreate.slice(i, i + WRITE_BATCH_SIZE);
    const prepared = await Promise.all(chunk.map((c) => prepareCardForCloud(c)));
    const batch = writeBatch(db);
    prepared.forEach((clean) => {
      const docPayload: Record<string, unknown> = {
        id: clean.id,
        name: clean.name,
        ovr: clean.ovr,
        position: clean.position,
        tier: clean.tier,
        displayMode: clean.displayMode,
        stats: clean.stats,
        isCustom: clean.isCustom,
        authorId,
        clientCreatedAt: clean.clientCreatedAt,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (clean.cardLabel) docPayload.cardLabel = clean.cardLabel;
      if (clean.imageUrl) docPayload.imageUrl = clean.imageUrl;
      if (clean.club) docPayload.club = clean.club;
      if (clean.nationality) docPayload.nationality = clean.nationality;
      batch.set(doc(db, 'clubs', clubId, 'cards', clean.id), docPayload);
    });
    try {
      await batch.commit();
      created += prepared.length;
    } catch (err) {
      const firstPath = prepared[0] ? `${cardsColPath}/${prepared[0].id}` : cardsColPath;
      handleFirestoreError(err, OperationType.CREATE, firstPath);
    }
  }

  for (let i = 0; i < toUpdate.length; i += WRITE_BATCH_SIZE) {
    const chunk = toUpdate.slice(i, i + WRITE_BATCH_SIZE);
    const preparedItems = await Promise.all(
      chunk.map(async ({ card, existing }) => ({
        clean: await prepareCardForCloud(card),
        existing,
        rawImageUrl: typeof card.imageUrl === 'string' ? card.imageUrl : '',
      }))
    );
    const changedItems = preparedItems.filter(({ clean, existing, rawImageUrl }) =>
      hasCardChangedInCloud(clean, existing, rawImageUrl)
    );
    if (changedItems.length === 0) continue;

    const batch = writeBatch(db);
    changedItems.forEach(({ clean }) => {
      batch.update(doc(db, 'clubs', clubId, 'cards', clean.id), {
        name: clean.name,
        cardLabel: clean.cardLabel ? clean.cardLabel : deleteField(),
        ovr: clean.ovr,
        position: clean.position,
        tier: clean.tier,
        displayMode: clean.displayMode,
        stats: clean.stats,
        imageUrl: clean.imageUrl ? clean.imageUrl : deleteField(),
        club: clean.club ? clean.club : deleteField(),
        nationality: clean.nationality ? clean.nationality : deleteField(),
        updatedAt: serverTimestamp(),
      });
    });
    try {
      await batch.commit();
      updated += changedItems.length;
    } catch (err) {
      const firstPath = changedItems[0]
        ? `${cardsColPath}/${changedItems[0].clean.id}`
        : cardsColPath;
      handleFirestoreError(err, OperationType.UPDATE, firstPath);
    }
  }

  const activeIds = Array.from(keepById.keys());
  cloudCardIds.clear();
  activeIds.forEach((id) => cloudCardIds.add(id));

  return { created, updated, deleted, activeIds };
}

export async function saveSquadToCloud(
  clubId: string,
  authorId: string,
  squad: Squad,
  existsInCloud: boolean
): Promise<void> {
  assertWriteQuotaAvailable();
  const clean = sanitizeSquadBase(squad);
  const path = `clubs/${clubId}/squads/${clean.id}`;
  const ref = doc(db, 'clubs', clubId, 'squads', clean.id);

  try {
    if (!existsInCloud) {
      await setDoc(ref, {
        ...clean,
        authorId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        name: clean.name,
        accentColor: clean.accentColor,
        formation: clean.formation,
        tacticalStyle: clean.tacticalStyle,
        starters: clean.starters,
        bench: clean.bench,
        clientUpdatedAt: clean.clientUpdatedAt,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(
      err,
      existsInCloud ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}

export async function saveSquadsBatchToCloud(
  clubId: string,
  authorId: string,
  squads: Squad[],
  cloudSquadIds: Set<string>
): Promise<void> {
  if (squads.length === 0) return;
  assertWriteQuotaAvailable();
  const batch = writeBatch(db);
  let hasUpdate = false;

  squads.forEach((squad) => {
    const clean = sanitizeSquadBase(squad);
    const ref = doc(db, 'clubs', clubId, 'squads', clean.id);
    if (!cloudSquadIds.has(clean.id)) {
      batch.set(ref, {
        ...clean,
        authorId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      hasUpdate = true;
      batch.update(ref, {
        name: clean.name,
        accentColor: clean.accentColor,
        formation: clean.formation,
        tacticalStyle: clean.tacticalStyle,
        starters: clean.starters,
        bench: clean.bench,
        clientUpdatedAt: clean.clientUpdatedAt,
        updatedAt: serverTimestamp(),
      });
    }
  });

  try {
    await batch.commit();
    squads.forEach((sq) => cloudSquadIds.add(normalizeClubId(sq.id)));
  } catch (err) {
    const firstId = squads[0] ? normalizeClubId(squads[0].id) : 'squad';
    handleFirestoreError(
      err,
      hasUpdate ? OperationType.UPDATE : OperationType.CREATE,
      `clubs/${clubId}/squads/${firstId}`
    );
  }
}

export async function deleteSquadFromCloud(clubId: string, squadId: string): Promise<void> {
  assertWriteQuotaAvailable();
  const cleanId = normalizeClubId(squadId);
  const path = `clubs/${clubId}/squads/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'clubs', clubId, 'squads', cleanId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveMatchToCloud(
  clubId: string,
  authorId: string,
  match: MatchRecord
): Promise<void> {
  assertWriteQuotaAvailable();
  const clean = sanitizeMatchBase(match);
  const matchId = String(clean.id);
  const path = `clubs/${clubId}/matches/${matchId}`;
  try {
    await setDoc(doc(db, 'clubs', clubId, 'matches', matchId), {
      ...clean,
      authorId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function clearMatchesInCloud(clubId: string): Promise<void> {
  assertWriteQuotaAvailable();
  const path = `clubs/${clubId}/matches`;
  try {
    const snap = await getDocs(query(collection(db, 'clubs', clubId, 'matches'), limit(50)));
    if (snap.empty) return;
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function updateClubSettingsInCloud(
  clubId: string,
  patch: Partial<Pick<CloudClub, 'name' | 'isOpenJoin' | 'allowMemberWrites'>>
): Promise<void> {
  assertWriteQuotaAvailable();
  const path = `clubs/${clubId}`;
  const cleanPatch: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (typeof patch.name === 'string') {
    cleanPatch.name = clampStr(patch.name, 80, clubId);
  }
  if (typeof patch.isOpenJoin === 'boolean') {
    cleanPatch.isOpenJoin = patch.isOpenJoin;
  }
  if (typeof patch.allowMemberWrites === 'boolean') {
    cleanPatch.allowMemberWrites = patch.allowMemberWrites;
  }
  try {
    await updateDoc(doc(db, 'clubs', clubId), cleanPatch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}
