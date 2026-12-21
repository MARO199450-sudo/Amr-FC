import { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import { Moon, Sun } from 'lucide-react';
import { CardLibrary } from './components/CardLibrary';
import { CardModal } from './components/CardModal';
import { CloudSyncBar } from './components/CloudSyncBar';
import { HiddenPlayerDraft } from './components/HiddenPlayerDraft';
import { MatchHistory } from './components/MatchHistory';
import { MatchSimulator } from './components/MatchSimulator';
import { OfflineIndicator } from './components/OfflineIndicator';
import { SecretBoxDraft } from './components/SecretBoxDraft';
import { SquadBuilder } from './components/SquadBuilder';
import { STARTER_CARDS, STARTER_SQUADS } from './data/starterData';
import {
  auth,
  clearFirestoreQuotaExhaustedToday,
  googleProvider,
  isFirestoreQuotaError,
  isFirestoreQuotaExhaustedToday,
  markFirestoreQuotaExhaustedToday,
  resumeFirestoreNetwork,
} from './firebase';
import { usePWAInstall } from './hooks/usePWAInstall';
import {
  MAX_CARD_LIBRARY_CAPACITY,
  MatchRecord,
  PlayerCard,
  Squad,
} from './types/fifa';
import {
  clearMatchesInCloud,
  CloudClub,
  CloudMember,
  deleteCardFromCloud,
  deleteCardsBatchFromCloud,
  deleteSquadFromCloud,
  ensureClubAndMembership,
  fetchUserOwnedClubs,
  getInitialClubId,
  isPrimaryAdminUser,
  normalizeClubId,
  reconcileCardsInCloud,
  saveActiveClubId,
  saveCardsBatchToCloud,
  saveMatchToCloud,
  saveSquadsBatchToCloud,
  saveSquadToCloud,
  subscribeToClubRoom,
  updateClubSettingsInCloud,
  uploadLocalStateToClub,
} from './utils/cloudSync';
import { useLanguage } from './utils/i18n';
import {
  loadAppState,
  loadDeletedCardIds,
  loadFavoriteCardIds,
  loadHiddenDraftState,
  loadSecretBoxState,
  loadSyncedCloudCardIds,
  markCardsDeleted,
  markCardsSyncedToCloud,
  removeCardsFromBackup,
  replaceCustomCardsBackup,
  replaceSyncedCloudCardIds,
  saveAppState,
  saveCustomCardsBackup,
  saveFavoriteCardIds,
  unmarkCardsDeleted,
  unmarkCardsSyncedToCloud,
} from './utils/storage';

type ActiveTab = 'squads' | 'cards' | 'hidden-draft' | 'secret-box' | 'match' | 'history';
type ThemeMode = 'dark' | 'light';

const THEME_STORAGE_KEY = 'amr_fc_theme';

function loadInitialTheme(): ThemeMode {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') {
      return saved;
    }
  } catch {
    // Ignore storage read failures
  }
  return 'dark';
}

export type SaveStatus = 'idle' | 'dirty' | 'saving' | 'saved';

