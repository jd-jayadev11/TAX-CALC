import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  classifyDeviceClass,
  computeAdaptiveFieldMinWidth,
  computeAdaptiveKpiMinWidth,
  computeAdaptiveRootConfig,
  computeAdaptiveRootFontSize,
  computeDensityMode,
  getDeviceErgonomicsKey,
  resolveDeviceErgonomics,
} from './useAdaptiveDeviceEngine';

describe('useAdaptiveDeviceEngine pure layout telemetry helpers', () => {
  it('classifies phone, tablet, compact-laptop, and desktop accurately', () => {
    assert.equal(classifyDeviceClass(390), 'phone');
    assert.equal(classifyDeviceClass(639), 'phone');
    assert.equal(classifyDeviceClass(640), 'tablet');
    assert.equal(classifyDeviceClass(1023), 'tablet');
    assert.equal(classifyDeviceClass(1024), 'compact-laptop');
    assert.equal(classifyDeviceClass(1280), 'compact-laptop');
    assert.equal(classifyDeviceClass(1399), 'compact-laptop');
    assert.equal(classifyDeviceClass(1400), 'desktop');
    assert.equal(classifyDeviceClass(1536), 'desktop');
  });

  it('keys learned ergonomics independently by device class and pointer type', () => {
    assert.equal(getDeviceErgonomicsKey('compact-laptop', false), 'compact-laptop:pointer');
    assert.equal(getDeviceErgonomicsKey('tablet', true), 'tablet:touch');
    assert.equal(getDeviceErgonomicsKey('desktop', false), 'desktop:pointer');
  });

  it('computes continuous root font-size, density mode, field min-width, and KPI min-width', () => {
    assert.equal(computeAdaptiveRootFontSize(390, 844, 'phone'), '14.5px');
    assert.equal(computeAdaptiveRootFontSize(1280, 720, 'compact-laptop'), '14.5px');
    assert.equal(computeAdaptiveRootFontSize(820, 1024, 'tablet'), '15.25px');
    assert.equal(computeAdaptiveRootFontSize(1280, 800, 'compact-laptop'), '15.75px');
    assert.equal(computeAdaptiveRootFontSize(1440, 900, 'desktop'), '15.75px');
    assert.equal(computeAdaptiveRootFontSize(1920, 1080, 'desktop'), '16.5px');

    assert.equal(computeDensityMode(true, 900), 'compact');
    assert.equal(computeDensityMode(false, 679), 'compact');
    assert.equal(computeDensityMode(false, 680), 'comfortable');

    assert.equal(computeAdaptiveFieldMinWidth(519), '100%');
    assert.equal(computeAdaptiveFieldMinWidth(520), '245px');
    assert.equal(computeAdaptiveFieldMinWidth(859), '245px');
    assert.equal(computeAdaptiveFieldMinWidth(860), '270px');

    assert.equal(computeAdaptiveKpiMinWidth(459), '145px');
    assert.equal(computeAdaptiveKpiMinWidth(460), '175px');
  });

  it('auto-collapses compact-laptop when paneWidth < 640 and respects user override without oscillating', () => {
    const narrowLaptop = {
      deviceClass: 'compact-laptop' as const,
      isTouchPrimary: false,
      isShortViewport: true,
      viewportWidth: 1280,
      viewportHeight: 800,
      paneWidth: 540,
      effectiveZoom: 100,
    };
    const widenedLaptop = { ...narrowLaptop, paneWidth: 740 };

    assert.equal(resolveDeviceErgonomics(narrowLaptop, undefined).preferredSidebarCollapsed, true);
    assert.equal(
      resolveDeviceErgonomics(widenedLaptop, {
        preferredSidebarCollapsed: true,
        densityMode: 'compact',
        userOverridden: false,
        updatedAt: '2026-12-29T00:00:00.000Z',
      }).preferredSidebarCollapsed,
      true,
    );
    assert.equal(
      resolveDeviceErgonomics(narrowLaptop, {
        preferredSidebarCollapsed: false,
        densityMode: 'compact',
        userOverridden: true,
        updatedAt: '2026-12-29T00:00:00.000Z',
      }).preferredSidebarCollapsed,
      false,
    );
  });

  it('generates exact data-* attributes, rootFontSize, and --adaptive-* CSS custom properties', () => {
    const touchTablet = computeAdaptiveRootConfig(
      {
        deviceClass: 'tablet',
        isTouchPrimary: true,
        isShortViewport: false,
        viewportWidth: 820,
        viewportHeight: 1180,
        paneWidth: 700,
        effectiveZoom: 200,
      },
      { preferredSidebarCollapsed: false, densityMode: 'comfortable' },
    );
    assert.equal(touchTablet.rootFontSize, '15.25px');
    assert.deepEqual(touchTablet.attributes, {
      'data-device-class': 'tablet',
      'data-pointer': 'coarse',
      'data-density': 'comfortable',
    });
    assert.deepEqual(touchTablet.cssVars, {
      '--adaptive-root-font-size': '15.25px',
      '--live-pane-width': '700px',
      '--adaptive-card-pad': 'clamp(0.875rem, 1.8cqi, 1.5rem)',
      '--adaptive-section-gap': 'clamp(0.875rem, 2cqi, 1.5rem)',
      '--adaptive-grid-gap': '1rem',
      '--adaptive-input-h': '2.75rem',
      '--adaptive-control-min-h': '44px',
      '--adaptive-field-min-w': '245px',
      '--adaptive-kpi-min-w': '175px',
    });

    const compactLaptop = computeAdaptiveRootConfig(
      {
        deviceClass: 'compact-laptop',
        isTouchPrimary: false,
        isShortViewport: true,
        viewportWidth: 1280,
        viewportHeight: 720,
        paneWidth: 500,
        effectiveZoom: 100,
      },
      { preferredSidebarCollapsed: true, densityMode: 'compact' },
    );
    assert.equal(compactLaptop.rootFontSize, '14.5px');
    assert.equal(compactLaptop.attributes['data-pointer'], 'fine');
    assert.equal(compactLaptop.attributes['data-density'], 'compact');
    assert.equal(compactLaptop.cssVars['--adaptive-input-h'], '2.45rem');
    assert.equal(compactLaptop.cssVars['--adaptive-field-min-w'], '100%');
    assert.equal(compactLaptop.cssVars['--adaptive-kpi-min-w'], '175px');
  });
});
