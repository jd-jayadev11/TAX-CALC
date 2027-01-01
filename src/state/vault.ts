import {
  EntityType,
  TaxInputState,
  ThemeId,
  ThemeMode,
} from '../engine/types';
import { createEmptyTaxState, STORAGE_KEY } from '../engine/presets';

export const VAULT_STORAGE_KEY = 'tax_calc_vault_ty2026_v2';

export interface ImportedFileRecord {
  hash: string;
  fileName: string;
  broker: string;
  hasMutualFunds: boolean;
  importedAt: string;
}

export interface VaultProfile {
  id: string;
  name: string;
  entityType: EntityType;
  activePersonaId: string | null;
  taxState: TaxInputState;
  checklistDone?: Record<string, boolean>;
  importedFiles?: ImportedFileRecord[];
  updatedAt: string;
}

export interface FamilyVaultState {
  version: 2;
  activeProfileId: string;
  profiles: VaultProfile[];
  theme: ThemeId;
  mode: ThemeMode;
}

const VALID_THEMES: ThemeId[] = ['sovereign', 'kyoto', 'jaipur', 'nordic'];

export function sanitizeTaxState(raw: unknown, fallbackEntityType: EntityType = 'individual'): TaxInputState {
  const empty = createEmptyTaxState();
  if (!raw || typeof raw !== 'object') {
    return {
      ...empty,
      profile: { ...empty.profile, entityType: fallbackEntityType },
    };
  }
  const src = raw as Partial<TaxInputState>;
  const entityType: EntityType =
    src.profile?.entityType === 'huf'
      ? 'huf'
      : src.profile?.entityType === 'individual'
        ? 'individual'
        : fallbackEntityType;

  const qm = src.advanceTax?.quarterlyMatrix;
  const normTuple = (arr: unknown): [number, number, number, number, number] => {
    if (!Array.isArray(arr) || arr.length !== 5) return [0, 0, 0, 0, 0];
    return [
      Number(arr[0]) || 0,
      Number(arr[1]) || 0,
      Number(arr[2]) || 0,
      Number(arr[3]) || 0,
      Number(arr[4]) || 0,
    ];
  };

  return {
    profile: {
      entityType,
      residentialStatus: src.profile?.residentialStatus === 'nri' ? 'nri' : 'resident',
      ageBracket:
        entityType === 'huf'
          ? 'under60'
          : src.profile?.ageBracket === '60to79' || src.profile?.ageBracket === '80plus'
            ? src.profile.ageBracket
            : 'under60',
      employerCategory:
        typeof src.profile?.employerCategory === 'string' && src.profile.employerCategory.trim()
          ? src.profile.employerCategory.trim()
          : empty.profile.employerCategory,
      form10IEA: {
        ...empty.profile.form10IEA!,
        ...(src.profile?.form10IEA && typeof src.profile.form10IEA === 'object'
          ? {
              filedEarlierAY:
                src.profile.form10IEA.filedEarlierAY === 'Y'
                  ? 'Y'
                  : src.profile.form10IEA.filedEarlierAY === 'NA'
                    ? 'NA'
                    : 'N',
              earlierAY: String(src.profile.form10IEA.earlierAY ?? ''),
              earlierAckNo: String(src.profile.form10IEA.earlierAckNo ?? ''),
              filedCurrAY: src.profile.form10IEA.filedCurrAY === 'Y' ? 'Y' : 'N',
              currAYDate: String(src.profile.form10IEA.currAYDate ?? ''),
              currAYAckNo: String(src.profile.form10IEA.currAYAckNo ?? ''),
            }
          : {}),
      },
    },
    employers:
      Array.isArray(src.employers) && src.employers.length > 0
        ? src.employers.map((e, i) => ({
            ...empty.employers[0],
            ...e,
            id: e.id || `emp-${i + 1}`,
          }))
        : empty.employers,
    hra: { ...empty.hra, ...(src.hra ?? {}) },
    properties: Array.isArray(src.properties) ? src.properties : empty.properties,
    business: { ...empty.business, ...(src.business ?? {}) },
    capitalGains: {
      ...empty.capitalGains,
      ...(src.capitalGains ?? {}),
      realEstate: {
        ...empty.capitalGains.realEstate,
        ...(src.capitalGains?.realEstate ?? {}),
      },
      exemptions: {
        sec86_54F: {
          ...empty.capitalGains.exemptions.sec86_54F,
          ...(src.capitalGains?.exemptions?.sec86_54F ?? {}),
        },
        sec82_54: {
          ...empty.capitalGains.exemptions.sec82_54,
          ...(src.capitalGains?.exemptions?.sec82_54 ?? {}),
        },
        sec85_54EC: {
          ...empty.capitalGains.exemptions.sec85_54EC,
          ...(src.capitalGains?.exemptions?.sec85_54EC ?? {}),
        },
      },
      harvesting: {
        ...empty.capitalGains.harvesting,
        ...(src.capitalGains?.harvesting ?? {}),
      },
      schedule112ARows: Array.isArray(src.capitalGains?.schedule112ARows)
        ? src.capitalGains.schedule112ARows.map((row, idx) => ({
            id: typeof row?.id === 'string' && row.id.trim() ? row.id : `s112a-${idx + 1}`,
            isinCode: typeof row?.isinCode === 'string' ? row.isinCode.toUpperCase() : '',
            shareName: typeof row?.shareName === 'string' ? row.shareName : '',
            numShares: Math.max(0, Number(row?.numShares) || 0),
            salePricePerUnit: Math.max(0, Number(row?.salePricePerUnit) || 0),
            costOfAcquisition: Math.max(0, Number(row?.costOfAcquisition) || 0),
            fmv31Jan2018: Math.max(0, Number(row?.fmv31Jan2018) || 0),
          }))
        : [],
    },
    otherSources: { ...empty.otherSources, ...(src.otherSources ?? {}) },
    deductions: { ...empty.deductions, ...(src.deductions ?? {}) },
    taxesPaid: { ...empty.taxesPaid, ...(src.taxesPaid ?? {}) },
    advanceTax: {
      regimeOverride:
        src.advanceTax?.regimeOverride === 'new' || src.advanceTax?.regimeOverride === 'old'
          ? src.advanceTax.regimeOverride
          : 'recommended',
      usePresumptiveSingleInstallment: Boolean(src.advanceTax?.usePresumptiveSingleInstallment),
      simulationDate:
        typeof src.advanceTax?.simulationDate === 'string' && src.advanceTax.simulationDate.length === 10
          ? src.advanceTax.simulationDate
          : empty.advanceTax.simulationDate,
      monthsAfterMarchFor234B:
        typeof src.advanceTax?.monthsAfterMarchFor234B === 'number' &&
        src.advanceTax.monthsAfterMarchFor234B >= 1 &&
        src.advanceTax.monthsAfterMarchFor234B <= 12
          ? src.advanceTax.monthsAfterMarchFor234B
          : 4,
      quarterlyMatrix: {
        stcg111A: normTuple(qm?.stcg111A),
        ltcg112A: normTuple(qm?.ltcg112A),
        otherCg: normTuple(qm?.otherCg),
        dividends: normTuple(qm?.dividends),
        casualIncome: normTuple(qm?.casualIncome),
      },
      challans: Array.isArray(src.advanceTax?.challans)
        ? src.advanceTax.challans.map((c, idx) => ({
            id: c.id || `ch-${idx + 1}`,
            date: typeof c.date === 'string' ? c.date : '2026-06-15',
            amount: Number(c.amount) || 0,
            note: typeof c.note === 'string' ? c.note : '',
          }))
        : [],
    },
    foreignAssets: Array.isArray(src.foreignAssets) ? src.foreignAssets : [],
    foreignIncome: Array.isArray(src.foreignIncome) ? src.foreignIncome : [],
    scheduleAL: {
      ...empty.scheduleAL!,
      ...(src.scheduleAL && typeof src.scheduleAL === 'object' ? src.scheduleAL : {}),
    },
    cflLedger: Array.isArray(src.cflLedger) ? src.cflLedger : [],
    reconciliation:
      src.reconciliation && typeof src.reconciliation === 'object' ? src.reconciliation : {},
    savedScenarios: Array.isArray(src.savedScenarios) ? src.savedScenarios.slice(0, 3) : [],
  };
}

