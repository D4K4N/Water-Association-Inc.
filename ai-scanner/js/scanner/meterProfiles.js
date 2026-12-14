/**
 * Dicklum Water Association, Inc. — Mechanical Water Meter Profiles
 * Configurable profiles supporting diverse meter brands, kL drum counts, polarity, and liter drum styles.
 */
(function (global) {
  'use strict';

  const RED_HANDLING_MODES = {
    EXCLUDE_RED: {
      id: 'EXCLUDE_RED',
      label: 'Black/White m³ only (Ignore Red)'
    },
    INCLUDE_RED_WHOLE: {
      id: 'INCLUDE_RED_WHOLE',
      label: 'Include Black + Red Digits'
    },
    BLACK_PLUS_RED_DECIMAL: {
      id: 'BLACK_PLUS_RED_DECIMAL',
      label: 'Black m³ + Red Decimal'
    },
    ALL_MONO_WHOLE: {
      id: 'ALL_MONO_WHOLE',
      label: 'All Monochrome Drums (No Red)'
    }
  };

  const METER_PROFILES = {
    AUTO_GUIDE_REGISTER: {
      id: 'AUTO_GUIDE_REGISTER',
      label: 'Auto Detect Display (Recommended)',
      klDigitCount: null, // Preserve detected digits without inventing leading zeros
      literDigitCount: null,
      polarity: 'AUTO',
      literStyle: 'AUTO'
    },
    ITRON_WHITE_ON_BLACK: {
      id: 'ITRON_WHITE_ON_BLACK',
      label: 'Itron / Sensus (White-on-Black)',
      klDigitCount: 5,
      literDigitCount: 3,
      polarity: 'WHITE_ON_BLACK',
      literStyle: 'SOLID_RED'
    },
    LINFLOW_BLACK_ON_WHITE: {
      id: 'LINFLOW_BLACK_ON_WHITE',
      label: 'Linflow / Standard (Black-on-White)',
      klDigitCount: null,
      literDigitCount: 3,
      polarity: 'BLACK_ON_WHITE',
      literStyle: 'RED_OR_SOLID_RED'
    },
    POLARITY_SPLIT_REGISTER: {
      id: 'POLARITY_SPLIT_REGISTER',
      label: 'Polarity-Split (White kL + Dark L)',
      klDigitCount: 4,
      literDigitCount: 2,
      polarity: 'BLACK_ON_WHITE',
      literStyle: 'WHITE_ON_BLACK'
    },
    MONO_ODOMETER_REGISTER: {
      id: 'MONO_ODOMETER_REGISTER',
      label: 'All Monochrome Odometer',
      klDigitCount: 5,
      literDigitCount: 0,
      polarity: 'BLACK_ON_WHITE',
      literStyle: 'NONE'
    }
  };

  function getMeterProfile(typeId) {
    return METER_PROFILES[typeId] || METER_PROFILES.AUTO_GUIDE_REGISTER;
  }

  function getRedHandlingMode(modeId) {
    return RED_HANDLING_MODES[modeId] || RED_HANDLING_MODES.EXCLUDE_RED;
  }

  const exported = {
    METER_PROFILES,
    RED_HANDLING_MODES,
    getMeterProfile,
    getRedHandlingMode
  };
  if (typeof window !== 'undefined') window.DicklumMeterProfiles = exported;
  if (typeof module !== 'undefined' && module.exports) module.exports = exported;
})(typeof window !== 'undefined' ? window : globalThis);
