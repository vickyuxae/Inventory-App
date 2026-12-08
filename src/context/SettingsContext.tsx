import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { formatFirestoreErrorForUser } from '../lib/firebase';
import {
  DEFAULT_DOC_COUNTERS,
  DEFAULT_TEAM_MEMBERS,
  DEFAULT_WORKSHOP_BRANDING,
  DEFAULT_WORKSHOP_SETTINGS,
} from '../data/defaultSettings';
import {
  allocateAtomicDocumentNumberCloud,
  deleteTeamMemberCloud,
  fetchWorkshopConfigSnapshot,
  removeWorkshopBrandingCloud,
  saveWorkshopBrandingCloud,
  saveWorkshopSettingsCloud,
  subscribeCloudWorkshopConfig,
  upsertTeamMemberCloud,
} from '../services/cloudSync';
import { formatDocumentSequence, getSeriesConfig, mergeWorkshopSettingsWithDefaults } from '../services/formatting';
import { processLogoImageFile } from '../services/logoProcessor';
import { inventoryStorage } from '../services/storage';
import {
  DocumentCounterState,
  DocumentSeriesKey,
  TeamMember,
  TransactionType,
  WorkshopBrandingAsset,
  WorkshopSettings,
} from '../types/inventory';
import { useAuth } from './AuthContext';

export function mapTransactionTypeToSeries(type: TransactionType): DocumentSeriesKey {
  switch (type) {
    case 'incoming':
      return 'grn';
    case 'usage':
      return 'usage';
    case 'return_to_stock':
    case 'return_to_supplier':
      return 'return';
    case 'wastage':
      return 'wastage';
    case 'adjustment':
      return 'adjustment';
  }
}