export function createDefaultVault(initialSelfState?: TaxInputState): FamilyVaultState {
  const now = new Date().toISOString();

  const selfState = initialSelfState ? sanitizeTaxState(initialSelfState, 'individual') : createEmptyTaxState();

  const spouseState = createEmptyTaxState();

  const parentsState = createEmptyTaxState();
  parentsState.profile.ageBracket = '60to79';

  const hufState = createEmptyTaxState();
  hufState.profile.entityType = 'huf';
  hufState.profile.ageBracket = 'under60';

  return {
    version: 2,
    activeProfileId: 'profile-self',
    theme: 'sovereign',
    mode: 'light',
    profiles: [
      {
        id: 'profile-self',
        name: 'SELF',
        entityType: 'individual',
        activePersonaId: null,
        taxState: selfState,
        updatedAt: now,
      },
      {
        id: 'profile-spouse',
        name: 'SPOUSE',
        entityType: 'individual',
        activePersonaId: null,
        taxState: spouseState,
        updatedAt: now,
      },
      {
        id: 'profile-parents',
        name: 'PARENTS (SENIOR)',
        entityType: 'individual',
        activePersonaId: null,
        taxState: parentsState,
        updatedAt: now,
      },
      {
        id: 'profile-huf',
        name: 'HUF',
        entityType: 'huf',
        activePersonaId: null,
        taxState: hufState,
        updatedAt: now,
      },
    ],
  };
}

