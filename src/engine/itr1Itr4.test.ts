import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DEMO_PERSONAS } from './presets';
import { calculateTaxes } from './taxEngine';
import {
  buildSignedAutofillPayload,
  computePayloadChecksum,
  normalizeItrFormCode,
  verifySignedPayload,
} from '../extension/autofillEngine';
import { buildExtensionPackageFiles } from '../extension/extensionPackager';
import { isReadonlyFormulaKey } from '../extension/itdSchemaRegistry';
import {
  BUSINESS_CODE_AD_OPTIONS,
  BUSINESS_CODE_ADA_OPTIONS,
  EMPLOYER_CATEGORY_OPTIONS,
  EXEMPT_INCOME_CATEGORY_OPTIONS,
  EXEMPT_INCOME_SUBCATEGORY_OPTIONS,
  LOAN_TAKEN_FROM_OPTIONS,
  OS_NATURE_OPTIONS,
  OWNED_LEASED_HIRED_OPTIONS,
  PROP_CO_OWNED_OPTIONS,
  PROPERTY_OWNER_OPTIONS,
  PROPERTY_USAGE_OPTIONS,
  SEC10_ALLOWANCE_OPTIONS,
  STATE_CODE_OPTIONS,
} from './itdPortalOptions';

function loadContentScriptHelpers(options?: { mockDoc?: any; activePayload?: any; hash?: string }) {
  const files = buildExtensionPackageFiles();
  const contentJs = String(files.find((f) => f.path.endsWith('contentScript.js'))!.content);
  const popupJs = String(files.find((f) => f.path.endsWith('popup.js'))!.content);
  // Syntax check
  new Function(popupJs);
  new Function(contentJs);

  const instrumented = 'return ' + contentJs.replace(
    /\n\s*loadTrace\(\);[\s\S]*\}\)\(\);?\s*$/,
    `\n  return {
      filterEntriesForSchedule,
      toCanonicalScheduleToken,
      resolveCardScheduleToken,
      buildDynamicScheduleMap,
      isPlaceholderCardTitle,
      cleanCardTitleText,
      findReturnSummaryCards,
      findBackButtonForSchedule,
      detectCurrentPage,
      isCardActiveInPayload,
      setActivePayload: function (p) { activePayload = p; },
      pickUniqueSelectOption,
      scoreControlMatch,
      checkSemanticTypeCompatibility,
      isSafeEditableControl,
      verifyReadbackValue,
      SUBFORM_ROUTE_MARKERS,
      defaultQueueState,
      normalizeQueueState,
    };\n})();`,
  );

  const hash = options?.hash ?? '#/fo-itr1-ay2026/gross_total_income';
  const mockWindow = {
    location: { href: `https://eportal.incometax.gov.in/${hash}`, hash, pathname: '/' },
    HTMLInputElement: class {},
    HTMLTextAreaElement: class {},
    addEventListener: () => {},
    getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1' }),
  };
  const mockDoc = options?.mockDoc ?? {
    body: { querySelectorAll: () => [], click: () => {} },
    documentElement: {},
    querySelector: () => null,
    querySelectorAll: () => [],
    getElementById: () => null,
    addEventListener: () => {},
  };
  const mockStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  const fn = new Function('window', 'document', 'sessionStorage', 'localStorage', 'chrome', 'MutationObserver', 'console', instrumented);
  const api = fn(mockWindow, mockDoc, mockStorage, mockStorage, undefined, undefined, console);
  if (options?.activePayload) api.setActivePayload(options.activePayload);
  return { api, contentJs, popupJs };
}