export default function App() {
  const { isInstalled } = usePWAInstall();
  const { lang, setLang, t } = useLanguage();
  const [theme, setTheme] = useState<ThemeMode>(() => loadInitialTheme());
  const [hydrated, setHydrated] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [activeClubId, setActiveClubId] = useState<string>(() => getInitialClubId());
  const [cloudClub, setCloudClub] = useState<CloudClub | null>(null);
  const [members, setMembers] = useState<CloudMember[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);
  const [cloudQuotaReached, setCloudQuotaReached] = useState<boolean>(() =>
    isFirestoreQuotaExhaustedToday()
  );
  const [authError, setAuthError] = useState<string | null>(null);
  const [fatalError, setFatalError] = useState<Error | null>(null);
  const [syncNonce, setSyncNonce] = useState(0);

  const [activeTab, setActiveTab] = useState<ActiveTab>('squads');
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const firstRenderAfterHydrate = useRef(true);
  const applyingRemoteRef = useRef(false);

  const [ownedClubs, setOwnedClubs] = useState<CloudClub[]>([]);
  const [cloudCardIdSet, setCloudCardIdSet] = useState<Set<string>>(() => new Set());
  const [localSavedCards, setLocalSavedCards] = useState<PlayerCard[]>([]);
  const [cards, setCards] = useState<PlayerCard[]>(STARTER_CARDS);
  const [squads, setSquads] = useState<Squad[]>(STARTER_SQUADS);
  const [activeSquadId, setActiveSquadId] = useState<string>(STARTER_SQUADS[0].id);
  const [matches, setMatches] = useState<MatchRecord[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => loadFavoriteCardIds());

  const cardsRef = useRef<PlayerCard[]>(cards);
  const localSavedCardsRef = useRef<PlayerCard[]>(localSavedCards);
  const deletedCardIdsRef = useRef<Set<string>>(new Set(loadDeletedCardIds()));
  const syncedCloudIdsRef = useRef<Set<string>>(new Set(loadSyncedCloudCardIds()));
  const squadsRef = useRef<Squad[]>(squads);
  const matchesRef = useRef<MatchRecord[]>(matches);
  const cloudCardIdsRef = useRef<Set<string>>(new Set());
  const cloudCardsLoadedRef = useRef(false);
  const cloudSquadIdsRef = useRef<Set<string>>(new Set());
  const lastSyncedSquadJsonRef = useRef<Map<string, string>>(new Map());
  const pendingSquadTimersRef = useRef<Record<string, number>>({});
  const pendingSquadsRef = useRef<Map<string, Squad>>(new Map());

  cardsRef.current = cards;
  localSavedCardsRef.current = localSavedCards;
  squadsRef.current = squads;
  matchesRef.current = matches;

  // Modal state for creating / editing FIFA cards
  const [cardModalOpen, setCardModalOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<PlayerCard | null>(null);

  // Pre-selected squads and launch mode for match simulation
  const [matchSelection, setMatchSelection] = useState<{
    homeId?: string;
    awayId?: string;
    overrideSquads?: [Squad, Squad];
    simAction?: 'setup' | 'live' | 'instant';
    actionKey?: number;
  }>({});

  // Sync dark/light theme attribute, meta theme-color, and localStorage
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', theme === 'light' ? '#EEF2F7' : '#0B1117');
    }
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage write failures
    }
  }, [theme]);

  // Hydrate from IndexedDB & fallback backup on initial mount
  useEffect(() => {
    let active = true;
    loadAppState().then((saved) => {
      if (!active) return;
      const customCards = (saved?.cards ?? [])
        .filter((c) => Boolean(c && c.id && c.name))
        .map((c) => ({ ...c, isCustom: c.isCustom !== false }));
      const validIds = new Set(customCards.map((c) => c.id));
      setLocalSavedCards(customCards);
      setCards(customCards);
      if (customCards.length > 0) {
        void saveCustomCardsBackup(customCards);
      }

      const cleanedSquads =
        saved?.squads && saved.squads.length > 0
          ? saved.squads.map((sq) => ({
              ...sq,
              starters: Array.from({ length: 11 }, (_, idx) => {
                const id = sq.starters?.[idx];
                return id && validIds.has(id) ? id : null;
              }),
              bench: Array.from({ length: 7 }, (_, idx) => {
                const id = sq.bench?.[idx];
                return id && validIds.has(id) ? id : null;
              }),
            }))
          : STARTER_SQUADS;

      setSquads(cleanedSquads);
      setActiveSquadId(cleanedSquads[0].id);

      if (saved?.matches) {
        setMatches(saved.matches);
      }

      setHydrated(true);
    });
    return () => {
      active = false;
    };
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (!firebaseUser) {
        setCloudClub(null);
        setOwnedClubs([]);
        setMembers([]);
        cloudCardIdsRef.current = new Set();
        cloudCardsLoadedRef.current = false;
        setCloudCardIdSet(new Set());
        cloudSquadIdsRef.current = new Set();
      }
    });
    return unsub;
  }, []);

  const handleCloudError = (err: unknown) => {
    setIsSyncing(false);
    const isCooldownSentinel =
      err instanceof Error && err.message === 'FIRESTORE_WRITE_QUOTA_COOLDOWN';
    if (isCooldownSentinel || isFirestoreQuotaError(err)) {
      Object.values(pendingSquadTimersRef.current).forEach((timerId) =>
        window.clearTimeout(timerId)
      );
      pendingSquadTimersRef.current = {};
      pendingSquadsRef.current.clear();
      markFirestoreQuotaExhaustedToday();
      setCloudQuotaReached(true);
      setAuthError(null);
      return;
    }
    const msg =
      err instanceof Error
        ? err.message
        : t('تعذر الاتصال بالنادي السحابي.', 'Unable to connect to the cloud club.');
    const lower = msg.toLowerCase();
    if (
      msg === 'FIRESTORE_CLIENT_OFFLINE' ||
      lower.includes('offline') ||
      lower.includes('unavailable')
    ) {
      setAuthError(
        t(
          'الاتصال بالسحابة غير متاح حالياً؛ يتم الحفظ محلياً على جهازك.',
          'Cloud connection is currently unavailable; changes are saved locally.'
        )
      );
      return;
    }
    if (msg.startsWith('{')) {
      setFatalError(err instanceof Error ? err : new Error(msg));
    } else {
      setAuthError(msg);
    }
  };

  // Automatically retry cloud sync when the browser reconnects
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onOnline = () => {
      if (!isFirestoreQuotaExhaustedToday()) {
        setAuthError(null);
        setSyncNonce((n) => n + 1);
      }
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, []);

  // Subscribe to Firestore shared club room when signed in & hydrated
  useEffect(() => {
    if (!hydrated || !authReady || !user) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setIsSyncing(false);
      setAuthError(
        t(
          'الاتصال بالسحابة غير متاح حالياً؛ يتم الحفظ محلياً على جهازك.',
          'Cloud connection is currently unavailable; changes are saved locally.'
        )
      );
      return;
    }

    let cancelled = false;
    let unsubscribeRoom: (() => void) | null = null;
    cloudCardsLoadedRef.current = false;
    setIsSyncing(true);
    setAuthError(null);

    void fetchUserOwnedClubs(user.uid).then((clubsList) => {
      if (!cancelled) {
        setOwnedClubs(clubsList);
      }
    });

    ensureClubAndMembership(user, activeClubId, {
      cards: cardsRef.current,
      squads: squadsRef.current,
      matches: matchesRef.current,
    })
      .then((clubInfo) => {
        if (cancelled) return;
        setCloudClub(clubInfo);
        setOwnedClubs((prev) =>
          clubInfo.ownerId === user.uid && !prev.some((c) => c.id === clubInfo.id)
            ? [clubInfo, ...prev]
            : prev
        );

        unsubscribeRoom = subscribeToClubRoom(clubInfo.id, {
          onClub: (nextClub) => {
            if (!cancelled) setCloudClub(nextClub);
          },
          onMembers: (nextMembers) => {
            if (!cancelled) setMembers(nextMembers);
          },
          onCards: (cloudCards) => {
            if (cancelled) return;
            cloudCardsLoadedRef.current = true;
            const normalizedCloud = cloudCards
              .map((c) => ({
                ...c,
                isCustom: c.isCustom !== false,
              }))
              .filter(
                (c) =>
                  !deletedCardIdsRef.current.has(c.id) &&
                  !deletedCardIdsRef.current.has(normalizeClubId(c.id))
              );
            const cloudIds = new Set(cloudCards.map((c) => c.id));
            cloudCardIdsRef.current = cloudIds;
            setCloudCardIdSet(new Set(cloudIds));

            const unsyncedLocal = localSavedCardsRef.current.filter(
              (c) =>
                !cloudIds.has(c.id) &&
                !cloudIds.has(normalizeClubId(c.id)) &&
                !deletedCardIdsRef.current.has(c.id) &&
                !deletedCardIdsRef.current.has(normalizeClubId(c.id)) &&
                !syncedCloudIdsRef.current.has(c.id) &&
                !syncedCloudIdsRef.current.has(normalizeClubId(c.id))
            );
            const updatedSynced = replaceSyncedCloudCardIds(Array.from(cloudIds));
            syncedCloudIdsRef.current = new Set(updatedSynced);

            const mergedCards = [...unsyncedLocal, ...normalizedCloud];
            localSavedCardsRef.current = mergedCards;
            applyingRemoteRef.current = true;
            setCards(mergedCards);
            void replaceCustomCardsBackup(mergedCards).then((backedUp) => {
              if (!cancelled) setLocalSavedCards(backedUp);
            });
            setIsSyncing(false);
          },
          onSquads: (cloudSquads) => {
            if (cancelled) return;
            cloudSquadIdsRef.current = new Set(cloudSquads.map((s) => s.id));
            const nextJsonMap = new Map<string, string>();
            cloudSquads.forEach((sq) => {
              nextJsonMap.set(
                sq.id,
                JSON.stringify({
                  name: sq.name,
                  accentColor: sq.accentColor,
                  formation: sq.formation,
                  tacticalStyle: sq.tacticalStyle,
                  starters: sq.starters,
                  bench: sq.bench,
                })
              );
            });
            lastSyncedSquadJsonRef.current = nextJsonMap;
            applyingRemoteRef.current = true;
            const nextSquads = cloudSquads.length > 0 ? cloudSquads : STARTER_SQUADS;
            setSquads(nextSquads);
            setActiveSquadId((prev) =>
              nextSquads.some((s) => s.id === prev) ? prev : nextSquads[0].id
            );
            setIsSyncing(false);
          },
          onMatches: (cloudMatches) => {
            if (cancelled) return;
            applyingRemoteRef.current = true;
            setMatches(cloudMatches);
          },
          onError: (err) => {
            if (!cancelled) {
              if (unsubscribeRoom) {
                unsubscribeRoom();
                unsubscribeRoom = null;
              }
              handleCloudError(err);
            }
          },
        });
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          handleCloudError(err);
        }
      });

    return () => {
      cancelled = true;
      if (unsubscribeRoom) unsubscribeRoom();
    };
  }, [hydrated, authReady, user, activeClubId, syncNonce]);

  // Persist local cache to IndexedDB when state changes
  useEffect(() => {
    if (!hydrated) return;
    if (firstRenderAfterHydrate.current) {
      firstRenderAfterHydrate.current = false;
      return;
    }
    if (applyingRemoteRef.current) {
      applyingRemoteRef.current = false;
      saveAppState({ cards, squads, matches });
      return;
    }
    setSaveStatus('dirty');
    saveAppState({ cards, squads, matches });
  }, [cards, squads, matches, hydrated]);

  if (fatalError) {
    throw fatalError;
  }

  const canManageCards =
    !user ||
    cloudQuotaReached ||
    isPrimaryAdminUser(user) ||
    (Boolean(cloudClub) && cloudClub!.ownerId === user.uid);

  const canWriteCloud = Boolean(
    user &&
      !cloudQuotaReached &&
      cloudClub &&
      (cloudClub.ownerId === user.uid ||
        isPrimaryAdminUser(user) ||
        cloudClub.allowMemberWrites)
  );

  const localOnlyCards = useMemo(() => {
    if (!user) return [];
    return cards.filter(
      (c) =>
        !cloudCardIdSet.has(c.id) &&
        !cloudCardIdSet.has(normalizeClubId(c.id)) &&
        !deletedCardIdsRef.current.has(c.id) &&
        !deletedCardIdsRef.current.has(normalizeClubId(c.id))
    );
  }, [user, cards, cloudCardIdSet]);

  const flushPendingSquads = async () => {
    const timers = pendingSquadTimersRef.current;
    Object.values(timers).forEach((t) => window.clearTimeout(t));
    pendingSquadTimersRef.current = {};

    if (!user || !canWriteCloud) {
      pendingSquadsRef.current.clear();
      return;
    }

    const entries = Array.from(pendingSquadsRef.current.values());
    pendingSquadsRef.current.clear();

    if (entries.length > 0) {
      await saveSquadsBatchToCloud(
        activeClubId,
        user.uid,
        entries,
        cloudSquadIdsRef.current
      );
    }
  };

  const handleSignIn = async () => {
    setAuthError(null);
    const exhausted = isFirestoreQuotaExhaustedToday();
    setCloudQuotaReached(exhausted);
    if (!exhausted) {
      await resumeFirestoreNetwork();
    }
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(
          t(
            'تعذر تسجيل الدخول بحساب جوجل. حاول مرة أخرى.',
            'Failed to sign in with Google. Please try again.'
          )
        );
      }
    }
  };

  const handleSignOut = async () => {
    try {
      await flushPendingSquads();
    } catch (err) {
      handleCloudError(err);
    }
    setCloudQuotaReached(isFirestoreQuotaExhaustedToday());
    setAuthError(null);
    await signOut(auth);
  };

  const handleSwitchClub = async (nextClubId: string) => {
    try {
      await flushPendingSquads();
    } catch (err) {
      handleCloudError(err);
    }
    const normalized = normalizeClubId(nextClubId);
    saveActiveClubId(normalized);
    const exhausted = isFirestoreQuotaExhaustedToday();
    setCloudQuotaReached(exhausted);
    if (!exhausted) {
      await resumeFirestoreNetwork();
    }
    setActiveClubId(normalized);
  };

  const handleRetryCloudSync = () => {
    setAuthError(null);
    clearFirestoreQuotaExhaustedToday();
    void resumeFirestoreNetwork().then(() => {
      setCloudQuotaReached(false);
      setSyncNonce((n) => n + 1);
    });
  };

  const handleToggleMemberWrites = async (allow: boolean) => {
    if (!user || !cloudClub || cloudClub.ownerId !== user.uid || cloudQuotaReached) return;
    try {
      await updateClubSettingsInCloud(activeClubId, { allowMemberWrites: allow });
    } catch (err) {
      handleCloudError(err);
    }
  };

  const handlePushSpecificLocalCards = async (targetCardIds?: string[]) => {
    if (!user) return;
    const filterSet = targetCardIds ? new Set(targetCardIds) : null;
    const targets = filterSet
      ? localOnlyCards.filter((c) => filterSet.has(c.id))
      : localOnlyCards;
    if (targets.length === 0) return;

    clearFirestoreQuotaExhaustedToday();
    setCloudQuotaReached(false);
    setSaveStatus('saving');
    try {
      await resumeFirestoreNetwork();
      const existingIds = new Set(cloudCardIdsRef.current);
      await uploadLocalStateToClub(
        activeClubId,
        user.uid,
        { cards: targets, squads: [], matches: [] },
        existingIds
      );
      const normalizedIds = targets.map((c) => normalizeClubId(c.id));
      targets.forEach((c, idx) => {
        const normId = normalizedIds[idx];
        cloudCardIdsRef.current.add(c.id);
        cloudCardIdsRef.current.add(normId);
        syncedCloudIdsRef.current.add(c.id);
        syncedCloudIdsRef.current.add(normId);
      });
      markCardsSyncedToCloud(normalizedIds);
      setCloudCardIdSet(new Set(cloudCardIdsRef.current));
      setSaveStatus('saved');
      window.setTimeout(() => {
        setSaveStatus((curr) => (curr === 'saved' ? 'idle' : curr));
      }, 2500);
    } catch (err) {
      setSaveStatus('idle');
      handleCloudError(err);
    }
  };

  const handlePushLocalCards = () => {
    void handlePushSpecificLocalCards();
  };

  const handleSaveChanges = async () => {
    setSaveStatus('saving');
    try {
      const currentCards = cardsRef.current;
      const validCardIds = new Set(currentCards.map((c) => c.id));

      // Keep only cards currently inside the library in local backup & favorites
      const cleanedBackup = await replaceCustomCardsBackup(currentCards);
      localSavedCardsRef.current = cleanedBackup;
      setLocalSavedCards(cleanedBackup);

      setFavoriteIds((prev) => {
        const next = prev.filter((id) => validCardIds.has(id));
        if (next.length !== prev.length) {
          saveFavoriteCardIds(next);
          return next;
        }
        return prev;
      });

      // Remove stale card references from squads if those cards are no longer in the library
      const affectedSquads: Squad[] = [];
      const cleanedSquads = squadsRef.current.map((sq) => {
        const hasOrphan =
          sq.starters.some((id) => Boolean(id && !validCardIds.has(id))) ||
          sq.bench.some((id) => Boolean(id && !validCardIds.has(id)));
        if (!hasOrphan) return sq;
        const updated: Squad = {
          ...sq,
          starters: sq.starters.map((id) => (id && validCardIds.has(id) ? id : null)),
          bench: sq.bench.map((id) => (id && validCardIds.has(id) ? id : null)),
          updatedAt: Date.now(),
        };
        affectedSquads.push(updated);
        return updated;
      });
      if (affectedSquads.length > 0) {
        setSquads(cleanedSquads);
        affectedSquads.forEach((sq) => pendingSquadsRef.current.set(sq.id, sq));
      }

      if (
        user &&
        canManageCards &&
        !cloudQuotaReached &&
        cloudClub &&
        cloudCardsLoadedRef.current
      ) {
        await resumeFirestoreNetwork();
        const result = await reconcileCardsInCloud(
          activeClubId,
          user.uid,
          currentCards,
          cloudCardIdsRef.current
        );
        const synced = replaceSyncedCloudCardIds(result.activeIds);
        syncedCloudIdsRef.current = new Set(synced);
        setCloudCardIdSet(new Set(cloudCardIdsRef.current));
        unmarkCardsDeleted(result.activeIds);
        result.activeIds.forEach((id) => deletedCardIdsRef.current.delete(id));
      }

      await flushPendingSquads();
      await saveAppState({
        cards: currentCards,
        squads: cleanedSquads,
        matches: matchesRef.current,
      });
      setSaveStatus('saved');
      window.setTimeout(() => {
        setSaveStatus((curr) => (curr === 'saved' ? 'idle' : curr));
      }, 2500);
    } catch (err) {
      setSaveStatus('idle');
      handleCloudError(err);
    }
  };

  const guardCardManage = (): boolean => {
    if (canManageCards) {
      setAuthError(null);
      return true;
    }
    setAuthError(
      t(
        'إضافة وتعديل وحذف الكروت متاح لمالك النادي فقط.',
        'Adding, editing, and deleting cards is restricted to the club owner.'
      )
    );
    return false;
  };

  const handleOpenNewCard = () => {
    if (!guardCardManage()) return;
    if (cardsRef.current.length >= MAX_CARD_LIBRARY_CAPACITY) {
      setAuthError(
        t(
          `وصلت المكتبة إلى الحد الأقصى (${MAX_CARD_LIBRARY_CAPACITY} كارت). احذف بعض الكروت قبل إضافة كارت جديد.`,
          `Library capacity reached (${MAX_CARD_LIBRARY_CAPACITY} cards). Delete some cards before adding more.`
        )
      );
      return;
    }
    setEditingCard(null);
    setCardModalOpen(true);
  };

  const handleEditCard = (card: PlayerCard) => {
    if (!guardCardManage()) return;
    setEditingCard(card);
    setCardModalOpen(true);
  };

  const guardCloudWrite = (): boolean => {
    if (!user || cloudQuotaReached || !cloudClub) return true;
    if (
      cloudClub.ownerId !== user.uid &&
      !isPrimaryAdminUser(user) &&
      !cloudClub.allowMemberWrites
    ) {
      setAuthError(
        t(
          'النادي في وضع المشاهدة فقط حالياً؛ اطلب من مالك النادي السماح بالتعديل.',
          'The club is currently in view-only mode; ask the club owner to enable edits.'
        )
      );
      return false;
    }
    setAuthError(null);
    return true;
  };

  const handleSaveCards = async (savedList: PlayerCard[]) => {
    if (!guardCardManage()) return;
    let remainingSlots = Math.max(
      0,
      MAX_CARD_LIBRARY_CAPACITY - cardsRef.current.length
    );
    const acceptedForState: PlayerCard[] = [];
    const existingIds = new Set(cardsRef.current.map((c) => c.id));

    for (const item of savedList) {
      if (existingIds.has(item.id)) {
        acceptedForState.push(item);
      } else if (remainingSlots > 0) {
        acceptedForState.push(item);
        existingIds.add(item.id);
        remainingSlots -= 1;
      }
    }

    if (acceptedForState.length < savedList.length) {
      setAuthError(
        t(
          `تم بلوغ سعة المكتبة القصوى (${MAX_CARD_LIBRARY_CAPACITY} كارت)، فتم حفظ الكروت ضمن السعة المتاحة فقط.`,
          `Library capacity (${MAX_CARD_LIBRARY_CAPACITY} cards) reached; only cards within remaining capacity were saved.`
        )
      );
    }

    const savedIds = acceptedForState.map((c) => c.id);
    const normalizedSavedIds = savedIds.map((id) => normalizeClubId(id));
    unmarkCardsDeleted([...savedIds, ...normalizedSavedIds]);
    savedIds.forEach((id) => deletedCardIdsRef.current.delete(id));
    normalizedSavedIds.forEach((id) => deletedCardIdsRef.current.delete(id));

    const nextLibraryCards = [...cardsRef.current];
    acceptedForState.forEach((item) => {
      const idx = nextLibraryCards.findIndex((c) => c.id === item.id);
      if (idx !== -1) nextLibraryCards[idx] = item;
      else nextLibraryCards.unshift(item);
    });
    localSavedCardsRef.current = nextLibraryCards;
    void saveCustomCardsBackup(acceptedForState).then((backedUp) => {
      setLocalSavedCards(backedUp);
    });

    setCards(nextLibraryCards);
    setCardModalOpen(false);
    setEditingCard(null);

    if (user && canManageCards && !cloudQuotaReached && cloudClub && acceptedForState.length > 0) {
      setSaveStatus('saving');
      try {
        await saveCardsBatchToCloud(
          activeClubId,
          user.uid,
          acceptedForState,
          cloudCardIdsRef.current
        );
        const synced = markCardsSyncedToCloud(normalizedSavedIds);
        syncedCloudIdsRef.current = new Set(synced);
        setCloudCardIdSet(new Set(cloudCardIdsRef.current));
        setSaveStatus('saved');
        window.setTimeout(() => {
          setSaveStatus((curr) => (curr === 'saved' ? 'idle' : curr));
        }, 2500);
      } catch (err) {
        setSaveStatus('idle');
        handleCloudError(err);
      }
    }
  };

  const handleBatchAddCards = async (added: PlayerCard[]) => {
    if (!guardCardManage()) return;
    const existingIds = new Set(cardsRef.current.map((c) => c.id));
    const uniqueAdded = added.filter((c) => c && c.id && !existingIds.has(c.id));
    const remainingSlots = Math.max(
      0,
      MAX_CARD_LIBRARY_CAPACITY - cardsRef.current.length
    );
    const accepted = uniqueAdded.slice(0, remainingSlots);
    if (accepted.length === 0) {
      if (uniqueAdded.length > 0) {
        setAuthError(
          t(
            `وصلت المكتبة إلى الحد الأقصى (${MAX_CARD_LIBRARY_CAPACITY} كارت).`,
            `Library capacity (${MAX_CARD_LIBRARY_CAPACITY} cards) reached.`
          )
        );
      }
      return;
    }

    const acceptedIds = accepted.map((c) => c.id);
    const normalizedAcceptedIds = acceptedIds.map((id) => normalizeClubId(id));
    unmarkCardsDeleted([...acceptedIds, ...normalizedAcceptedIds]);
    acceptedIds.forEach((id) => deletedCardIdsRef.current.delete(id));
    normalizedAcceptedIds.forEach((id) => deletedCardIdsRef.current.delete(id));
    const nextCards = [...accepted, ...cardsRef.current];
    localSavedCardsRef.current = nextCards;
    void saveCustomCardsBackup(accepted).then((backedUp) => {
      setLocalSavedCards(backedUp);
    });

    setCards(nextCards);

    if (user && canManageCards && !cloudQuotaReached && cloudClub) {
      setSaveStatus('saving');
      try {
        await saveCardsBatchToCloud(
          activeClubId,
          user.uid,
          accepted,
          cloudCardIdsRef.current
        );
        const synced = markCardsSyncedToCloud(normalizedAcceptedIds);
        syncedCloudIdsRef.current = new Set(synced);
        setCloudCardIdSet(new Set(cloudCardIdsRef.current));
        setSaveStatus('saved');
        window.setTimeout(() => {
          setSaveStatus((curr) => (curr === 'saved' ? 'idle' : curr));
        }, 2500);
      } catch (err) {
        setSaveStatus('idle');
        handleCloudError(err);
      }
    }
  };

  const handleBulkUpdateCards = async (updatedList: PlayerCard[]) => {
    if (!guardCardManage() || updatedList.length === 0) return;
    const byId = new Map(updatedList.map((c) => [c.id, c]));
    const nextCards = cardsRef.current.map((c) => byId.get(c.id) ?? c);
    localSavedCardsRef.current = nextCards;
    void saveCustomCardsBackup(updatedList).then((backedUp) => {
      setLocalSavedCards(backedUp);
    });
    setCards(nextCards);

    if (user && canManageCards && !cloudQuotaReached && cloudClub) {
      setSaveStatus('saving');
      try {
        await saveCardsBatchToCloud(
          activeClubId,
          user.uid,
          updatedList,
          cloudCardIdsRef.current
        );
        const synced = markCardsSyncedToCloud(updatedList.map((c) => normalizeClubId(c.id)));
        syncedCloudIdsRef.current = new Set(synced);
        setCloudCardIdSet(new Set(cloudCardIdsRef.current));
        setSaveStatus('saved');
        window.setTimeout(() => {
          setSaveStatus((curr) => (curr === 'saved' ? 'idle' : curr));
        }, 2500);
      } catch (err) {
        setSaveStatus('idle');
        handleCloudError(err);
      }
    }
  };

  const handleDeleteCard = async (cardId: string) => {
    if (!guardCardManage()) return;
    const normalizedId = normalizeClubId(cardId);
    const idsToMark = Array.from(new Set([cardId, normalizedId]));
    markCardsDeleted(idsToMark);
    unmarkCardsSyncedToCloud(idsToMark);
    idsToMark.forEach((id) => {
      deletedCardIdsRef.current.add(id);
      syncedCloudIdsRef.current.delete(id);
    });
    const nextCards = cardsRef.current.filter((c) => c.id !== cardId);
    localSavedCardsRef.current = localSavedCardsRef.current.filter((c) => c.id !== cardId);
    void removeCardsFromBackup(idsToMark).then((backedUp) => {
      setLocalSavedCards(backedUp);
    });
    setCards(nextCards);
    setFavoriteIds((prev) => {
      if (!prev.includes(cardId)) return prev;
      const next = prev.filter((id) => id !== cardId);
      saveFavoriteCardIds(next);
      return next;
    });

    const affectedSquads: Squad[] = [];
    const nextSquads = squadsRef.current.map((sq) => {
      const hadCard = sq.starters.includes(cardId) || sq.bench.includes(cardId);
      if (!hadCard) return sq;
      const updated: Squad = {
        ...sq,
        starters: sq.starters.map((id) => (id === cardId ? null : id)),
        bench: sq.bench.map((id) => (id === cardId ? null : id)),
        updatedAt: Date.now(),
      };
      affectedSquads.push(updated);
      return updated;
    });
    if (affectedSquads.length > 0) {
      setSquads(nextSquads);
    }

    if (user && canManageCards && !cloudQuotaReached && cloudClub) {
      setSaveStatus('saving');
      try {
        await deleteCardFromCloud(activeClubId, cardId);
        cloudCardIdsRef.current.delete(normalizedId);
        cloudCardIdsRef.current.delete(cardId);
        setCloudCardIdSet(new Set(cloudCardIdsRef.current));
        if (affectedSquads.length > 0) {
          await saveSquadsBatchToCloud(
            activeClubId,
            user.uid,
            affectedSquads,
            cloudSquadIdsRef.current
          );
        }
        setSaveStatus('saved');
        window.setTimeout(() => {
          setSaveStatus((curr) => (curr === 'saved' ? 'idle' : curr));
        }, 2500);
      } catch (err) {
        setSaveStatus('idle');
        handleCloudError(err);
      }
    }
  };

  const handleBulkDeleteCards = async (cardIds: string[]) => {
    if (!guardCardManage() || cardIds.length === 0) return;
    const deleteSet = new Set(cardIds);
    const expandedIds = Array.from(
      new Set(cardIds.flatMap((id) => [id, normalizeClubId(id)]))
    );
    markCardsDeleted(expandedIds);
    unmarkCardsSyncedToCloud(expandedIds);
    expandedIds.forEach((id) => {
      deletedCardIdsRef.current.add(id);
      syncedCloudIdsRef.current.delete(id);
    });
    const nextCards = cardsRef.current.filter((c) => !deleteSet.has(c.id));
    localSavedCardsRef.current = localSavedCardsRef.current.filter((c) => !deleteSet.has(c.id));
    void removeCardsFromBackup(expandedIds).then((backedUp) => {
      setLocalSavedCards(backedUp);
    });
    setCards(nextCards);
    setFavoriteIds((prev) => {
      if (!prev.some((id) => deleteSet.has(id))) return prev;
      const next = prev.filter((id) => !deleteSet.has(id));
      saveFavoriteCardIds(next);
      return next;
    });

    const affectedSquads: Squad[] = [];
    const nextSquads = squadsRef.current.map((sq) => {
      const hadCard =
        sq.starters.some((id) => Boolean(id && deleteSet.has(id))) ||
        sq.bench.some((id) => Boolean(id && deleteSet.has(id)));
      if (!hadCard) return sq;
      const updated: Squad = {
        ...sq,
        starters: sq.starters.map((id) => (id && deleteSet.has(id) ? null : id)),
        bench: sq.bench.map((id) => (id && deleteSet.has(id) ? null : id)),
        updatedAt: Date.now(),
      };
      affectedSquads.push(updated);
      return updated;
    });
    if (affectedSquads.length > 0) {
      setSquads(nextSquads);
    }

    if (user && canManageCards && !cloudQuotaReached && cloudClub) {
      setSaveStatus('saving');
      try {
        await deleteCardsBatchFromCloud(
          activeClubId,
          cardIds,
          cloudCardIdsRef.current
        );
        setCloudCardIdSet(new Set(cloudCardIdsRef.current));
        if (affectedSquads.length > 0) {
          await saveSquadsBatchToCloud(
            activeClubId,
            user.uid,
            affectedSquads,
            cloudSquadIdsRef.current
          );
        }
        setSaveStatus('saved');
        window.setTimeout(() => {
          setSaveStatus((curr) => (curr === 'saved' ? 'idle' : curr));
        }, 2500);
      } catch (err) {
        setSaveStatus('idle');
        handleCloudError(err);
      }
    }
  };

  const handleToggleFavorite = (cardId: string) => {
    setFavoriteIds((prev) => {
      const next = prev.includes(cardId)
        ? prev.filter((id) => id !== cardId)
        : [...prev, cardId];
      saveFavoriteCardIds(next);
      return next;
    });
  };

  const scheduleCloudSquadSave = (squad: Squad) => {
    if (!user || !canWriteCloud) return;
    const snapshotJson = JSON.stringify({
      name: squad.name,
      accentColor: squad.accentColor,
      formation: squad.formation,
      tacticalStyle: squad.tacticalStyle,
      starters: squad.starters,
      bench: squad.bench,
    });
    if (lastSyncedSquadJsonRef.current.get(squad.id) === snapshotJson) {
      return;
    }

    pendingSquadsRef.current.set(squad.id, squad);
    const existingTimer = pendingSquadTimersRef.current[squad.id];
    if (existingTimer) window.clearTimeout(existingTimer);

    pendingSquadTimersRef.current[squad.id] = window.setTimeout(() => {
      const target = pendingSquadsRef.current.get(squad.id);
      pendingSquadsRef.current.delete(squad.id);
      delete pendingSquadTimersRef.current[squad.id];
      if (!target || !user || cloudQuotaReached) return;
      const exists = cloudSquadIdsRef.current.has(target.id);
      saveSquadToCloud(activeClubId, user.uid, target, exists)
        .then(() => {
          cloudSquadIdsRef.current.add(target.id);
          lastSyncedSquadJsonRef.current.set(target.id, snapshotJson);
        })
        .catch((err) => {
          handleCloudError(err);
        });
    }, 1500);
  };

  const handleUpdateSquad = (updated: Squad) => {
    if (!guardCloudWrite()) return;
    const usedElsewhere = new Set<string>();
    squadsRef.current.forEach((s) => {
      if (s.id === updated.id) return;
      s.starters.forEach((id) => id && usedElsewhere.add(id));
      s.bench.forEach((id) => id && usedElsewhere.add(id));
    });
    const seenHere = new Set<string>();
    const cleanSlot = (id: string | null): string | null => {
      if (!id || usedElsewhere.has(id) || seenHere.has(id)) return null;
      seenHere.add(id);
      return id;
    };
    const sanitized: Squad = {
      ...updated,
      starters: Array.from({ length: 11 }, (_, idx) =>
        cleanSlot(updated.starters?.[idx] ?? null)
      ),
      bench: Array.from({ length: 7 }, (_, idx) =>
        cleanSlot(updated.bench?.[idx] ?? null)
      ),
    };
    setSquads((prev) => prev.map((s) => (s.id === sanitized.id ? sanitized : s)));
    scheduleCloudSquadSave(sanitized);
  };

  const handleCreateSquad = async (customName?: string) => {
    if (!guardCloudWrite()) return;
    const num = squads.length + 1;
    const trimmed = customName?.trim();
    const newSquad: Squad = {
      id: `squad-${Date.now()}`,
      name: trimmed || t(`فريق ${num}`, `Team ${num}`),
      accentColor: '#10B981',
      formation: '4-3-3',
      tacticalStyle: 'balanced',
      starters: Array(11).fill(null),
      bench: Array(7).fill(null),
      updatedAt: Date.now(),
    };
    setSquads((prev) => [...prev, newSquad]);
    setActiveSquadId(newSquad.id);

    if (user && canWriteCloud) {
      try {
        await saveSquadToCloud(activeClubId, user.uid, newSquad, false);
        cloudSquadIdsRef.current.add(newSquad.id);
      } catch (err) {
        handleCloudError(err);
      }
    }
  };

  const handleDuplicateSquad = async (sq: Squad) => {
    if (!guardCloudWrite()) return;
    const copy: Squad = {
      ...sq,
      id: `squad-${Date.now()}`,
      name: `${sq.name} ${t('(نسخة)', '(Copy)')}`,
      starters: Array(11).fill(null),
      bench: Array(7).fill(null),
      updatedAt: Date.now(),
    };
    setSquads((prev) => [...prev, copy]);
    setActiveSquadId(copy.id);

    if (user && canWriteCloud) {
      try {
        await saveSquadToCloud(activeClubId, user.uid, copy, false);
        cloudSquadIdsRef.current.add(copy.id);
      } catch (err) {
        handleCloudError(err);
      }
    }
  };

  const handleDeleteSquad = async (squadId: string) => {
    if (!guardCloudWrite()) return;
    if (squads.length <= 2) return;
    const remaining = squads.filter((s) => s.id !== squadId);
    setSquads(remaining);
    if (activeSquadId === squadId && remaining[0]) {
      setActiveSquadId(remaining[0].id);
    }

    if (user && canWriteCloud) {
      try {
        await deleteSquadFromCloud(activeClubId, squadId);
        cloudSquadIdsRef.current.delete(squadId);
      } catch (err) {
        handleCloudError(err);
      }
    }
  };

  const handleMatchFinished = async (record: MatchRecord) => {
    setMatches((prev) => [record, ...prev]);
    if (user && canWriteCloud) {
      try {
        await saveMatchToCloud(activeClubId, user.uid, record);
      } catch (err) {
        handleCloudError(err);
      }
    }
  };

  const handleClearMatches = async () => {
    if (!guardCloudWrite()) return;
    setMatches([]);
    if (user && canWriteCloud) {
      try {
        await clearMatchesInCloud(activeClubId);
      } catch (err) {
        handleCloudError(err);
      }
    }
  };

  const handleRematch = (homeId: string, awayId: string) => {
    const isHiddenDraftMatch =
      homeId.startsWith('hidden-draft-') || awayId.startsWith('hidden-draft-');
    const isSecretBoxMatch =
      homeId.startsWith('secret-box-') || awayId.startsWith('secret-box-');
    const overrideSnapshot = isSecretBoxMatch
      ? loadSecretBoxState()?.squadsSnapshot
      : isHiddenDraftMatch
      ? loadHiddenDraftState()?.squadsSnapshot
      : undefined;
    setMatchSelection({
      homeId,
      awayId,
      overrideSquads: overrideSnapshot,
      simAction: 'setup',
      actionKey: Date.now(),
    });
    setActiveTab('match');
  };

  const navItems: { id: ActiveTab; label: string }[] = [
    { id: 'squads', label: t('صانع التشكيلات', 'Squad Builder') },
    { id: 'cards', label: t('مكتبة الكروت', 'Card Library') },
    { id: 'hidden-draft', label: t('اللاعب الخفي', 'Hidden Player') },
    { id: 'secret-box', label: t('الصندوق السري', 'Secret Box') },
    { id: 'match', label: t('محاكاة المباراة', 'Match Simulator') },
    { id: 'history', label: t('سجل المباريات', 'Match History') },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#0B1117] text-slate-100">
      {/* Top Navigation Bar — Strict 3-Zone Contract */}
      <header className="sticky top-0 z-40 bg-[#0B1117]/95 backdrop-blur-md border-b border-white/10">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-8">
          {/* Zone 1: Brand mark & wordmark */}
          <button
            type="button"
            dir="ltr"
            onClick={() => setActiveTab('squads')}
            className="flex items-center gap-2 sm:gap-2.5 text-base sm:text-xl font-display font-extrabold tracking-tight text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 rounded-lg py-1"
          >
            <svg
              viewBox="0 0 36 36"
              fill="none"
              aria-hidden="true"
              className="w-7 h-7 sm:w-8 sm:h-8 shrink-0 drop-shadow-sm"
            >
              <defs>
                <linearGradient id="amrStadiumCrest" x1="6" y1="3" x2="30" y2="33" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#10B981" />
                  <stop offset="55%" stopColor="#059669" />
                  <stop offset="100%" stopColor="#064E3B" />
                </linearGradient>
                <linearGradient id="amrStadiumGold" x1="5" y1="3" x2="31" y2="32" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#FDE68A" />
                  <stop offset="50%" stopColor="#F59E0B" />
                  <stop offset="100%" stopColor="#D97706" />
                </linearGradient>
              </defs>
              <path
                d="M18 2.5L31 7.2V16.8C31 24.8 25.4 30.8 18 33.5C10.6 30.8 5 24.8 5 16.8V7.2L18 2.5Z"
                fill="url(#amrStadiumCrest)"
                stroke="url(#amrStadiumGold)"
                strokeWidth="1.75"
              />
              {/* Stadium stand roof arc */}
              <path
                d="M9.5 11.5C12 9.4 14.9 8.5 18 8.5C21.1 8.5 24 9.4 26.5 11.5"
                stroke="#FDE68A"
                strokeWidth="1.4"
                strokeLinecap="round"
              />
              {/* Pitch frame */}
              <rect
                x="10.2"
                y="14"
                width="15.6"
                height="11.2"
                rx="1.5"
                stroke="#F8FAFC"
                strokeOpacity="0.9"
                strokeWidth="1.2"
              />
              {/* Halfway line & center circle */}
              <line
                x1="18"
                y1="14"
                x2="18"
                y2="25.2"
                stroke="#F8FAFC"
                strokeOpacity="0.85"
                strokeWidth="1.1"
              />
              <circle
                cx="18"
                cy="19.6"
                r="2.6"
                stroke="#F8FAFC"
                strokeOpacity="0.9"
                strokeWidth="1.1"
              />
              <circle cx="18" cy="19.6" r="1" fill="#FDE68A" />
            </svg>
            <span>
              Amr <span className="text-emerald-400">Stadium</span>
            </span>
          </button>

          {/* Zone 2: Concise single-line nav links */}
          <nav
            aria-label={t('التنقل الرئيسي', 'Main Navigation')}
            className="hidden lg:flex items-center gap-3.5 xl:gap-5 text-sm font-medium"
          >
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-2 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-emerald-500 text-white font-semibold'
                      : 'border-transparent text-slate-400 hover:text-white hover:border-white/25'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Language Switcher, Theme Toggle & Primary Action */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <div
              role="group"
              aria-label={t('تبديل اللغة', 'Language')}
              className="flex items-center gap-0.5 p-1 bg-white/5 border border-white/10 rounded-xl shrink-0"
            >
              <button
                type="button"
                onClick={() => setLang('ar')}
                aria-pressed={lang === 'ar'}
                title="العربية"
                className={`px-2 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  lang === 'ar'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                عربي
              </button>
              <button
                type="button"
                onClick={() => setLang('en')}
                aria-pressed={lang === 'en'}
                title="English"
                className={`px-2 py-1 text-xs font-mono font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  lang === 'en'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                EN
              </button>
            </div>

            <div
              role="group"
              aria-label={t('وضع المظهر', 'Theme')}
              className="flex items-center gap-0.5 p-1 bg-white/5 border border-white/10 rounded-xl shrink-0"
            >
              <button
                type="button"
                onClick={() => setTheme('dark')}
                aria-pressed={theme === 'dark'}
                title={t('الوضع الليلي', 'Dark Mode')}
                className={`flex items-center gap-1 px-2 sm:px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  theme === 'dark'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t('ليلي', 'Dark')}</span>
              </button>
              <button
                type="button"
                onClick={() => setTheme('light')}
                aria-pressed={theme === 'light'}
                title={t('الوضع النهاري', 'Light Mode')}
                className={`flex items-center gap-1 px-2 sm:px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  theme === 'light'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t('نهاري', 'Light')}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Mobile / Tablet Nav Strip */}
        <div className="lg:hidden border-t border-white/10 px-3 py-1.5 flex items-center gap-1 overflow-x-auto">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6">
        <CloudSyncBar
          user={user}
          authReady={authReady}
          cloudClub={cloudClub}
          ownedClubs={ownedClubs}
          activeClubId={activeClubId}
          members={members}
          isSyncing={isSyncing}
          cloudQuotaReached={cloudQuotaReached}
          localOnlyCardCount={localOnlyCards.length}
          authError={authError}
          saveStatus={saveStatus}
          isInstalled={isInstalled}
          onSignIn={handleSignIn}
          onSignOut={handleSignOut}
          onSwitchClub={handleSwitchClub}
          onToggleMemberWrites={handleToggleMemberWrites}
          onPushLocalCards={handlePushLocalCards}
          onSaveChanges={handleSaveChanges}
          onRetryCloudSync={handleRetryCloudSync}
        />

        {!hydrated ? (
          <div className="py-24 text-center text-sm text-slate-400">
            {t('جارٍ تحميل الكروت والتشكيلات...', 'Loading cards and squads...')}
          </div>
        ) : (
          <>
            {activeTab === 'cards' && (
              <CardLibrary
                cards={cards}
                favoriteIds={favoriteIds}
                onToggleFavorite={handleToggleFavorite}
                canManageCards={canManageCards}
                onOpenNewCard={handleOpenNewCard}
                onEditCard={handleEditCard}
                onDeleteCard={handleDeleteCard}
                onBulkDeleteCards={handleBulkDeleteCards}
                onBatchAddCards={handleBatchAddCards}
                onBulkUpdateCards={handleBulkUpdateCards}
                isSignedIn={Boolean(user)}
                isSyncingCloud={isSyncing}
                activeClubId={activeClubId}
                ownedClubs={ownedClubs}
                localOnlyCardCount={localOnlyCards.length}
                localOnlyCards={localOnlyCards}
                onSignIn={handleSignIn}
                onSwitchClub={handleSwitchClub}
                onRetryCloudSync={handleRetryCloudSync}
                onPushLocalCards={handlePushLocalCards}
                onPushSelectedLocalCards={handlePushSpecificLocalCards}
              />
            )}

            {activeTab === 'squads' && (
              <SquadBuilder
                cards={cards}
                squads={squads}
                activeSquadId={activeSquadId}
                clubBrandName={cloudClub?.name}
                onSelectSquad={setActiveSquadId}
                onUpdateSquad={handleUpdateSquad}
                onCreateSquad={handleCreateSquad}
                onDuplicateSquad={handleDuplicateSquad}
                onDeleteSquad={handleDeleteSquad}
                onOpenNewCard={handleOpenNewCard}
                canManageCards={canManageCards}
                onSaveChanges={handleSaveChanges}
                saveStatus={saveStatus}
                onSimulateSquadMatch={(squadId) => {
                  const away = squads.find((s) => s.id !== squadId) ?? squads[0];
                  setMatchSelection({
                    homeId: squadId,
                    awayId: away?.id,
                    simAction: 'setup',
                    actionKey: Date.now(),
                  });
                  setActiveTab('match');
                }}
              />
            )}

            {activeTab === 'hidden-draft' && (
              <HiddenPlayerDraft
                cards={cards}
                onStartMatch={({ squadA, squadB, mode }) => {
                  setMatchSelection({
                    homeId: squadA.id,
                    awayId: squadB.id,
                    overrideSquads: [squadA, squadB],
                    simAction: mode,
                    actionKey: Date.now(),
                  });
                  setActiveTab('match');
                }}
              />
            )}

            {activeTab === 'secret-box' && (
              <SecretBoxDraft
                cards={cards}
                onStartMatch={({ squadA, squadB, mode }) => {
                  setMatchSelection({
                    homeId: squadA.id,
                    awayId: squadB.id,
                    overrideSquads: [squadA, squadB],
                    simAction: mode,
                    actionKey: Date.now(),
                  });
                  setActiveTab('match');
                }}
              />
            )}

            {activeTab === 'match' && (
              <MatchSimulator
                cards={cards}
                squads={squads}
                overrideSquads={matchSelection.overrideSquads}
                initialHomeSquadId={matchSelection.homeId}
                initialAwaySquadId={matchSelection.awayId}
                initialSimAction={matchSelection.simAction}
                initialSimActionKey={matchSelection.actionKey}
                onUpdateSquad={handleUpdateSquad}
                onMatchFinished={handleMatchFinished}
                onGoToSquads={() => setActiveTab('squads')}
              />
            )}

            {activeTab === 'history' && (
              <MatchHistory
                matches={matches}
                onRematch={handleRematch}
                onClearHistory={handleClearMatches}
                onStartNewMatch={() => setActiveTab('match')}
              />
            )}
          </>
        )}
      </main>

      {/* Card Create / Edit / Batch Upload Modal */}
      {cardModalOpen && (
        <CardModal
          initialCard={editingCard}
          onClose={() => {
            setCardModalOpen(false);
            setEditingCard(null);
          }}
          onSaveCards={handleSaveCards}
        />
      )}

      <OfflineIndicator />
    </div>
  );
}
