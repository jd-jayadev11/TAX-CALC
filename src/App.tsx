import React, { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  AdvanceTaxChallan,
  AdvanceTaxInput,
  AgeBracket,
  CapitalGainsExemptionsInput,
  CapitalGainsHarvestingInput,
  EmployerSalary,
  EntityType,
  HousePropertyItem,
  NavTabId,
  PropertyType,
  ReconciliationSources,
  ResidentialStatus,
  TaxInputState,
  ThemeId,
  ThemeMode,
  WhatIfScenario,
} from './engine/types';
import { createEmptyTaxState, DEMO_PERSONAS } from './engine/presets';
import { calculateTaxes } from './engine/taxEngine';
import { calculateAdvanceTax } from './engine/advanceTaxEngine';
import { generateSmartAdvisory } from './engine/advisoryEngine';
import {
  computeGlobalAssetsSummary,
  computeReconciliationReport,
  ReconciliationRow,
} from './engine/stage6Engine';
import { buildSignedAutofillPayload as buildLegacySignedAutofillPayload } from './extension/legacyAutofillEngine';
import {
  buildSignedAutofillPayload as buildV52AutofillPayload,
  convertLegacyEntriesToV5,
} from './extension/autofillEngine';
import { initLearnedSchemaSync } from './extension/learnedSchemaSync';
import { printDocument } from './utils/printDocument';
import {
  addVaultProfile,
  deleteVaultProfile,
  FamilyVaultState,
  ImportedFileRecord,
  loadVaultFromStorage,
  parseVaultImportJson,
  renameVaultProfile,
  saveVaultToStorage,
  serializeVaultForExport,
} from './state/vault';
import {
  applyImportPreviewToTaxState,
  ImportMergeMode,
  ParsedImportPreview,
} from './parsers/types';
import { decodePlainShareHash, inspectShareHash } from './utils/zeroServerShare';
import { formatINRCompact } from './utils/formatters';
import { useSmoothFastScroll } from './hooks/useSmoothFastScroll';
import { useAdaptiveDeviceEngine } from './hooks/useAdaptiveDeviceEngine';
import { TopHeader } from './components/TopHeader';
import { OfflineStatusToast } from './components/PWAInstallButton';
import { DesktopSidebarNav, MobileBottomNav, MobileHorizontalNav } from './components/SidebarNav';
import { GuidedStepBar } from './components/GuidedStepBar';
import { IntelligenceDock } from './components/IntelligenceDock';
import {
  SandboxModeBanner,
  SandboxPinUnlockModal,
  ShareLinkModal,
} from './components/ShareLinkModal';
import { OverviewDashboardModule } from './components/modules/OverviewDashboardModule';
import { SalaryModule } from './components/modules/SalaryModule';
import { HousePropertyModule } from './components/modules/HousePropertyModule';
import { BusinessModule } from './components/modules/BusinessModule';
import { CapitalGainsModule } from './components/modules/CapitalGainsModule';
import { OtherSourcesModule } from './components/modules/OtherSourcesModule';
import { DeductionsModule } from './components/modules/DeductionsModule';
import { TaxesPaidModule } from './components/modules/TaxesPaidModule';
import { AdvanceTaxModule } from './components/modules/AdvanceTaxModule';
import { GlobalAssetsModule } from './components/modules/GlobalAssetsModule';
import { ReconciliationModule } from './components/modules/ReconciliationModule';
import { FamilyHubModule } from './components/modules/FamilyHubModule';
import { PrintableFamilyPacket } from './components/PrintableFamilyPacket';
import { AdvisoryModule } from './components/modules/AdvisoryModule';
import { ImportHubModule } from './components/modules/ImportHubModule';
import { FilingCopilotModule } from './components/modules/FilingCopilotModule';
import { ComputationSheetModule } from './components/modules/ComputationSheetModule';

const THEME_SURFACE_HEX: Record<ThemeId, Record<ThemeMode, string>> = {
  sovereign: { light: '#FFFFFF', dark: '#14161A' },
  kyoto: { light: '#FAFAF8', dark: '#151B18' },
  jaipur: { light: '#FFFFFF', dark: '#1C1614' },
  nordic: { light: '#FFFFFF', dark: '#101014' },
};

const VALID_NAV_TABS = new Set<NavTabId>([
  'overview',
  'salary',
  'house-property',
  'business',
  'capital-gains',
  'other-sources',
  'deductions',
  'taxes-paid',
  'advance-tax',
  'global-assets',
  'reconciliation',
  'family-hub',
  'advisory',
  'import',
  'filing-copilot',
  'computation',
]);

function applyThemeAttributes(theme: ThemeId, mode: ThemeMode) {
  const root = document.documentElement;
  root.setAttribute('data-theme', theme);
  root.setAttribute('data-mode', mode);
  root.style.colorScheme = mode;

  const themeHex = THEME_SURFACE_HEX[theme]?.[mode] ?? '#14161A';
  let metaTheme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!metaTheme) {
    metaTheme = document.createElement('meta');
    metaTheme.name = 'theme-color';
    document.head.appendChild(metaTheme);
  }
  metaTheme.setAttribute('content', themeHex);
}

