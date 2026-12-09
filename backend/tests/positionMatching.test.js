// Unit tests for the Position Title History matching helpers.
// Run: node tests/positionMatching.test.js (from backend/)

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  analyzeTitle,
  normalizeItemNumber,
  stationMatches,
  titlesAlign,
} = require('../utils/positionMatching');

test('expands the HR abbreviations found in imported service records', () => {
  assert.ok(titlesAlign(analyzeTitle('Admin. Aide VI'), analyzeTitle('ADMINISTRATIVE AIDE VI, EO 366')));
  assert.ok(titlesAlign(analyzeTitle('Asst. Stat.'), analyzeTitle('ASSISTANT STATISTICIAN')));
  assert.ok(titlesAlign(analyzeTitle('TRO II'), analyzeTitle('TRANSPORTATION REGULATION OFFICER II')));
  assert.ok(titlesAlign(analyzeTitle('CEO II'), analyzeTitle('COMMUNICATIONS EQUIPMENT OPERATOR II')));
  assert.ok(titlesAlign(analyzeTitle('ADOF III'), analyzeTitle('ADMINISTRATIVE OFFICER III')));
  assert.ok(titlesAlign(analyzeTitle('AO I (Cashier I)'), analyzeTitle('ADMINISTRATIVE OFFICER I')));
  assert.ok(titlesAlign(analyzeTitle('SvTDO'), analyzeTitle('SUPERVISING TRANSPORTATION DEVELOPMENT OFFICER')));
  assert.ok(titlesAlign(analyzeTitle('Acctg. Clerk II'), analyzeTitle('ACCOUNTING CLERK II')));
});

test('requires the occupational level to match', () => {
  assert.equal(titlesAlign(analyzeTitle('Admin. Aide IV'), analyzeTitle('ADMINISTRATIVE AIDE VI')), false);
  assert.equal(titlesAlign(analyzeTitle('Accountant II'), analyzeTitle('ACCOUNTANT III')), false);
  assert.ok(titlesAlign(analyzeTitle('Admin. Aide 4'), analyzeTitle('ADMINISTRATIVE AIDE IV')));
});

test('does not treat a shorter title as the same title', () => {
  assert.equal(titlesAlign(analyzeTitle('Clerk II'), analyzeTitle('ACCOUNTING CLERK II')), false);
  assert.equal(titlesAlign(analyzeTitle('Officer I'), analyzeTitle('ADMINISTRATIVE OFFICER I')), false);
});

test('a station only supports a unit when they share a distinctive token', () => {
  const position = {
    unitName: 'Cordillera Administrative Region (DOTr - CAR)',
    operatingUnitName: null,
    placeName: null,
  };

  assert.equal(stationMatches(position, 'DOTr-CAR'), true);
  assert.equal(stationMatches(position, 'DOTC-CAR (RO)'), true);
  // "DOTr-CO" only shares the agency prefix, which never establishes a unit.
  assert.equal(stationMatches(position, 'DOTr-CO'), false);
  assert.equal(stationMatches(position, 'DOTr-LTO Benguet'), false);
  assert.equal(stationMatches(position, ''), false);
});

test('station matching finds district offices through the place name', () => {
  const position = {
    unitName: 'Land Transportation Office - Region I',
    operatingUnitName: 'Land Transportation Office',
    placeName: 'LTO BENGUET DISTRICT OFFICE',
  };

  assert.equal(stationMatches(position, 'DOTr-LTO Benguet'), true);
  assert.equal(stationMatches(position, 'LTO, DOTr-CAR'), false);
});

test('item number search ignores separators and case', () => {
  assert.equal(
    normalizeItemNumber('OSEC-DOTrB-12-3-2017'),
    normalizeItemNumber('osec dotrb 12 3 2017'),
  );
});