interface SettingsContextValue {
  workshopSettings: WorkshopSettings;
  workshopBranding: WorkshopBrandingAsset;
  teamMembers: TeamMember[];
  docCounters: Record<DocumentSeriesKey, DocumentCounterState>;
  lastBackupAt: string | null;
  canEditWorkshopSettings: boolean;
  settingsBusy: boolean;
  settingsError: string | null;
  settingsNotice: string | null;
  clearSettingsMessages: () => void;
  saveWorkshopSettings: (
    nextSettings: WorkshopSettings
  ) => Promise<{ ok: boolean; error?: string }>;
  applyImportedSettings: (
    settings?: WorkshopSettings,
    branding?: WorkshopBrandingAsset,
    members?: TeamMember[]
  ) => Promise<void>;
  uploadWorkshopLogo: (file: File) => Promise<{ ok: boolean; error?: string }>;
  removeWorkshopLogo: () => Promise<{ ok: boolean; error?: string }>;
  upsertTeamMember: (
    member: Omit<TeamMember, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => Promise<{ ok: boolean; member?: TeamMember; error?: string }>;
  deleteTeamMember: (memberId: string) => Promise<{ ok: boolean; error?: string }>;
  previewNextDocumentNumber: (series: DocumentSeriesKey) => string;
  allocateLocalDocumentNumber: (series: DocumentSeriesKey) => string;
  allocateDocumentNumber: (series: DocumentSeriesKey) => Promise<string>;
  recordBackupTimestamp: (iso?: string) => void;
  resetCountersAfterClear: () => void;
  restoreDefaultSettingsAndCounters: () => Promise<void>;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export const SettingsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { authReady, user, profile, isVerified, isConfigured } = useAuth();

  const [workshopSettings, setWorkshopSettings] = useState<WorkshopSettings>(() =>
    inventoryStorage.getWorkshopSettings()
  );
  const [workshopBranding, setWorkshopBranding] = useState<WorkshopBrandingAsset>(() =>
    inventoryStorage.getWorkshopBranding()
  );
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>(() =>
    inventoryStorage.getTeamMembers()
  );
  const [docCounters, setDocCounters] = useState<Record<DocumentSeriesKey, DocumentCounterState>>(
    () => inventoryStorage.getDocCounters()
  );
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(() =>
    inventoryStorage.getLastBackupAt()
  );
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [settingsNotice, setSettingsNotice] = useState<string | null>(null);

  const settingsRef = useRef(workshopSettings);
  settingsRef.current = workshopSettings;
  const countersRef = useRef(docCounters);
  countersRef.current = docCounters;
  const teamRef = useRef(teamMembers);
  teamRef.current = teamMembers;
  const prevUserUidRef = useRef<string | null>(null);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (!authReady) return;
    const prevUid = prevUserUidRef.current;
    const currentUid = user?.uid ?? null;
    if (prevUid && !currentUid) {
      inventoryStorage.clearWorkshopSessionCache();
      setWorkshopSettings(inventoryStorage.getWorkshopSettings());
      setWorkshopBranding(inventoryStorage.getWorkshopBranding());
      setTeamMembers(inventoryStorage.getTeamMembers());
      setDocCounters(inventoryStorage.getDocCounters());
      setLastBackupAt(null);
    }
    prevUserUidRef.current = currentUid;
  }, [authReady, user?.uid]);

  const canEditWorkshopSettings = useMemo(() => {
    if (!user) return true;
    const role = profile?.role ?? 'owner';
    return role === 'owner' || role === 'admin';
  }, [profile?.role, user]);

  // Sync workshop settings, logo asset, and team directory with Firestore in real time
  useEffect(() => {
    if (!authReady || !user || !isVerified || !isConfigured || !isOnline) {
      return;
    }

    const uid = user.uid;
    let cancelled = false;

    void (async () => {
      try {
        const snapshot = await fetchWorkshopConfigSnapshot(uid);
        if (cancelled) return;

        if (snapshot.workshopSettings) {
          setWorkshopSettings(snapshot.workshopSettings);
          inventoryStorage.saveWorkshopSettings(snapshot.workshopSettings);
        } else if (canEditWorkshopSettings) {
          // Seed initial cloud settings if none exist yet, honoring user's account workshopName if set
          const initial: WorkshopSettings = {
            ...settingsRef.current,
            profile: {
              ...settingsRef.current.profile,
              ...(profile?.workshopName ? { workshopName: profile.workshopName } : {}),
              ...(profile?.email ? { email: settingsRef.current.profile.email || profile.email } : {}),
              ...(profile?.displayName
                ? { contactPerson: settingsRef.current.profile.contactPerson || profile.displayName }
                : {}),
            },
            updatedAt: new Date().toISOString(),
          };
          setWorkshopSettings(initial);
          inventoryStorage.saveWorkshopSettings(initial);
          await saveWorkshopSettingsCloud(uid, initial);
        }

        if (snapshot.workshopBranding) {
          setWorkshopBranding(snapshot.workshopBranding);
          inventoryStorage.saveWorkshopBranding(snapshot.workshopBranding);
        }

        if (snapshot.teamMembers.length > 0) {
          setTeamMembers(snapshot.teamMembers);
          inventoryStorage.saveTeamMembers(snapshot.teamMembers);
        }
      } catch (err) {
        if (!cancelled) {
          console.error('Failed to initialize cloud workshop settings:', err);
          setSettingsError(formatFirestoreErrorForUser(err));
        }
      }
    })();

    const unsub = subscribeCloudWorkshopConfig(uid, {
      onWorkshopSettings: (remote) => {
        setWorkshopSettings(remote);
        inventoryStorage.saveWorkshopSettings(remote);
      },
      onWorkshopBranding: (remote) => {
        setWorkshopBranding(remote);
        inventoryStorage.saveWorkshopBranding(remote);
      },
      onTeamMembers: (remote) => {
        if (remote.length > 0 || teamRef.current.length === 0) {
          setTeamMembers(remote);
          inventoryStorage.saveTeamMembers(remote);
        }
      },
      onError: (err) => {
        setSettingsError(formatFirestoreErrorForUser(err));
      },
    });

    return () => {
      cancelled = true;
      unsub();
    };
  }, [
    authReady,
    canEditWorkshopSettings,
    isConfigured,
    isOnline,
    isVerified,
    profile?.displayName,
    profile?.email,
    profile?.workshopName,
    user,
  ]);

  const clearSettingsMessages = useCallback(() => {
    setSettingsError(null);
    setSettingsNotice(null);
  }, []);

  const saveWorkshopSettings = useCallback(
    async (nextSettings: WorkshopSettings): Promise<{ ok: boolean; error?: string }> => {
      if (!canEditWorkshopSettings) {
        const msg = 'Only authorized workshop administrators can modify workshop-wide settings.';
        setSettingsError(msg);
        return { ok: false, error: msg };
      }

      setSettingsBusy(true);
      setSettingsError(null);
      setSettingsNotice(null);

      const normalized = mergeWorkshopSettingsWithDefaults({
        ...nextSettings,
        id: 'default',
        updatedAt: new Date().toISOString(),
      });

      try {
        setWorkshopSettings(normalized);
        inventoryStorage.saveWorkshopSettings(normalized);

        if (user && isVerified && isOnline) {
          await saveWorkshopSettingsCloud(user.uid, normalized);
          setSettingsNotice('Workshop settings saved and synchronized across devices.');
        } else {
          setSettingsNotice('Workshop settings saved locally.');
        }
        return { ok: true };
      } catch (err) {
        const msg = formatFirestoreErrorForUser(err);
        setSettingsError(msg);
        return { ok: false, error: msg };
      } finally {
        setSettingsBusy(false);
      }
    },
    [canEditWorkshopSettings, isOnline, isVerified, user]
  );

  const uploadWorkshopLogo = useCallback(
    async (file: File): Promise<{ ok: boolean; error?: string }> => {
      if (!canEditWorkshopSettings) {
        const msg = 'Only authorized workshop administrators can manage the company logo.';
        setSettingsError(msg);
        return { ok: false, error: msg };
      }

      setSettingsBusy(true);
      setSettingsError(null);
      setSettingsNotice(null);

      try {
        const processed = await processLogoImageFile(file);
        if (!processed.ok) {
          setSettingsError(processed.error);
          return { ok: false, error: processed.error };
        }

        const asset: WorkshopBrandingAsset = {
          id: 'logo',
          logoDataUrl: processed.dataUrl,
          logoMimeType: processed.mimeType,
          logoWidth: processed.width,
          logoHeight: processed.height,
          updatedAt: new Date().toISOString(),
        };

        setWorkshopBranding(asset);
        inventoryStorage.saveWorkshopBranding(asset);

        if (user && isVerified && isOnline) {
          await saveWorkshopBrandingCloud(user.uid, asset);
          setSettingsNotice('Company logo uploaded and synchronized across devices.');
        } else {
          setSettingsNotice('Company logo updated locally.');
        }
        return { ok: true };
      } catch (err) {
        const msg = formatFirestoreErrorForUser(err);
        setSettingsError(msg);
        return { ok: false, error: msg };
      } finally {
        setSettingsBusy(false);
      }
    },
    [canEditWorkshopSettings, isOnline, isVerified, user]
  );

  const removeWorkshopLogo = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    if (!canEditWorkshopSettings) {
      const msg = 'Only authorized workshop administrators can remove the company logo.';
      setSettingsError(msg);
      return { ok: false, error: msg };
    }

    setSettingsBusy(true);
    setSettingsError(null);
    setSettingsNotice(null);

    try {
      const cleared: WorkshopBrandingAsset = {
        ...DEFAULT_WORKSHOP_BRANDING,
        updatedAt: new Date().toISOString(),
      };
      setWorkshopBranding(cleared);
      inventoryStorage.saveWorkshopBranding(cleared);

      if (user && isVerified && isOnline) {
        await removeWorkshopBrandingCloud(user.uid);
        setSettingsNotice('Company logo removed from workshop profile and cloud storage.');
      } else {
        setSettingsNotice('Company logo removed.');
      }
      return { ok: true };
    } catch (err) {
      const msg = formatFirestoreErrorForUser(err);
      setSettingsError(msg);
      return { ok: false, error: msg };
    } finally {
      setSettingsBusy(false);
    }
  }, [canEditWorkshopSettings, isOnline, isVerified, user]);

  const upsertTeamMember = useCallback(
    async (
      input: Omit<TeamMember, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
    ): Promise<{ ok: boolean; member?: TeamMember; error?: string }> => {
      if (!canEditWorkshopSettings) {
        const msg = 'Only authorized workshop administrators can manage team members.';
        setSettingsError(msg);
        return { ok: false, error: msg };
      }
      const cleanName = input.fullName.trim();
      if (!cleanName) {
        return { ok: false, error: 'Team member full name is required.' };
      }

      const nowIso = new Date().toISOString();
      const existing = input.id ? teamRef.current.find((m) => m.id === input.id) : null;
      const record: TeamMember = {
        id:
          existing?.id ??
          `tm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        fullName: cleanName,
        email: input.email.trim(),
        phoneNumber: input.phoneNumber.trim(),
        role: input.role,
        department: input.department.trim(),
        status: input.status,
        notes: input.notes.trim(),
        createdAt: existing?.createdAt ?? nowIso,
        updatedAt: nowIso,
      };

      const nextList = existing
        ? teamRef.current.map((m) => (m.id === existing.id ? record : m))
        : [...teamRef.current, record];

      setTeamMembers(nextList);
      inventoryStorage.saveTeamMembers(nextList);

      try {
        if (user && isVerified && isOnline) {
          await upsertTeamMemberCloud(user.uid, record);
        }
        setSettingsNotice(
          existing ? `Updated team member ${record.fullName}.` : `Added team member ${record.fullName}.`
        );
        return { ok: true, member: record };
      } catch (err) {
        const msg = formatFirestoreErrorForUser(err);
        setSettingsError(msg);
        return { ok: false, error: msg };
      }
    },
    [canEditWorkshopSettings, isOnline, isVerified, user]
  );

  const deleteTeamMember = useCallback(
    async (memberId: string): Promise<{ ok: boolean; error?: string }> => {
      if (!canEditWorkshopSettings) {
        const msg = 'Only authorized workshop administrators can remove team members.';
        setSettingsError(msg);
        return { ok: false, error: msg };
      }
      const nextList = teamRef.current.filter((m) => m.id !== memberId);
      setTeamMembers(nextList);
      inventoryStorage.saveTeamMembers(nextList);
      try {
        if (user && isVerified && isOnline) {
          await deleteTeamMemberCloud(user.uid, memberId);
        }
        setSettingsNotice('Team member removed.');
        return { ok: true };
      } catch (err) {
        const msg = formatFirestoreErrorForUser(err);
        setSettingsError(msg);
        return { ok: false, error: msg };
      }
    },
    [canEditWorkshopSettings, isOnline, isVerified, user]
  );

  const previewNextDocumentNumber = useCallback(
    (series: DocumentSeriesKey): string => {
      const currentYear = new Date().getFullYear();
      const counter = countersRef.current[series];
      const cfg = getSeriesConfig(workshopSettings.numbering, series);
      const nextSeq =
        !counter || (cfg.includeYear && counter.year !== currentYear)
          ? 1
          : counter.lastSequence + 1;
      return formatDocumentSequence(workshopSettings.numbering, series, nextSeq, currentYear);
    },
    [workshopSettings.numbering]
  );

  const allocateLocalDocumentNumber = useCallback((series: DocumentSeriesKey): string => {
    const currentYear = new Date().getFullYear();
    const prev = countersRef.current[series];
    const cfg = getSeriesConfig(settingsRef.current.numbering, series);
    const nextSeq =
      !prev || (cfg.includeYear && prev.year !== currentYear) ? 1 : prev.lastSequence + 1;
    const nowIso = new Date().toISOString();

    const updatedCounters: Record<DocumentSeriesKey, DocumentCounterState> = {
      ...countersRef.current,
      [series]: {
        id: series,
        prefix: cfg.prefix,
        lastSequence: nextSeq,
        year: currentYear,
        updatedAt: nowIso,
      },
    };
    countersRef.current = updatedCounters;
    setDocCounters(updatedCounters);
    inventoryStorage.saveDocCounters(updatedCounters);

    if (user && isVerified && isOnline) {
      void allocateAtomicDocumentNumberCloud(user.uid, series, settingsRef.current.numbering).catch(
        (err) => {
          console.error('Failed to sync document counter:', err);
          setSettingsError(formatFirestoreErrorForUser(err));
        }
      );
    }

    return formatDocumentSequence(settingsRef.current.numbering, series, nextSeq, currentYear);
  }, [isOnline, isVerified, user]);

  const allocateDocumentNumber = useCallback(
    async (series: DocumentSeriesKey): Promise<string> => {
      if (user && isVerified && isOnline) {
        try {
          const cloudRes = await allocateAtomicDocumentNumberCloud(
            user.uid,
            series,
            settingsRef.current.numbering
          );
          const cfg = getSeriesConfig(settingsRef.current.numbering, series);
          const updatedCounters: Record<DocumentSeriesKey, DocumentCounterState> = {
            ...countersRef.current,
            [series]: {
              id: series,
              prefix: cfg.prefix,
              lastSequence: cloudRes.sequenceNumber,
              year: cloudRes.year,
              updatedAt: new Date().toISOString(),
            },
          };
          countersRef.current = updatedCounters;
          setDocCounters(updatedCounters);
          inventoryStorage.saveDocCounters(updatedCounters);
          return cloudRes.documentNumber;
        } catch (err) {
          console.error('Atomic cloud document counter failed:', err);
          setSettingsError(formatFirestoreErrorForUser(err));
          return allocateLocalDocumentNumber(series);
        }
      }
      return allocateLocalDocumentNumber(series);
    },
    [allocateLocalDocumentNumber, isOnline, isVerified, user]
  );

  const applyImportedSettings = useCallback(
    async (
      importedSettings?: WorkshopSettings,
      importedBranding?: WorkshopBrandingAsset,
      importedMembers?: TeamMember[]
    ) => {
      if (importedSettings && canEditWorkshopSettings) {
        const merged = mergeWorkshopSettingsWithDefaults({
          ...importedSettings,
          id: 'default',
          updatedAt: new Date().toISOString(),
        });
        setWorkshopSettings(merged);
        inventoryStorage.saveWorkshopSettings(merged);
        if (user && isVerified && isOnline) {
          await saveWorkshopSettingsCloud(user.uid, merged).catch((err) => {
            setSettingsError(formatFirestoreErrorForUser(err));
          });
        }
      }

      if (importedBranding && importedBranding.logoDataUrl && canEditWorkshopSettings) {
        const asset: WorkshopBrandingAsset = {
          ...importedBranding,
          id: 'logo',
          updatedAt: new Date().toISOString(),
        };
        setWorkshopBranding(asset);
        inventoryStorage.saveWorkshopBranding(asset);
        if (user && isVerified && isOnline) {
          await saveWorkshopBrandingCloud(user.uid, asset).catch((err) => {
            setSettingsError(formatFirestoreErrorForUser(err));
          });
        }
      }

      if (Array.isArray(importedMembers) && importedMembers.length > 0 && canEditWorkshopSettings) {
        const existingIds = new Set(teamRef.current.map((m) => m.id));
        const additions = importedMembers.filter((m) => !existingIds.has(m.id));
        if (additions.length > 0) {
          const next = [...teamRef.current, ...additions];
          setTeamMembers(next);
          inventoryStorage.saveTeamMembers(next);
          if (user && isVerified && isOnline) {
            await Promise.all(additions.map((m) => upsertTeamMemberCloud(user.uid, m))).catch(
              (err) => {
                setSettingsError(formatFirestoreErrorForUser(err));
              }
            );
          }
        }
      }
    },
    [canEditWorkshopSettings, isOnline, isVerified, user]
  );

  const recordBackupTimestamp = useCallback((iso: string = new Date().toISOString()) => {
    setLastBackupAt(iso);
    inventoryStorage.saveLastBackupAt(iso);
  }, []);

  const resetCountersAfterClear = useCallback(() => {
    const nowIso = new Date().toISOString();
    const zeroed = Object.fromEntries(
      (Object.keys(DEFAULT_DOC_COUNTERS) as DocumentSeriesKey[]).map((key) => [
        key,
        {
          ...DEFAULT_DOC_COUNTERS[key],
          lastSequence: 0,
          updatedAt: nowIso,
        },
      ])
    ) as Record<DocumentSeriesKey, DocumentCounterState>;
    countersRef.current = zeroed;
    setDocCounters(zeroed);
    inventoryStorage.saveDocCounters(zeroed);
  }, []);

  const restoreDefaultSettingsAndCounters = useCallback(async () => {
    const nowIso = new Date().toISOString();
    const restoredCounters = Object.fromEntries(
      (Object.keys(DEFAULT_DOC_COUNTERS) as DocumentSeriesKey[]).map((key) => [
        key,
        {
          ...DEFAULT_DOC_COUNTERS[key],
          updatedAt: nowIso,
        },
      ])
    ) as Record<DocumentSeriesKey, DocumentCounterState>;
    countersRef.current = restoredCounters;
    setDocCounters(restoredCounters);
    inventoryStorage.saveDocCounters(restoredCounters);

    if (canEditWorkshopSettings) {
      const restoredSettings = mergeWorkshopSettingsWithDefaults({
        ...DEFAULT_WORKSHOP_SETTINGS,
        updatedAt: nowIso,
      });
      setWorkshopSettings(restoredSettings);
      inventoryStorage.saveWorkshopSettings(restoredSettings);

      setTeamMembers(DEFAULT_TEAM_MEMBERS);
      inventoryStorage.saveTeamMembers(DEFAULT_TEAM_MEMBERS);

      if (user && isVerified && isOnline) {
        await Promise.all([
          saveWorkshopSettingsCloud(user.uid, restoredSettings),
          ...DEFAULT_TEAM_MEMBERS.map((m) => upsertTeamMemberCloud(user.uid, m)),
        ]).catch((err) => {
          setSettingsError(formatFirestoreErrorForUser(err));
        });
      }
    }
  }, [canEditWorkshopSettings, isOnline, isVerified, user]);

  const value = useMemo<SettingsContextValue>(
    () => ({
      workshopSettings,
      workshopBranding,
      teamMembers,
      docCounters,
      lastBackupAt,
      canEditWorkshopSettings,
      settingsBusy,
      settingsError,
      settingsNotice,
      clearSettingsMessages,
      saveWorkshopSettings,
      applyImportedSettings,
      uploadWorkshopLogo,
      removeWorkshopLogo,
      upsertTeamMember,
      deleteTeamMember,
      previewNextDocumentNumber,
      allocateLocalDocumentNumber,
      allocateDocumentNumber,
      recordBackupTimestamp,
      resetCountersAfterClear,
      restoreDefaultSettingsAndCounters,
    }),
    [
      allocateDocumentNumber,
      allocateLocalDocumentNumber,
      applyImportedSettings,
      canEditWorkshopSettings,
      clearSettingsMessages,
      deleteTeamMember,
      docCounters,
      lastBackupAt,
      previewNextDocumentNumber,
      recordBackupTimestamp,
      removeWorkshopLogo,
      resetCountersAfterClear,
      restoreDefaultSettingsAndCounters,
      saveWorkshopSettings,
      settingsBusy,
      settingsError,
      settingsNotice,
      teamMembers,
      uploadWorkshopLogo,
      upsertTeamMember,
      workshopBranding,
      workshopSettings,
    ]
  );

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
};

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings must be used within SettingsProvider');
  return ctx;
}
