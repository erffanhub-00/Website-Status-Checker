'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { hostnameOf, stateLabel, validateSites } = require('../assets/js/app.js');

test('validateSites keeps valid http and https entries', () => {
    const result = validateSites([
        { name: ' Example ', url: ' https://example.com/path ' },
        { name: 'Local', url: 'http://localhost:8080' }
    ]);
    assert.equal(result.error, null);
    assert.deepEqual(result.valid, [
        { name: 'Example', url: 'https://example.com/path' },
        { name: 'Local', url: 'http://localhost:8080' }
    ]);
    assert.deepEqual(result.skipped, []);
});

test('validateSites skips malformed entries without failing the list', () => {
    const result = validateSites([
        null,
        { name: '', url: 'https://example.com' },
        { name: 'Bad URL', url: 'not a url' },
        { name: 'FTP', url: 'ftp://example.com' },
        { name: 'Good', url: 'https://example.org' }
    ]);
    assert.equal(result.error, null);
    assert.deepEqual(result.valid, [{ name: 'Good', url: 'https://example.org' }]);
    assert.equal(result.skipped.length, 4);
});

test('validateSites rejects non-array data', () => {
    const result = validateSites({ name: 'Example', url: 'https://example.com' });
    assert.deepEqual(result.valid, []);
    assert.match(result.error, /آرایه/);
});

test('hostnameOf and stateLabel return display values', () => {
    assert.equal(hostnameOf('https://sub.example.com/path'), 'sub.example.com');
    assert.equal(hostnameOf('not a url'), 'not a url');
    assert.equal(stateLabel('reachable'), 'در دسترس');
    assert.equal(stateLabel('checking'), 'در حال بررسی…');
    assert.equal(stateLabel('unreachable'), 'در دسترس نیست');
});