export function addVaultProfile(
  vault: FamilyVaultState,
  name: string,
  entityType: EntityType,
): FamilyVaultState {
  const trimmed = name.trim().toUpperCase() || (entityType === 'huf' ? 'FAMILY HUF' : 'MEMBER');
  const id = `profile-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const state = createEmptyTaxState();
  state.profile.entityType = entityType;

  const newProfile: VaultProfile = {
    id,
    name: trimmed,
    entityType,
    activePersonaId: null,
    taxState: state,
    updatedAt: new Date().toISOString(),
  };

  return {
    ...vault,
    activeProfileId: id,
    profiles: [...vault.profiles, newProfile],
  };
}

export function renameVaultProfile(
  vault: FamilyVaultState,
  profileId: string,
  newName: string,
): FamilyVaultState {
  const trimmed = newName.trim().toUpperCase();
  if (!trimmed) return vault;
  return {
    ...vault,
    profiles: vault.profiles.map((p) =>
      p.id === profileId ? { ...p, name: trimmed, updatedAt: new Date().toISOString() } : p,
    ),
  };
}

export function deleteVaultProfile(
  vault: FamilyVaultState,
  profileId: string,
): FamilyVaultState {
  if (vault.profiles.length <= 1) return vault;
  const remaining = vault.profiles.filter((p) => p.id !== profileId);
  if (remaining.length === 0) return vault;
  const activeProfileId =
    vault.activeProfileId === profileId ? remaining[0].id : vault.activeProfileId;
  return {
    ...vault,
    activeProfileId,
    profiles: remaining,
  };
}

export function serializeVaultForExport(vault: FamilyVaultState): string {
  return JSON.stringify(
    {
      app: 'TAX CALC.',
      taxYear: '2026-27',
      exportedAt: new Date().toISOString(),
      ...vault,
    },
    null,
    2,
  );
}

export function parseVaultImportJson(jsonText: string): {
  ok: true;
  vault: FamilyVaultState;
} | {
  ok: false;
  error: string;
} {
  try {
    const parsed = JSON.parse(jsonText) as Partial<FamilyVaultState>;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.profiles) || parsed.profiles.length === 0) {
      return { ok: false, error: 'Invalid vault file: missing profiles array.' };
    }

    const sanitizedProfiles: VaultProfile[] = parsed.profiles.map((p, idx) => {
      const entityType: EntityType = p.entityType === 'huf' || p.taxState?.profile?.entityType === 'huf'
        ? 'huf'
        : 'individual';
      return {
        id: typeof p.id === 'string' && p.id ? p.id : `profile-imported-${idx + 1}`,
        name: typeof p.name === 'string' && p.name.trim() ? p.name.trim().toUpperCase() : `PROFILE ${idx + 1}`,
        entityType,
        activePersonaId: p.activePersonaId ?? null,
        taxState: sanitizeTaxState(p.taxState, entityType),
        checklistDone:
          p.checklistDone && typeof p.checklistDone === 'object' ? p.checklistDone : {},
        importedFiles: Array.isArray(p.importedFiles) ? p.importedFiles : [],
        updatedAt: typeof p.updatedAt === 'string' ? p.updatedAt : new Date().toISOString(),
      };
    });

    const activeExists = sanitizedProfiles.some((p) => p.id === parsed.activeProfileId);

    return {
      ok: true,
      vault: {
        version: 2,
        activeProfileId: activeExists ? (parsed.activeProfileId as string) : sanitizedProfiles[0].id,
        profiles: sanitizedProfiles,
        theme: VALID_THEMES.includes(parsed.theme as ThemeId) ? (parsed.theme as ThemeId) : 'sovereign',
        mode: parsed.mode === 'dark' ? 'dark' : 'light',
      },
    };
  } catch {
    return { ok: false, error: 'Could not parse JSON file. Please select a valid TAX CALC. vault export.' };
  }
}

export function loadVaultFromStorage(): FamilyVaultState {
  try {
    const rawV2 = localStorage.getItem(VAULT_STORAGE_KEY);
    if (rawV2) {
      const parsed = parseVaultImportJson(rawV2);
      if (parsed.ok) return parsed.vault;
    }

    // Seamless migration from Stage 1 single-profile storage
    const rawV1 = localStorage.getItem(STORAGE_KEY);
    if (rawV1) {
      const parsedV1 = JSON.parse(rawV1) as {
        taxState?: Partial<TaxInputState>;
        theme?: ThemeId;
        mode?: ThemeMode;
        activePersonaId?: string | null;
      };
      const defaultVault = createDefaultVault(
        parsedV1.taxState ? sanitizeTaxState(parsedV1.taxState, 'individual') : undefined,
      );
      defaultVault.theme = VALID_THEMES.includes(parsedV1.theme as ThemeId)
        ? (parsedV1.theme as ThemeId)
        : 'sovereign';
      defaultVault.mode = parsedV1.mode === 'dark' ? 'dark' : 'light';
      defaultVault.profiles[0].activePersonaId = parsedV1.activePersonaId ?? null;
      return defaultVault;
    }
  } catch {
    // Fallback to clean default vault
  }

  return createDefaultVault();
}

export function saveVaultToStorage(vault: FamilyVaultState): void {
  try {
    localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(vault));
  } catch {
    // Ignore storage quota errors
  }
}
