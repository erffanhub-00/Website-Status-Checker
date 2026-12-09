'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const {
    hostnameOf, isPrivateHostname, mapWithConcurrency, readLimitedText,
    stateLabel, validateSites,
    MAX_SITES, MAX_NAME_LENGTH, MAX_URL_LENGTH, MAX_CONCURRENT_CHECKS
} = require('../assets/js/app.js');

test('validateSites keeps valid http and https entries', () => {
    const result = validateSites([
        { name: ' Example ', url: ' https://example.com/path ' },
        { name: 'Plain HTTP', url: 'http://example.net:8080' }
    ]);
    assert.equal(result.error, null);
    assert.deepEqual(result.valid, [
        { name: 'Example', url: 'https://example.com/path' },
        { name: 'Plain HTTP', url: 'http://example.net:8080' }
    ]);
    assert.deepEqual(result.skipped, []);
});

test('validateSites rejects credential URLs', () => {
    const result = validateSites([
        { name: 'User', url: 'https://user@example.com/' },
        { name: 'Pass', url: 'https://user:secret@example.com/' },
        { name: 'Good', url: 'https://example.com/' }
    ]);
    assert.deepEqual(result.valid, [{ name: 'Good', url: 'https://example.com/' }]);
    assert.equal(result.skipped.length, 2);
});

test('validateSites rejects loopback/private/link-local targets', () => {
    const blocked = [
        'http://localhost:8080', 'http://app.localhost', 'http://printer.local',
        'http://127.0.0.1', 'http://127.5.0.9', 'http://0x7f000001',
        'http://2130706433', 'http://10.0.0.5', 'http://172.16.0.1',
        'http://172.31.255.1', 'http://192.168.1.1', 'http://169.254.169.254',
        'http://100.64.0.1', 'http://0.0.0.0', 'http://224.0.0.1',
        'http://[::1]', 'http://[::]', 'http://[fe80::1]', 'http://[fd00::1]',
        'http://[::ffff:127.0.0.1]', 'http://[64:ff9b::a9fe:a9fe]'
    ];
    const result = validateSites(blocked.map((url, i) => ({ name: 'B' + i, url })));
    assert.deepEqual(result.valid, []);
    assert.equal(result.skipped.length, blocked.length);
});

test('validateSites keeps public IP literals and hostnames', () => {
    const ok = [
        'https://8.8.8.8', 'https://1.1.1.1', 'http://172.32.0.1',
        'http://192.169.0.1', 'https://[2606:4700:4700::1111]',
        'https://[::ffff:8.8.8.8]', 'https://sub.example.co.uk'
    ];
    const result = validateSites(ok.map((url, i) => ({ name: 'OK' + i, url })));
    assert.equal(result.valid.length, ok.length);
    assert.deepEqual(result.skipped, []);
    assert.equal(isPrivateHostname('example.com'), false);
    assert.equal(isPrivateHostname('LOCALHOST.'), true);
});

test('validateSites caps entries and name/URL length', () => {
    const many = Array.from({ length: MAX_SITES + 5 }, (_, i) => ({
        name: 'S' + i, url: 'https://example' + i + '.com'
    }));
    const capped = validateSites(many);
    assert.equal(capped.valid.length, MAX_SITES);
    assert.equal(capped.skipped.length, 5);

    const long = validateSites([
        { name: 'x'.repeat(MAX_NAME_LENGTH + 1), url: 'https://example.com' },
        { name: 'Long URL', url: 'https://example.com/' + 'a'.repeat(MAX_URL_LENGTH) },
        { name: 'x'.repeat(MAX_NAME_LENGTH), url: 'https://example.org' }
    ]);
    assert.equal(long.valid.length, 1);
    assert.equal(long.skipped.length, 2);
});

test('validateSites dedupes by normalised URL', () => {
    const result = validateSites([
        { name: 'A', url: 'https://example.com' },
        { name: 'B', url: 'https://EXAMPLE.com:443/' },
        { name: 'C', url: 'https://example.com/other' }
    ]);
    assert.deepEqual(result.valid.map(s => s.name), ['A', 'C']);
    assert.equal(result.skipped.length, 1);
});

test('mapWithConcurrency limits in-flight work', async () => {
    let inFlight = 0;
    let peak = 0;
    const items = Array.from({ length: 25 }, (_, i) => i);
    const results = await mapWithConcurrency(items, MAX_CONCURRENT_CHECKS, async (n) => {
        inFlight++;
        peak = Math.max(peak, inFlight);
        await new Promise(resolve => setTimeout(resolve, 5));
        inFlight--;
        return n * 2;
    });
    assert.ok(peak <= MAX_CONCURRENT_CHECKS, 'peak ' + peak);
    assert.ok(peak > 1, 'should still run in parallel');
    assert.deepEqual(results, items.map(n => n * 2));
});

test('readLimitedText enforces the size cap', async () => {
    assert.equal(await readLimitedText(new Response('[]'), 1024), '[]');
    // Declared Content-Length over the cap.
    await assert.rejects(
        readLimitedText(new Response('x'.repeat(2048)), 1024), /بزرگ/);
    // Streamed body over the cap with no trustworthy length.
    const stream = new ReadableStream({
        start(controller) {
            controller.enqueue(new TextEncoder().encode('x'.repeat(600)));
            controller.enqueue(new TextEncoder().encode('x'.repeat(600)));
            controller.close();
        }
    });
    await assert.rejects(
        readLimitedText(new Response(stream), 1024), /بزرگ/);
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