function consumeInitialTabFromUrl(): NavTabId {
  if (typeof window === 'undefined') return 'overview';
  const params = new URLSearchParams(window.location.search);
  const rawTab = params.get('tab');
  if (!rawTab || !VALID_NAV_TABS.has(rawTab as NavTabId)) return 'overview';
  params.delete('tab');
  const nextSearch = params.toString();
  const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
  window.history.replaceState(null, '', nextUrl);
  return rawTab as NavTabId;
}

interface SandboxPreviewState {
  profileName: string;
  taxState: TaxInputState;
}

function clearUrlHash() {
  if (typeof window !== 'undefined' && window.location.hash) {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }
}

export default function App() {
  const [vault, setVault] = useState<FamilyVaultState>(() => loadVaultFromStorage());
  const [activeTab, setActiveTab] = useState<NavTabId>(() => consumeInitialTabFromUrl());
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [launchedFile, setLaunchedFile] = useState<File | null>(null);
  const mainScrollRef = useRef<HTMLElement | null>(null);
  const deviceEngine = useAdaptiveDeviceEngine(mainScrollRef);

  // Stage 4: Zero-Server Share & Safe Read-Only Sandbox Mode
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [sandbox, setSandbox] = useState<SandboxPreviewState | null>(null);
  const [pendingEncryptedHash, setPendingEncryptedHash] = useState<string | null>(null);
  const [lastImportSnapshot, setLastImportSnapshot] = useState<{
    profileId: string;
    fileName: string;
    taxState: TaxInputState;
    importedFiles: ImportedFileRecord[];
    activePersonaId: string | null;
  } | null>(null);

  const activeProfile = useMemo(
    () => vault.profiles.find((p) => p.id === vault.activeProfileId) ?? vault.profiles[0],
    [vault],
  );
  const isReadOnlySandbox = sandbox !== null;
  const isReadOnlySandboxRef = useRef(isReadOnlySandbox);
  isReadOnlySandboxRef.current = isReadOnlySandbox;
  const taxState = sandbox ? sandbox.taxState : activeProfile.taxState;
  const displayProfileName = sandbox ? sandbox.profileName : activeProfile.name;
  const activePersonaId = sandbox ? null : activeProfile.activePersonaId;

  // Detect `#tc1.plain.*` or `#tc1.enc.*` Zero-Server Share Links on load & hashchange
  useEffect(() => {
    const inspectCurrentHash = async () => {
      const hash = window.location.hash;
      const kind = inspectShareHash(hash);
      if (kind === 'none') return;

      if (kind === 'encrypted') {
        setPendingEncryptedHash(hash);
        return;
      }

      if (kind === 'plain') {
        const res = await decodePlainShareHash(hash);
        if (res.ok) {
          setSandbox({ profileName: res.profileName, taxState: res.taxState });
          setPendingEncryptedHash(null);
        } else {
          clearUrlHash();
        }
      }
    };

    void inspectCurrentHash();
    const onHashChange = () => {
      void inspectCurrentHash();
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // Sync CSS custom properties on root
  useEffect(() => {
    applyThemeAttributes(vault.theme, vault.mode);
  }, [vault.theme, vault.mode]);

  // Persist entire family & HUF vault automatically to localStorage (never overwritten by sandbox)
  useEffect(() => {
    saveVaultToStorage(vault);
  }, [vault]);

  // Initialize zero-touch self-learning schema overlay & global sync bridge
  useEffect(() => initLearnedSchemaSync(), []);

  // Register PWA launchQueue consumer for OS "Open with TAX CALC." file handlers
  useEffect(() => {
    if (typeof window === 'undefined' || !('launchQueue' in window)) return;
    const win = window as unknown as {
      launchQueue?: {
        setConsumer?: (
          consumer: (launchParams: { files?: Array<{ getFile: () => Promise<File> }> }) => void,
        ) => void;
      };
    };
    if (typeof win.launchQueue?.setConsumer !== 'function') return;

    win.launchQueue.setConsumer((launchParams) => {
      if (isReadOnlySandboxRef.current) return;
      const handle = launchParams.files?.[0];
      if (!handle || typeof handle.getFile !== 'function') return;
      handle
        .getFile()
        .then((file) => {
          if (isReadOnlySandboxRef.current) return;
          setLaunchedFile(file);
          setActiveTab('import');
        })
        .catch(() => {
          // Ignore unreadable OS launch file handle
        });
    });
  }, []);

  // Desktop smooth & 1.28x faster mouse-wheel scrolling + clean tab-top reset
  useSmoothFastScroll(mainScrollRef, activeTab);

  // Reset window scroll position on mobile/tablet module switch
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.innerWidth < 1024) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [activeTab]);

  // Synchronous <1ms deterministic computation via useMemo
  const result = useMemo(() => calculateTaxes(taxState), [taxState]);

  // Keep live signed payload synced on window and localStorage for MV3 extension Sync Tab
  useEffect(() => {
    const buildPayloads = () => {
      const legacyPayload = buildLegacySignedAutofillPayload(taxState, result, displayProfileName);
      const formRaw = String(result.itr.form || 'ITR-1').replace(/[^0-9]/g, '');
      const itrType = (
        formRaw === '2' ? 'ITR2' : formRaw === '3' ? 'ITR3' : formRaw === '4' ? 'ITR4' : 'ITR1'
      ) as 'ITR1' | 'ITR2' | 'ITR3' | 'ITR4';
      const regime = result.recommendedRegime === 'old' ? 'OLD' : 'NEW';
      const win = result.recommendedRegime === 'old' ? result.oldRegime : result.newRegime;
      const v52Payload = buildV52AutofillPayload({
        itrType,
        assessmentYear: '2026-27',
        regime,
        appState: { ...taxState, regime },
        scheduleTotals: {
          'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.GrossSalary': Math.round(
            win.grossSalary,
          ),
          'Total_Tax_Liability.Computation_of_Income.TotalIncome': Math.round(
            win.totalTaxableIncome,
          ),
          'Total_Tax_Liability.Computatin_of_Tax.Tax_Pay_Tot_Inc.TotalTaxPayable': Math.round(
            win.totalTaxLiability,
          ),
        },
        ...(itrType !== 'ITR1' ? { extraEntries: convertLegacyEntriesToV5(legacyPayload.entries) } : {}),
      });
      return { legacyPayload, v52Payload };
    };

    const win = window as unknown as {
      TAX_CALC_LIVE_PAYLOAD?: ReturnType<typeof buildLegacySignedAutofillPayload>;
      __TAXCALC_GET_PAYLOAD__?: () => ReturnType<typeof buildV52AutofillPayload>;
    };
    win.__TAXCALC_GET_PAYLOAD__ = () => buildPayloads().v52Payload;

    const timer = window.setTimeout(() => {
      try {
        const { legacyPayload, v52Payload } = buildPayloads();
        win.TAX_CALC_LIVE_PAYLOAD = legacyPayload;
        const v52Json = JSON.stringify(v52Payload);
        window.localStorage.setItem('TAX_CALC_ITD_PAYLOAD_V5', JSON.stringify(legacyPayload));
        window.localStorage.setItem('taxcalc_autofill_payload_v5', v52Json);
        window.sessionStorage.setItem('taxcalc_autofill_payload_v5', v52Json);
      } catch {
        // Ignore storage quota or private-browsing errors
      }
    }, 350);

    return () => window.clearTimeout(timer);
  }, [taxState, result, displayProfileName]);

  const advanceTaxResult = useMemo(
    () => calculateAdvanceTax(taxState, result),
    [taxState, result],
  );
  const advisoryReport = useMemo(
    () => generateSmartAdvisory(taxState, result),
    [taxState, result],
  );
  const globalSummary = useMemo(
    () => computeGlobalAssetsSummary(taxState, result),
    [taxState, result],
  );
  const reconReport = useMemo(
    () => computeReconciliationReport(taxState, result),
    [taxState, result],
  );
  const globalBadge = globalSummary.scheduleAlRequired
    ? 'AL!'
    : globalSummary.scheduleFaRequired
      ? 'FA'
      : (taxState.cflLedger?.length ?? 0) > 0
        ? `${taxState.cflLedger!.length} CFL`
        : '0';

  const handleSaveScenario = (scenario: WhatIfScenario) => {
    updateActiveTaxState((prev) => ({
      ...prev,
      savedScenarios: [...(prev.savedScenarios ?? []).slice(0, 2), scenario],
    }));
  };

  const handleDeleteScenario = (id: string) => {
    updateActiveTaxState((prev) => ({
      ...prev,
      savedScenarios: (prev.savedScenarios ?? []).filter((s) => s.id !== id),
    }));
  };

  const handleUpdateReconciliation = (next: ReconciliationSources) => {
    updateActiveTaxState((prev) => ({ ...prev, reconciliation: next }));
  };

  const handleApplyReconciledValue = (field: ReconciliationRow['key'], value: number) => {
    const clean = Math.max(0, Math.round(value));
    updateActiveTaxState((prev) => {
      if (field === 'grossSalary') {
        const employers = prev.employers;
        if (employers.length === 0) {
          return {
            ...prev,
            employers: [
              {
                id: 'emp-1',
                label: 'Employer 1',
                basicDa: clean,
                hraReceived: 0,
                ltaReceived: 0,
                ltaExempt: 0,
                specialAllowances: 0,
                perquisites: 0,
                profitsInLieu: 0,
                employerNps: 0,
                professionalTax: 0,
              },
            ],
          };
        }
        const otherEmployersTotal = employers
          .slice(1)
          .reduce(
            (sum, e) =>
              sum +
              e.basicDa +
              e.hraReceived +
              e.ltaReceived +
              e.specialAllowances +
              e.perquisites +
              e.profitsInLieu +
              e.employerNps,
            0,
          );
        const emp0 = employers[0];
        const emp0NonBasic =
          emp0.hraReceived +
          emp0.ltaReceived +
          emp0.specialAllowances +
          emp0.perquisites +
          emp0.profitsInLieu +
          emp0.employerNps;
        const nextBasicDa = Math.max(0, clean - otherEmployersTotal - emp0NonBasic);
        return {
          ...prev,
          employers: [{ ...emp0, basicDa: nextBasicDa }, ...employers.slice(1)],
        };
      }
      if (field === 'dividends') {
        return {
          ...prev,
          otherSources: { ...prev.otherSources, dividends: clean },
        };
      }
      if (field === 'interest') {
        const nextFd = Math.max(0, clean - prev.otherSources.savingsInterest);
        return {
          ...prev,
          otherSources: { ...prev.otherSources, fdRdBondInterest: nextFd },
        };
      }
      if (field === 'stcg111A') {
        return {
          ...prev,
          capitalGains: { ...prev.capitalGains, stcg111A: clean },
        };
      }
      if (field === 'ltcg112A') {
        return {
          ...prev,
          capitalGains: { ...prev.capitalGains, ltcg112A: clean },
        };
      }
      const nextTdsSalary = Math.max(
        0,
        clean - prev.taxesPaid.tdsOther - prev.taxesPaid.tcsCollected,
      );
      return {
        ...prev,
        taxesPaid: { ...prev.taxesPaid, tdsSalary: nextTdsSalary },
      };
    });
  };

  const handlePrintFamilyPacket = () => {
    if (typeof window === 'undefined') return;
    printDocument(
      'family-packet-print-root',
      'TAX CALC. — Executive Family & HUF Tax Packet TY 2026–27',
      'family-packet',
    );
  };

  // Helper to mutate active profile's taxState cleanly (strictly no-op in Read-Only Sandbox Mode)
  const updateActiveTaxState = (
    updater: (prev: TaxInputState) => TaxInputState,
    personaId: string | null = null,
  ) => {
    if (sandbox !== null) return;
    setVault((prevVault) => ({
      ...prevVault,
      profiles: prevVault.profiles.map((prof) =>
        prof.id === prevVault.activeProfileId
          ? {
              ...prof,
              activePersonaId: personaId,
              taxState: updater(prof.taxState),
              updatedAt: new Date().toISOString(),
            }
          : prof,
      ),
    }));
  };

  const handleCloneSandboxToVault = () => {
    if (!sandbox) return;
    const clonedState = structuredClone(sandbox.taxState);
    const label = `${sandbox.profileName.slice(0, 28)} (SHARED)`;
    setVault((prev) => {
      const next = addVaultProfile(prev, label, clonedState.profile.entityType);
      return {
        ...next,
        profiles: next.profiles.map((prof) =>
          prof.id === next.activeProfileId
            ? { ...prof, taxState: clonedState, updatedAt: new Date().toISOString() }
            : prof,
        ),
      };
    });
    setSandbox(null);
    setPendingEncryptedHash(null);
    clearUrlHash();
  };

  const handleExitSandbox = () => {
    setSandbox(null);
    setPendingEncryptedHash(null);
    clearUrlHash();
  };

  const handleToggleChecklistItem = (itemId: string) => {
    if (sandbox !== null) return;
    setVault((prevVault) => ({
      ...prevVault,
      profiles: prevVault.profiles.map((prof) => {
        if (prof.id !== prevVault.activeProfileId) return prof;
        const current = prof.checklistDone ?? {};
        return {
          ...prof,
          checklistDone: {
            ...current,
            [itemId]: !current[itemId],
          },
          updatedAt: new Date().toISOString(),
        };
      }),
    }));
  };

  const handleOpenComputation = () => {
    setActiveTab('computation');
    setMobileSheetOpen(false);
    if (typeof window !== 'undefined') {
      if (window.innerWidth >= 1024) {
        mainScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
  };

  const withViewTransition = (
    direction: 'to-dark' | 'to-light' | 'palette',
    updateFn: () => void,
  ) => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => { finished?: Promise<void> };
    };
    if (prefersReducedMotion || typeof doc.startViewTransition !== 'function') {
      updateFn();
      return;
    }
    const root = document.documentElement;
    root.setAttribute('data-vt-active', 'true');
    root.setAttribute('data-vt-dir', direction);
    const cleanup = () => {
      root.removeAttribute('data-vt-active');
      root.removeAttribute('data-vt-dir');
    };
    const transition = doc.startViewTransition(() => {
      flushSync(() => {
        updateFn();
      });
    });
    if (transition && transition.finished && typeof transition.finished.finally === 'function') {
      transition.finished.finally(cleanup);
    } else {
      cleanup();
    }
  };

  const handleChangeTheme = (nextTheme: ThemeId) => {
    withViewTransition('palette', () => {
      setVault((prev) => ({ ...prev, theme: nextTheme }));
      applyThemeAttributes(nextTheme, vault.mode);
    });
  };

  const handleToggleMode = () => {
    const nextMode: ThemeMode = vault.mode === 'light' ? 'dark' : 'light';
    withViewTransition(nextMode === 'dark' ? 'to-dark' : 'to-light', () => {
      setVault((prev) => ({ ...prev, mode: nextMode }));
      applyThemeAttributes(vault.theme, nextMode);
    });
  };

  // Vault profile handlers
  const handleSelectProfile = (profileId: string) => {
    setVault((prev) => ({ ...prev, activeProfileId: profileId }));
  };

  const handleAddProfile = (name: string, entityType: EntityType) => {
    setVault((prev) => addVaultProfile(prev, name, entityType));
  };

  const handleRenameProfile = (profileId: string, newName: string) => {
    setVault((prev) => renameVaultProfile(prev, profileId, newName));
  };

  const handleDeleteProfile = (profileId: string) => {
    setVault((prev) => deleteVaultProfile(prev, profileId));
  };

  const handleExportVault = () => {
    const json = serializeVaultForExport(vault);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `TAX_CALC_Vault_TY2026_27_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleRestoreVaultText = (jsonText: string): { ok: boolean; message: string } => {
    const parsed = parseVaultImportJson(jsonText);
    if (!parsed.ok) {
      return { ok: false, message: parsed.error };
    }
    setVault(parsed.vault);
    return {
      ok: true,
      message: `Restored ${parsed.vault.profiles.length} profile(s) from local vault backup.`,
    };
  };

  const handleChangeResidentialStatus = (residentialStatus: ResidentialStatus) => {
    updateActiveTaxState((prev) => ({
      ...prev,
      profile: { ...prev.profile, residentialStatus },
    }));
  };

  const handleChangeAgeBracket = (ageBracket: AgeBracket) => {
    updateActiveTaxState((prev) => ({
      ...prev,
      profile: {
        ...prev.profile,
        ageBracket: prev.profile.entityType === 'huf' ? 'under60' : ageBracket,
      },
    }));
  };

  const handleLoadPersona = (personaId: string) => {
    const persona = DEMO_PERSONAS.find((p) => p.id === personaId);
    if (!persona) return;
    const cloned = structuredClone(persona.state);
    // Preserve HUF entity type if loading sample inside an HUF profile
    if (activeProfile.entityType === 'huf') {
      cloned.profile.entityType = 'huf';
      cloned.profile.ageBracket = 'under60';
    }
    updateActiveTaxState(() => cloned, persona.id);
  };

  const handleResetAll = () => {
    const fresh = createEmptyTaxState();
    fresh.profile.entityType = activeProfile.entityType;
    if (activeProfile.id === 'profile-parents') {
      fresh.profile.ageBracket = '60to79';
    }
    updateActiveTaxState(() => fresh, null);
  };

  // Employer handlers
  const handleUpdateEmployer = (id: string, patch: Partial<EmployerSalary>) => {
    updateActiveTaxState((prev) => ({
      ...prev,
      employers: prev.employers.map((emp) => (emp.id === id ? { ...emp, ...patch } : emp)),
    }));
  };

  const handleAddEmployer = () => {
    updateActiveTaxState((prev) => ({
      ...prev,
      employers: [
        ...prev.employers,
        {
          id: `emp-${Date.now()}`,
          label: `Employer ${prev.employers.length + 1}`,
          basicDa: 0,
          hraReceived: 0,
          ltaReceived: 0,
          ltaExempt: 0,
          specialAllowances: 0,
          perquisites: 0,
          profitsInLieu: 0,
          employerNps: 0,
          professionalTax: 0,
        },
      ],
    }));
  };

  const handleRemoveEmployer = (id: string) => {
    updateActiveTaxState((prev) => ({
      ...prev,
      employers: prev.employers.filter((e) => e.id !== id),
    }));
  };

  // Property handlers
  const handleAddProperty = (type: PropertyType) => {
    updateActiveTaxState((prev) => ({
      ...prev,
      properties: [
        ...prev.properties,
        {
          id: `prop-${Date.now()}`,
          label: type === 'self-occupied' ? 'Self-Occupied Property' : 'Let-Out Property',
          type,
          grossAnnualRent: 0,
          municipalTaxes: 0,
          homeLoanInterest: 0,
        },
      ],
    }));
  };

  const handleUpdateProperty = (id: string, patch: Partial<HousePropertyItem>) => {
    updateActiveTaxState((prev) => ({
      ...prev,
      properties: prev.properties.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    }));
  };

  const handleRemoveProperty = (id: string) => {
    updateActiveTaxState((prev) => ({
      ...prev,
      properties: prev.properties.filter((p) => p.id !== id),
    }));
  };

  // Advance Tax handlers (Challan updates sync automatically to Taxes Paid)
  const handleUpdateAdvanceTax = (patch: Partial<AdvanceTaxInput>) => {
    updateActiveTaxState((prev) => ({
      ...prev,
      advanceTax: { ...prev.advanceTax, ...patch },
    }));
  };

  const handleUpdateChallans = (challans: AdvanceTaxChallan[]) => {
    const challanSum = challans.reduce(
      (sum, c) => sum + (Number.isFinite(c.amount) && c.amount > 0 ? c.amount : 0),
      0,
    );
    updateActiveTaxState((prev) => ({
      ...prev,
      advanceTax: { ...prev.advanceTax, challans },
      taxesPaid: {
        ...prev.taxesPaid,
        advanceAndSelfAssessmentTax: challanSum,
      },
    }));
  };

  // Zero-AI Import Hub handler (also records file hash + MF overlap fingerprint per profile)
  const handleApplyImport = (
    preview: ParsedImportPreview,
    selectedIds: Set<string>,
    mode: ImportMergeMode,
  ) => {
    if (sandbox !== null) return;
    const currentProf = vault.profiles.find((p) => p.id === vault.activeProfileId) ?? vault.profiles[0];
    if (currentProf) {
      setLastImportSnapshot({
        profileId: currentProf.id,
        fileName: preview.fileName,
        taxState: structuredClone(currentProf.taxState),
        importedFiles: [...(currentProf.importedFiles ?? [])],
        activePersonaId: currentProf.activePersonaId,
      });
    }
    setVault((prevVault) => ({
      ...prevVault,
      profiles: prevVault.profiles.map((prof) => {
        if (prof.id !== prevVault.activeProfileId) return prof;
        const nextTaxState = applyImportPreviewToTaxState(prof.taxState, preview, selectedIds, mode);
        const existingRecords = prof.importedFiles ?? [];
        const newRecord: ImportedFileRecord | null = preview.fileHash
          ? {
              hash: preview.fileHash,
              fileName: preview.fileName,
              broker: preview.detectedBroker ?? preview.source,
              hasMutualFunds: Boolean(preview.containsMutualFunds),
              importedAt: new Date().toISOString(),
            }
          : null;
        const nextImportedFiles =
          newRecord && !existingRecords.some((r) => r.hash === newRecord.hash)
            ? [...existingRecords, newRecord]
            : existingRecords;
        return {
          ...prof,
          activePersonaId: null,
          taxState: nextTaxState,
          importedFiles: nextImportedFiles,
          updatedAt: new Date().toISOString(),
        };
      }),
    }));
  };

  const handleUndoLastImport = () => {
    if (sandbox !== null || !lastImportSnapshot) return;
    const snap = lastImportSnapshot;
    setVault((prevVault) => ({
      ...prevVault,
      profiles: prevVault.profiles.map((prof) => {
        if (prof.id !== snap.profileId) return prof;
        return {
          ...prof,
          taxState: snap.taxState,
          importedFiles: snap.importedFiles,
          activePersonaId: snap.activePersonaId,
          updatedAt: new Date().toISOString(),
        };
      }),
    }));
    setLastImportSnapshot(null);
  };

  const handleRemoveImportedFile = (hash: string) => {
    if (sandbox !== null) return;
    setVault((prevVault) => ({
      ...prevVault,
      profiles: prevVault.profiles.map((prof) => {
        if (prof.id !== prevVault.activeProfileId) return prof;
        return {
          ...prof,
          importedFiles: (prof.importedFiles ?? []).filter((r) => r.hash !== hash),
          updatedAt: new Date().toISOString(),
        };
      }),
    }));
  };

  // Stage 3: Capital Gains Exemption Studio & Harvesting handlers
  const handleUpdateCgExemptions = (
    updater: (prev: CapitalGainsExemptionsInput) => CapitalGainsExemptionsInput,
  ) => {
    updateActiveTaxState((prev) => ({
      ...prev,
      capitalGains: {
        ...prev.capitalGains,
        exemptions: updater(prev.capitalGains.exemptions),
      },
    }));
  };

  const handleUpdateCgHarvesting = (patch: Partial<CapitalGainsHarvestingInput>) => {
    updateActiveTaxState((prev) => ({
      ...prev,
      capitalGains: {
        ...prev.capitalGains,
        harvesting: { ...prev.capitalGains.harvesting, ...patch },
      },
    }));
  };

  const handleUpdateProfile = (patch: Partial<TaxInputState['profile']>) => {
    updateActiveTaxState((prev) => ({
      ...prev,
      profile: { ...prev.profile, ...patch },
      ...(patch.employerCategory === 'Central Government' ||
      patch.employerCategory === 'State Government'
        ? { deductions: { ...prev.deductions, isGovtEmployeeForNps: true } }
        : {}),
    }));
  };

  const totalBasicDa = taxState.employers.reduce((s, e) => s + e.basicDa, 0);
  const totalEmployerNps = taxState.employers.reduce((s, e) => s + e.employerNps, 0);
  const hasHraReceived = taxState.employers.some((e) => e.hraReceived > 0);

  const advanceTaxBadge = advanceTaxResult.isExempt
    ? 'EXEMPT'
    : advanceTaxResult.totalInterestPayable > 0
      ? formatINRCompact(advanceTaxResult.totalInterestPayable)
      : '₹0';

  return (
    <div className="min-h-screen lg:h-dvh lg:max-h-dvh lg:overflow-hidden flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {sandbox && (
        <div className="shrink-0">
          <SandboxModeBanner
            profileName={sandbox.profileName}
            onCloneToVault={handleCloneSandboxToVault}
            onExitSandbox={handleExitSandbox}
          />
        </div>
      )}

      <TopHeader
        entityType={taxState.profile.entityType}
        residentialStatus={taxState.profile.residentialStatus}
        ageBracket={taxState.profile.ageBracket}
        onChangeResidentialStatus={handleChangeResidentialStatus}
        onChangeAgeBracket={handleChangeAgeBracket}
        onLoadPersona={handleLoadPersona}
        activePersonaId={activePersonaId}
        onResetAll={handleResetAll}
        theme={vault.theme}
        mode={vault.mode}
        onChangeTheme={handleChangeTheme}
        onToggleMode={handleToggleMode}
        profiles={vault.profiles}
        activeProfileId={vault.activeProfileId}
        onSelectProfile={handleSelectProfile}
        onAddProfile={handleAddProfile}
        onRenameProfile={handleRenameProfile}
        onDeleteProfile={handleDeleteProfile}
        onExportVault={handleExportVault}
        onRestoreVaultText={handleRestoreVaultText}
        onOpenShareModal={() => setShareModalOpen(true)}
        isReadOnlySandbox={isReadOnlySandbox}
      />

      <MobileHorizontalNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        badges={result.headBadges}
        entityType={taxState.profile.entityType}
        itrForm={result.itr.form}
        advanceTaxBadge={advanceTaxBadge}
        advisoryCount={advisoryReport.opportunityCount}
        globalBadge={globalBadge}
        reconMismatchCount={reconReport.mismatchCount}
        profileCount={vault.profiles.length}
      />

      {/* 3-Pane Institutional Workspace */}
      <div className="mx-auto flex w-full max-w-[1600px] min-w-0 overflow-x-clip flex-1 min-h-0 items-start lg:items-stretch gap-6 py-4 sm:py-6 pb-32 pwa-safe-x lg:px-6 lg:py-0 lg:pb-0 lg:overflow-hidden">
        <DesktopSidebarNav
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          badges={result.headBadges}
          entityType={taxState.profile.entityType}
          itrForm={result.itr.form}
          advanceTaxBadge={advanceTaxBadge}
          advisoryCount={advisoryReport.opportunityCount}
          globalBadge={globalBadge}
          reconMismatchCount={reconReport.mismatchCount}
          profileCount={vault.profiles.length}
          adaptiveSidebarDefault={deviceEngine.ergonomics.preferredSidebarCollapsed}
          onRecordSidebarPreference={deviceEngine.recordSidebarPreference}
        />

        <main
          ref={mainScrollRef}
          className="@container adaptive-pane center-scroll-pane min-w-0 flex-1 lg:h-full lg:overflow-y-auto lg:pt-5 lg:pb-24 xl:pb-5 lg:pr-1"
        >
          {activeTab === 'overview' && (
            <OverviewDashboardModule
              profileName={displayProfileName}
              profileCount={vault.profiles.length}
              state={taxState}
              result={result}
              advisoryCount={advisoryReport.opportunityCount}
              onNavigateTab={setActiveTab}
              onSaveScenario={handleSaveScenario}
              onDeleteScenario={handleDeleteScenario}
              onPrintFamilyPacket={handlePrintFamilyPacket}
              isReadOnlySandbox={isReadOnlySandbox}
            />
          )}

          {activeTab === 'salary' && (
            <SalaryModule
              state={taxState}
              entityType={taxState.profile.entityType}
              employers={taxState.employers}
              hra={taxState.hra}
              hraBreakdown={result.hraBreakdown}
              result={result}
              onUpdateEmployer={handleUpdateEmployer}
              onAddEmployer={handleAddEmployer}
              onRemoveEmployer={handleRemoveEmployer}
              onUpdateHra={(patch) => {
                updateActiveTaxState((prev) => ({ ...prev, hra: { ...prev.hra, ...patch } }));
              }}
              employerCategory={taxState.profile.employerCategory ?? 'Others'}
              onUpdateProfile={handleUpdateProfile}
            />
          )}

          {activeTab === 'house-property' && (
            <HousePropertyModule
              properties={taxState.properties}
              result={result}
              onAddProperty={handleAddProperty}
              onUpdateProperty={handleUpdateProperty}
              onRemoveProperty={handleRemoveProperty}
            />
          )}

          {activeTab === 'business' && (
            <BusinessModule
              business={taxState.business}
              result={result}
              onUpdate={(patch) => {
                updateActiveTaxState((prev) => ({
                  ...prev,
                  business: { ...prev.business, ...patch },
                }));
              }}
              form10IEA={taxState.profile.form10IEA}
              onUpdateProfile={handleUpdateProfile}
            />
          )}

          {activeTab === 'capital-gains' && (
            <CapitalGainsModule
              state={taxState}
              capitalGains={taxState.capitalGains}
              residentialStatus={taxState.profile.residentialStatus}
              result={result}
              onUpdate={(patch) => {
                updateActiveTaxState((prev) => ({
                  ...prev,
                  capitalGains: { ...prev.capitalGains, ...patch },
                }));
              }}
              onUpdateRealEstate={(patch) => {
                updateActiveTaxState((prev) => ({
                  ...prev,
                  capitalGains: {
                    ...prev.capitalGains,
                    realEstate: { ...prev.capitalGains.realEstate, ...patch },
                  },
                }));
              }}
              onUpdateExemptions={handleUpdateCgExemptions}
              onUpdateHarvesting={handleUpdateCgHarvesting}
            />
          )}

          {activeTab === 'other-sources' && (
            <OtherSourcesModule
              otherSources={taxState.otherSources}
              result={result}
              onUpdate={(patch) => {
                updateActiveTaxState((prev) => ({
                  ...prev,
                  otherSources: { ...prev.otherSources, ...patch },
                }));
              }}
            />
          )}

          {activeTab === 'deductions' && (
            <DeductionsModule
              entityType={taxState.profile.entityType}
              deductions={taxState.deductions}
              residentialStatus={taxState.profile.residentialStatus}
              ageBracket={taxState.profile.ageBracket}
              hasHraReceived={hasHraReceived}
              totalEmployerNps={totalEmployerNps}
              totalBasicDa={totalBasicDa}
              result={result}
              onUpdate={(patch) => {
                updateActiveTaxState((prev) => ({
                  ...prev,
                  deductions: { ...prev.deductions, ...patch },
                }));
              }}
            />
          )}

          {activeTab === 'taxes-paid' && (
            <TaxesPaidModule
              taxesPaid={taxState.taxesPaid}
              result={result}
              onUpdate={(patch) => {
                updateActiveTaxState((prev) => ({
                  ...prev,
                  taxesPaid: { ...prev.taxesPaid, ...patch },
                }));
              }}
            />
          )}

          {activeTab === 'advance-tax' && (
            <AdvanceTaxModule
              state={taxState}
              comparison={result}
              simulation={advanceTaxResult}
              onUpdateAdvanceTax={handleUpdateAdvanceTax}
              onUpdateChallans={handleUpdateChallans}
            />
          )}

          {activeTab === 'global-assets' && (
            <GlobalAssetsModule
              state={taxState}
              result={result}
              onUpdateState={(updater) => updateActiveTaxState(updater)}
            />
          )}

          {activeTab === 'reconciliation' && (
            <ReconciliationModule
              state={taxState}
              result={result}
              onUpdateReconciliation={handleUpdateReconciliation}
              onApplyReconciledValue={isReadOnlySandbox ? undefined : handleApplyReconciledValue}
              onNavigateTab={setActiveTab}
            />
          )}

          {activeTab === 'family-hub' && (
            <FamilyHubModule
              profiles={vault.profiles}
              activeProfileId={vault.activeProfileId}
              onSelectProfile={handleSelectProfile}
              onPrintFamilyPacket={handlePrintFamilyPacket}
            />
          )}

          {activeTab === 'advisory' && (
            <AdvisoryModule
              state={taxState}
              result={result}
              report={advisoryReport}
              onNavigateTab={setActiveTab}
              onUpdateExemptions={handleUpdateCgExemptions}
              onUpdateHarvesting={handleUpdateCgHarvesting}
            />
          )}

          {activeTab === 'import' && (
            <ImportHubModule
              activeProfileName={displayProfileName}
              entityType={taxState.profile.entityType}
              taxState={taxState}
              importedFiles={isReadOnlySandbox ? [] : activeProfile.importedFiles ?? []}
              onApplyImport={handleApplyImport}
              onRemoveImportedFile={isReadOnlySandbox ? undefined : handleRemoveImportedFile}
              undoableImportLabel={
                !isReadOnlySandbox &&
                lastImportSnapshot &&
                lastImportSnapshot.profileId === vault.activeProfileId
                  ? lastImportSnapshot.fileName
                  : null
              }
              onUndoLastImport={isReadOnlySandbox ? undefined : handleUndoLastImport}
              onNavigateTab={setActiveTab}
              launchedFile={isReadOnlySandbox ? null : launchedFile}
              onConsumedLaunchedFile={() => setLaunchedFile(null)}
            />
          )}

          {activeTab === 'filing-copilot' && (
            <FilingCopilotModule
              profileName={displayProfileName}
              state={taxState}
              result={result}
              onUpdateProfile={handleUpdateProfile}
            />
          )}

          {activeTab === 'computation' && (
            <ComputationSheetModule
              profileName={displayProfileName}
              state={taxState}
              result={result}
              advanceTaxResult={advanceTaxResult}
              checklistDone={isReadOnlySandbox ? {} : activeProfile.checklistDone ?? {}}
              onToggleChecklistItem={handleToggleChecklistItem}
              isReadOnlySandbox={isReadOnlySandbox}
            />
          )}

          <GuidedStepBar activeTab={activeTab} onNavigate={setActiveTab} />
        </main>

        <IntelligenceDock
          result={result}
          onOpenComputation={handleOpenComputation}
          mobileSheetOpen={mobileSheetOpen}
          onSetMobileSheetOpen={setMobileSheetOpen}
        />
      </div>

      <MobileBottomNav activeTab={activeTab} onSelectTab={setActiveTab} />

      <ShareLinkModal
        open={shareModalOpen}
        onClose={() => setShareModalOpen(false)}
        profileName={displayProfileName}
        taxState={taxState}
      />

      <SandboxPinUnlockModal
        encryptedHash={pendingEncryptedHash}
        onUnlocked={(payload) => {
          setSandbox(payload);
          setPendingEncryptedHash(null);
        }}
        onCancel={handleExitSandbox}
      />

      <PrintableFamilyPacket profiles={vault.profiles} />

      <OfflineStatusToast />
    </div>
  );
}