describe('AY 2026-27 ITR-1 & ITR-4 Zero-Hallucination Verification Suite', () => {
  it('parses popup.js and contentScript.js cleanly with zero syntax errors, zero innerHTML, zero window.location mutations', () => {
    const { contentJs, popupJs } = loadContentScriptHelpers();
    assert.ok(popupJs.length > 1000);
    assert.ok(contentJs.length > 10000);
    assert.equal(contentJs.includes('innerHTML'), false);
    assert.equal(/(window\.)?location\.(hash|href|pathname)\s*=/.test(contentJs), false);
    assert.ok(contentJs.includes("skipped_disabled_by_portal"));
    assert.ok(contentJs.includes("disabled-schedule-selection-item"));
    assert.ok(contentJs.includes("grayOn"));
    assert.ok(contentJs.includes("pendingSubformStack"));
    assert.ok(contentJs.includes("'back'"));
  });

  it('exposes exact verified AY 2026-27 dropdown counts with zero Aadhaar references', () => {
    assert.equal(SEC10_ALLOWANCE_OPTIONS.length, 11);
    assert.equal(PROPERTY_OWNER_OPTIONS.length, 4);
    assert.equal(PROP_CO_OWNED_OPTIONS.length, 2);
    assert.equal(PROPERTY_USAGE_OPTIONS.length, 3);
    assert.equal(LOAN_TAKEN_FROM_OPTIONS.length, 2);
    assert.equal(STATE_CODE_OPTIONS.length, 38);
    assert.equal(BUSINESS_CODE_ADA_OPTIONS.length, 38);
    assert.equal(BUSINESS_CODE_AD_OPTIONS.length, 29);
    assert.equal(OWNED_LEASED_HIRED_OPTIONS.length, 3);
    assert.equal(OS_NATURE_OPTIONS.length, 10);
    assert.equal(EXEMPT_INCOME_CATEGORY_OPTIONS.length, 8);
    assert.equal(EXEMPT_INCOME_SUBCATEGORY_OPTIONS.length, 38);
    assert.ok(EMPLOYER_CATEGORY_OPTIONS.includes('Others'));
  });

  it('builds valid checksummed TAX_CALC_ITD_BRIDGE_V1 payloads for all 4 DEMO_PERSONAS with AY 2026-27, zero disabled formula keys, and zero Aadhaar', () => {
    assert.equal(DEMO_PERSONAS.length, 4);
    for (const persona of DEMO_PERSONAS) {
      const result = calculateTaxes(persona.state);
      const payload = buildSignedAutofillPayload(persona.state, result, persona.label);
      assert.equal(verifySignedPayload(payload).ok, true, `Checksum failed for ${persona.id}`);
      assert.equal(payload.checksum, computePayloadChecksum(payload));
      assert.equal(payload.assessmentYear, '2026-27');

      const form = normalizeItrFormCode(result.itr.form);
      for (const entry of payload.entries ?? []) {
        assert.equal(
          isReadonlyFormulaKey(form, entry.fieldId),
          false,
          `Emitted disabled formula key ${entry.fieldId} on ${form} (${persona.id})`,
        );
        assert.equal(
          /aadhaar/i.test(entry.fieldId) || /aadhaar/i.test(entry.label),
          false,
          `Aadhaar field leaked into payload: ${entry.fieldId}`,
        );
      }
      const rawJson = JSON.stringify(payload);
      assert.equal(/aadhaar/i.test(rawJson), false, `Aadhaar string leaked in ${persona.id}`);
    }

    // Verify balanced ITR-4 DEI particulars (E17 === E25) on ITR-4 persona (index 3)
    const bp = DEMO_PERSONAS[3].state.business.businessParticulars!;
    const e17 = bp.ownCapital + bp.securedLoans + bp.unsecuredLoans + bp.advances + bp.sundryCreditors + bp.otherLiabilities;
    const e25 = bp.fixedAssets + bp.investments + bp.inventories + bp.sundryDebtors + bp.bankBalance + bp.cashInHand + bp.loansAndAdvances + bp.otherAssets;
    assert.equal(e17, e25, `DEI unbalanced on ${DEMO_PERSONAS[3].id}: E17=${e17}, E25=${e25}`);

    // Verify ITR-2 persona self-occupied HP 24(b) loss under Old Regime
    const p2Res = calculateTaxes(DEMO_PERSONAS[1].state);
    assert.equal(p2Res.itr.form, 'ITR-2');
    assert.equal(p2Res.oldRegime.housePropertyNet, -2_00_000);
  });

  it('filterEntriesForSchedule returns non-empty matches for gross_total_income, disclosure_exempt_income, ltcg112a, total_deductions, and tax_paid', () => {
    const { api } = loadContentScriptHelpers();

    const p1 = buildSignedAutofillPayload(DEMO_PERSONAS[0].state, calculateTaxes(DEMO_PERSONAS[0].state), 'P1');
    const p4 = buildSignedAutofillPayload(DEMO_PERSONAS[3].state, calculateTaxes(DEMO_PERSONAS[3].state), 'P4');

    assert.ok(api.filterEntriesForSchedule(p1.entries, 'gross_total_income').length > 0, 'P1 gross_total_income empty');
    assert.ok(api.filterEntriesForSchedule(p1.entries, 'total_deductions').length > 0, 'P1 total_deductions empty');
    assert.ok(api.filterEntriesForSchedule(p1.entries, 'tax_paid').length > 0, 'P1 tax_paid empty');
    assert.ok(api.filterEntriesForSchedule(p4.entries, 'gross_total_income').length > 0, 'P4 gross_total_income empty');
    assert.ok(api.filterEntriesForSchedule(p4.entries, 'disclosure_exempt_income').length > 0, 'P4 DEI empty');
    assert.ok(api.filterEntriesForSchedule(p4.entries, 'ltcg112a').length > 0, 'P4 ltcg112a empty');
    assert.ok(api.filterEntriesForSchedule(p4.entries, 'tax_paid').length > 0, 'P4 tax_paid empty');

    // Verify card title token resolution for AY 2026-27 ITR-1/ITR-4 cards
    const map4 = api.buildDynamicScheduleMap(p4);
    assert.equal(api.resolveCardScheduleToken('', 'Part A General - Personal Information', map4), 'partagen1');
    assert.equal(api.resolveCardScheduleToken('', 'Disclosure Exempt Income', map4), 'dei');
    assert.equal(api.resolveCardScheduleToken('', 'LTCG u/s 112A', map4), '112a');
    assert.equal(api.resolveCardScheduleToken('', 'Verify Your Tax Liability Details', map4), 'partbtti');
  });

  it('supports radio inputs, mat-select _select suffix matching, single-match token fallback, and fail-closed ambiguity', () => {
    const { api } = loadContentScriptHelpers();

    // Radio semantic + score match
    const radioMeta = {
      tag: 'INPUT',
      type: 'radio',
      id: 'Personal_Information.FilingStatus.TaxRegimeDetails.Form10IEAEarlierAYOldRegime.N',
      name: 'Personal_Information.FilingStatus.TaxRegimeDetails.Form10IEAEarlierAYOldRegime',
      value: 'N',
      formcontrolname: '',
      dataField: '',
      placeholder: '',
      associatedLabel: '',
      accessibleLabel: '',
    };
    const radioEntry = {
      fieldId: 'Personal_Information.FilingStatus.TaxRegimeDetails.Form10IEAEarlierAYOldRegime',
      value: 'N',
      fieldType: 'radio',
      label: 'Form 10-IEA Earlier AY',
    };
    assert.equal(api.checkSemanticTypeCompatibility(radioMeta, radioEntry).ok, true);
    assert.equal(api.scoreControlMatch(radioMeta, radioEntry).score, 100);
    assert.equal(api.verifyReadbackValue('N', 'N', 'radio').ok, true);
    assert.equal(api.verifyReadbackValue('N', '', 'radio').ok, false);

    // mat-select _select suffix match
    const selMeta = {
      tag: 'MAT-SELECT',
      type: '',
      id: 'Personal_Information.EmployerCategory_select',
      name: '',
      value: '',
      formcontrolname: '',
      dataField: '',
      placeholder: '',
      associatedLabel: '',
      accessibleLabel: '',
    };
    const selEntry = {
      fieldId: 'Personal_Information.EmployerCategory',
      value: 'Others',
      fieldType: 'select',
      label: 'Employer Category',
    };
    assert.equal(api.scoreControlMatch(selMeta, selEntry).score, 99);

    // Single-match token-contains fallback for uncaptured dropdowns
    const tdsCandidates = [
      { optText: '194a - interest other than securities', optVal: '194A' },
      { optText: '194j - professional or technical services', optVal: '194J' },
    ];
    assert.equal(api.pickUniqueSelectOption(tdsCandidates, '194j').match?.optVal, '194J');

    // Fail closed on ambiguous matches (>1 match)
    const ambigCandidates = [
      { optText: '194c - contractors', optVal: '194C_1' },
      { optText: '194c - sub contractors', optVal: '194C_2' },
    ];
    assert.equal(api.pickUniqueSelectOption(ambigCandidates, '194c').reason, 'rejected_ambiguous_select_option');

    // Queue state tracks 2-level pendingSubformStack
    const q = api.normalizeQueueState({ pendingSubformFill: { childKey: 'PropertyDetails.0' } });
    assert.equal(q.pendingSubformStack.length, 1);
    assert.equal(q.pendingSubformStack[0].childKey, 'PropertyDetails.0');
  });

  it('registers all 21 verified ITR-1/ITR-4 subform markers and enforces Branch B parent Confirm save-order guard', () => {
    const { api, contentJs } = loadContentScriptHelpers();
    const requiredMarkers = [
      'AllwncExemptUs10Dtls',
      'PropertyDetails.0',
      'ScheduleUs24BDtls',
      'OthersIncDtlsOthSrc',
      'Income_From_BP',
      'NatOfBus44AD',
      'NatOfBus44ADA',
      'NatOfBus44AE',
      'GoodsDtlsUs44AE',
      'FinanclPartclrOfBusiness',
      'TurnoverGrsRcptForGSTIN',
      'ExemptUs10Dtls',
      'Sec80CCD2',
      'TDSonSalary',
      'TDSonOthThanSal',
      'TDS3Details',
      'ScheduleTCS',
      'TaxPayment',
      'LTCG112A',
      'Income_From_Salary',
      'Income_From_HP',
    ];
    for (const marker of requiredMarkers) {
      assert.ok(api.SUBFORM_ROUTE_MARKERS.includes(marker), `Missing subform marker: ${marker}`);
    }
    assert.ok(
      contentJs.includes('const canConfirmParent =') && contentJs.includes('parentEntriesRemaining.length === 0'),
      'Branch B must guard parent Confirm behind empty stack, empty pending children, and zero remaining parent entries',
    );
  });

  it('discovers all 5 live AY 2026-27 ITR-1 Return Summary cards without stopping at ₹ 0 or bare PAN columns', () => {
    type MockNode = {
      tagName: string;
      classes: string[];
      innerText: string;
      textContent: string;
      children: MockNode[];
      parentElement: MockNode | null;
      disabled?: boolean;
      getBoundingClientRect: () => { width: number; height: number };
      getAttribute: (name: string) => string | null;
      matches: (sel: string) => boolean;
      closest: (sel: string) => MockNode | null;
      contains: (other: MockNode) => boolean;
      querySelector: (sel: string) => MockNode | null;
      querySelectorAll: (sel: string) => MockNode[];
    };

    const matchesSingle = (node: MockNode, sel: string): boolean => {
      const s = sel.trim();
      if (s.startsWith('.')) return node.classes.includes(s.slice(1));
      if (s.startsWith('[') && s.endsWith(']')) return false;
      return node.tagName.toLowerCase() === s.toLowerCase();
    };

    const makeNode = (
      tag: string,
      opts: { cls?: string; text?: string; children?: MockNode[] } = {},
    ): MockNode => {
      const children = opts.children ?? [];
      const classes = (opts.cls ?? '').split(/\s+/).filter(Boolean);
      const node: MockNode = {
        tagName: tag.toUpperCase(),
        classes,
        innerText: opts.text ?? '',
        textContent: opts.text ?? '',
        children,
        parentElement: null,
        getBoundingClientRect: () => ({ width: 100, height: 24 }),
        getAttribute: () => null,
        matches: (sel) => sel.split(',').some((part) => matchesSingle(node, part)),
        closest: (sel) => {
          let cur: MockNode | null = node;
          while (cur) {
            if (cur.matches(sel)) return cur;
            cur = cur.parentElement;
          }
          return null;
        },
        contains: (other) => {
          let cur: MockNode | null = other;
          while (cur) {
            if (cur === node) return true;
            cur = cur.parentElement;
          }
          return false;
        },
        querySelector: (sel) => node.querySelectorAll(sel)[0] ?? null,
        querySelectorAll: (sel) => {
          const out: MockNode[] = [];
          const walk = (n: MockNode) => {
            for (const c of n.children) {
              if (c.matches(sel)) out.push(c);
              walk(c);
            }
          };
          walk(node);
          return out;
        },
      };
      for (const c of children) c.parentElement = node;
      if (!opts.text && children.length > 0) {
        const joined = children.map((c) => c.innerText).filter(Boolean).join(' ');
        node.innerText = joined;
        node.textContent = joined;
      }
      return node;
    };

    const makeCard = (badge: string, title: string, desc: string, rightVal: string, actionText: string, extraCls = '') =>
      makeNode('div', {
        cls: `list-group-item brb cursor ${extraCls}`.trim(),
        children: [
          makeNode('div', { cls: 'badge', text: badge }),
          makeNode('div', {
            children: [
              makeNode('strong', { text: `${title} (Mandatory) Confirmed` }),
              makeNode('p', { text: desc }),
            ],
          }),
          // Right-hand summary column puts <strong>₹ 0</strong> / <strong>AIIPJ6450F</strong> directly above the trigger <p>.
          makeNode('div', {
            children: [
              makeNode('strong', { text: rightVal }),
              makeNode('p', { text: actionText }),
            ],
          }),
        ],
      });

    const summaryRoot = makeNode('fo-schedules-summary', {
      children: [
        makeCard('P Info', 'Personal Information', 'Details of personal information, contact details, and bank account details', 'AIIPJ6450F', 'Modify if required'),
        makeCard('GTI', 'Gross Total Income', 'Please verify your income sources as collected from various sources and proceed', '₹ 0', 'Modify if required'),
        makeCard('Tot', 'Total Deductions', 'Please verify your deduction details and proceed further', '₹ 0', 'Modify if required'),
        makeCard('TP', 'Tax Paid', 'Please verify details of taxes paid by you in the last financial year and proceed further', '₹ 0', 'Modify if required'),
        makeCard('Tax Liab', 'Verify your tax liability details', 'Please verify your tax liability details and proceed further', '₹ 0', 'Provide your confirmation'),
        makeCard('Locked', 'Locked Schedule', 'Disabled by portal', '₹ 0', 'Provide your confirmation', 'disabled-schedule-selection-item grayOn'),
      ],
    });

    const p1 = buildSignedAutofillPayload(DEMO_PERSONAS[0].state, calculateTaxes(DEMO_PERSONAS[0].state), 'P1');
    const mockDoc = {
      body: summaryRoot,
      documentElement: {},
      querySelector: (sel: string) => (sel === 'fo-schedules-summary' ? summaryRoot : summaryRoot.querySelector(sel)),
      querySelectorAll: (sel: string) => summaryRoot.querySelectorAll(sel),
      getElementById: () => null,
      addEventListener: () => {},
    };
    const { api } = loadContentScriptHelpers({ mockDoc, activePayload: p1 });

    // Placeholder filter regexes must survive template literal escaping
    assert.equal(api.isPlaceholderCardTitle('₹ 0'), true);
    assert.equal(api.isPlaceholderCardTitle('₹ 40,008'), true);
    assert.equal(api.isPlaceholderCardTitle('Rs. 1,250.50'), true);
    assert.equal(api.isPlaceholderCardTitle('$0'), true);
    assert.equal(api.isPlaceholderCardTitle('AIIPJ6450F'), true);
    assert.equal(api.isPlaceholderCardTitle('Gross Total Income'), false);
    assert.equal(api.isPlaceholderCardTitle('Personal Information'), false);
    assert.equal(api.cleanCardTitleText('Gross Total Income (Mandatory) Confirmed'), 'gross total income');

    const cards = api.findReturnSummaryCards();
    assert.equal(cards.length, 5, 'Should discover 5 enabled cards and skip the disabled-schedule-selection-item card');
    assert.deepEqual(
      cards.map((c: any) => c.scheduleToken),
      ['partagen1', 'grosstotalincome', 'via', 'taxpaid', 'partbtti'],
    );
    assert.equal(new Set(cards.map((c: any) => c.cardKey)).size, 5, 'All 5 cardKeys must be unique');
    for (const c of cards) {
      assert.equal(api.isPlaceholderCardTitle(c.title), false, `Card title must not be placeholder: ${c.title}`);
    }
    assert.deepEqual(
      cards.map((c: any) => api.isCardActiveInPayload(c, p1)),
      [true, true, true, true, false],
    );
  });

  it('never clicks Back on Return Summary or dashboard routes and excludes dashboard/fileIncomeTaxReturn from schedule detection', () => {
    const backBtn = {
      tagName: 'BUTTON',
      id: '',
      innerText: 'Back',
      textContent: 'Back',
      disabled: false,
      getBoundingClientRect: () => ({ width: 80, height: 32 }),
      getAttribute: () => null,
      closest: () => null,
    };
    const makeDoc = () => ({
      body: { querySelectorAll: () => [], click: () => {} },
      documentElement: {},
      querySelector: () => null,
      querySelectorAll: (sel: string) => (sel.includes('button') ? [backBtn] : []),
      getElementById: () => null,
      addEventListener: () => {},
    });

    const summaryEnv = loadContentScriptHelpers({
      mockDoc: makeDoc(),
      hash: '#/foreturns-ay26/fo-itr1-ay2026/fo-schedules-summary',
    });
    assert.equal(summaryEnv.api.detectCurrentPage().isReturnSummary, true);
    assert.equal(summaryEnv.api.findBackButtonForSchedule('Personal_Information'), null);

    const dashEnv = loadContentScriptHelpers({
      mockDoc: makeDoc(),
      hash: '#/dashboard/fileIncomeTaxReturn',
    });
    const dashPage = dashEnv.api.detectCurrentPage();
    assert.equal(dashPage.isReturnSummary, false);
    assert.equal(dashPage.activeScheduleKey, null);
    assert.equal(dashEnv.api.findBackButtonForSchedule('Personal_Information'), null);

    // Canonical token symmetry between saved scheduleKey and Return Summary card token
    assert.equal(summaryEnv.api.toCanonicalScheduleToken('Personal_Information'), 'partagen1');
    assert.equal(summaryEnv.api.toCanonicalScheduleToken('gross_total_income'), 'grosstotalincome');
    assert.equal(summaryEnv.api.toCanonicalScheduleToken('total_deductions'), 'via');
    assert.equal(summaryEnv.api.toCanonicalScheduleToken('tax_paid'), 'taxpaid');
    assert.equal(summaryEnv.api.toCanonicalScheduleToken('total_tax_liability'), 'partbtti');

    // Return-to-summary confirmation verification & outside-return guard hooks must exist
    assert.ok(summaryEnv.contentJs.includes("returned_to_summary_confirmed"));
    assert.ok(summaryEnv.contentJs.includes("autopilot_paused_outside_return"));
  });
});
