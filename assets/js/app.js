'use strict';

(function () {
    var JSON_URL = 'sites.json';
    var CHECK_INTERVAL = 30000;
    var TIMEOUT = 3000;
    // Bounds for sites.json so a bad/compromised list cannot make every
    // visitor's browser probe an unbounded set of URLs (audit C11/C12).
    var MAX_SITES = 100;
    var MAX_NAME_LENGTH = 100;
    var MAX_URL_LENGTH = 2048;
    var MAX_SITES_JSON_BYTES = 512 * 1024;
    var MAX_CONCURRENT_CHECKS = 6;

    var sites = [];
    var skipped = [];
    var statusCache = {};
    var isChecking = false;

    // Small helper: build an element with an optional class and text.
    function el(tag, className, text) {
        var node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined && text !== null) node.textContent = text;
        return node;
    }

    function hostnameOf(url) {
        try {
            return new URL(url).hostname;
        } catch (e) {
            return url;
        }
    }

    // Non-global IPv4 ranges: loopback, private, link-local, CGNAT,
    // documentation/benchmarking, multicast and reserved space. Visitor
    // browsers must never be made to probe these (audit C11). The URL
    // parser already normalises obfuscated forms (0x7f000001, 2130706433,
    // 0177.0.0.1) to dotted decimal, so a plain range check is enough.
    function isNonGlobalIPv4(octets) {
        var a = octets[0], b = octets[1], c = octets[2];
        return a === 0 ||                        // 0.0.0.0/8 "this host"
            a === 10 ||                          // private
            a === 127 ||                         // loopback
            (a === 100 && b >= 64 && b <= 127) || // 100.64.0.0/10 CGNAT
            (a === 169 && b === 254) ||          // link-local (incl. cloud metadata)
            (a === 172 && b >= 16 && b <= 31) || // private
            (a === 192 && b === 0) ||            // 192.0.0.0/24 special registry
            (a === 192 && b === 88 && c === 99) || // deprecated 6to4 relay
            (a === 192 && b === 168) ||          // private
            (a === 198 && (b === 18 || b === 19)) || // benchmarking
            (a === 198 && b === 51 && c === 100) || // TEST-NET-2
            (a === 203 && b === 0 && c === 113) || // TEST-NET-3
            a >= 224;                            // multicast + reserved + broadcast
    }

    function parseIPv4(host) {
        var parts = host.split('.');
        if (parts.length !== 4) return null;
        var octets = [];
        for (var i = 0; i < 4; i++) {
            if (!/^\d{1,3}$/.test(parts[i])) return null;
            var n = Number(parts[i]);
            if (n > 255) return null;
            octets.push(n);
        }
        return octets;
    }

    // Expand an IPv6 literal (without brackets) to eight 16-bit groups,
    // or return null. Handles '::' compression and an embedded IPv4 tail.
    function parseIPv6(host) {
        var embedded = null;
        var lastColon = host.lastIndexOf(':');
        if (lastColon !== -1 && host.indexOf('.') !== -1) {
            embedded = parseIPv4(host.slice(lastColon + 1));
            if (!embedded) return null;
            host = host.slice(0, lastColon + 1) +
                ((embedded[0] << 8) | embedded[1]).toString(16) + ':' +
                ((embedded[2] << 8) | embedded[3]).toString(16);
        }
        var halves = host.split('::');
        if (halves.length > 2) return null;
        function groups(text) {
            if (text === '') return [];
            var parts = text.split(':');
            var out = [];
            for (var i = 0; i < parts.length; i++) {
                if (!/^[0-9a-f]{1,4}$/.test(parts[i])) return null;
                out.push(parseInt(parts[i], 16));
            }
            return out;
        }
        var left = groups(halves[0]);
        var right = halves.length === 2 ? groups(halves[1]) : [];
        if (!left || !right) return null;
        if (halves.length === 1) return left.length === 8 ? left : null;
        if (left.length + right.length > 7) return null;
        var zeros = [];
        while (left.length + zeros.length + right.length < 8) zeros.push(0);
        return left.concat(zeros, right);
    }

    function isNonGlobalIPv6(g) {
        var allZeroExceptLast = g.slice(0, 7).every(function (n) { return n === 0; });
        if (allZeroExceptLast && (g[7] === 0 || g[7] === 1)) return true; // ::, ::1
        if ((g[0] & 0xfe00) === 0xfc00) return true;  // fc00::/7 unique-local
        if ((g[0] & 0xffc0) === 0xfe80) return true;  // fe80::/10 link-local
        if ((g[0] & 0xff00) === 0xff00) return true;  // ff00::/8 multicast
        if (g[0] === 0x2001 && g[1] === 0x0db8) return true; // documentation
        // IPv4-mapped ::ffff:a.b.c.d and NAT64 64:ff9b::a.b.c.d embed an
        // IPv4 address; apply the IPv4 rules to the embedded address.
        var mapped = g.slice(0, 5).every(function (n) { return n === 0; }) && g[5] === 0xffff;
        var nat64 = g[0] === 0x0064 && g[1] === 0xff9b &&
            g.slice(2, 6).every(function (n) { return n === 0; });
        if (mapped || nat64) {
            return isNonGlobalIPv4([g[6] >> 8, g[6] & 0xff, g[7] >> 8, g[7] & 0xff]);
        }
        return false;
    }

    // True for localhost / *.localhost / *.local and non-global IP literals.
    // A public hostname that resolves to a private address (DNS rebinding)
    // cannot be detected from a static page; that residual is documented.
    function isPrivateHostname(hostname) {
        var host = String(hostname || '').toLowerCase().replace(/\.$/, '');
        if (host === 'localhost' || host.slice(-10) === '.localhost' ||
                host.slice(-6) === '.local') {
            return true;
        }
        if (host.charAt(0) === '[' && host.charAt(host.length - 1) === ']') {
            var groups = parseIPv6(host.slice(1, -1));
            return groups ? isNonGlobalIPv6(groups) : true; // fail closed
        }
        var octets = parseIPv4(host);
        return octets ? isNonGlobalIPv4(octets) : false;
    }

    // Validate the parsed sites.json content. Returns
    // { valid: [...], skipped: [{ index, reason }], error: string|null }.
    // Bad entries are skipped, never fatal.
    function validateSites(data) {
        var valid = [];
        var skippedEntries = [];
        if (!Array.isArray(data)) {
            return { valid: valid, skipped: skippedEntries, error: 'ساختار sites.json باید یک آرایه باشد' };
        }
        var seen = {};
        data.forEach(function (entry, index) {
            function skip(reason) {
                skippedEntries.push({ index: index, reason: reason });
            }
            if (valid.length >= MAX_SITES) {
                skip('بیش از سقف ' + MAX_SITES + ' سایت');
                return;
            }
            if (!entry || typeof entry !== 'object') {
                skip('ورودی معتبر نیست');
                return;
            }
            var name = typeof entry.name === 'string' ? entry.name.trim() : '';
            var url = typeof entry.url === 'string' ? entry.url.trim() : '';
            if (!name) {
                skip('نام خالی است');
                return;
            }
            if (name.length > MAX_NAME_LENGTH) {
                skip('نام بیش از حد طولانی است');
                return;
            }
            if (!url || url.length > MAX_URL_LENGTH) {
                skip('آدرس خالی یا بیش از حد طولانی است');
                return;
            }
            var parsed;
            try {
                parsed = new URL(url);
            } catch (e) {
                skip('آدرس معتبر نیست: ' + url);
                return;
            }
            if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
                skip('فقط آدرس http یا https مجاز است: ' + url);
                return;
            }
            if (parsed.username || parsed.password) {
                skip('آدرس دارای نام کاربری یا رمز مجاز نیست');
                return;
            }
            if (isPrivateHostname(parsed.hostname)) {
                skip('آدرس محلی یا خصوصی مجاز نیست: ' + parsed.hostname);
                return;
            }
            // Dedupe on the normalised URL so case/default-port variants of
            // the same target are probed (and cached) only once.
            if (seen[parsed.href]) {
                skip('آدرس تکراری است: ' + parsed.href);
                return;
            }
            seen[parsed.href] = true;
            valid.push({ name: name, url: url });
        });
        return { valid: valid, skipped: skippedEntries, error: null };
    }

    // Read a response body as text, aborting once it exceeds maxBytes so an
    // oversized sites.json cannot exhaust memory (audit C12). Honours a
    // declared Content-Length up front and streams when possible, so a
    // missing/lying header does not bypass the cap.
    function readLimitedText(response, maxBytes) {
        var declared = Number(response.headers && response.headers.get('content-length'));
        if (declared > maxBytes) {
            return Promise.reject(new Error('فایل sites.json بیش از حد بزرگ است'));
        }
        if (!response.body || typeof response.body.getReader !== 'function') {
            return response.text().then(function (text) {
                if (text.length > maxBytes) {
                    throw new Error('فایل sites.json بیش از حد بزرگ است');
                }
                return text;
            });
        }
        var reader = response.body.getReader();
        var decoder = new TextDecoder();
        var chunks = [];
        var total = 0;
        function pump() {
            return reader.read().then(function (result) {
                if (result.done) {
                    chunks.push(decoder.decode());
                    return chunks.join('');
                }
                total += result.value.byteLength;
                if (total > maxBytes) {
                    return reader.cancel().then(function () {
                        throw new Error('فایل sites.json بیش از حد بزرگ است');
                    });
                }
                chunks.push(decoder.decode(result.value, { stream: true }));
                return pump();
            });
        }
        return pump();
    }

    // Run fn over items with at most `limit` in flight at once.
    function mapWithConcurrency(items, limit, fn) {
        var results = new Array(items.length);
        var next = 0;
        function worker() {
            if (next >= items.length) return Promise.resolve();
            var index = next++;
            return Promise.resolve()
                .then(function () { return fn(items[index], index); })
                .then(function (value) { results[index] = value; })
                .then(worker);
        }
        var workers = [];
        for (var i = 0; i < Math.min(limit, items.length); i++) workers.push(worker());
        return Promise.all(workers).then(function () { return results; });
    }

    function loadSites() {
        return fetch(JSON_URL + '?t=' + Date.now(), { referrerPolicy: 'no-referrer' })
            .then(function (response) {
                if (!response.ok) {
                    throw new Error('فایل sites.json پیدا نشد (کد ' + response.status + ')');
                }
                return readLimitedText(response, MAX_SITES_JSON_BYTES);
            })
            .then(function (text) {
                try {
                    return JSON.parse(text);
                } catch (e) {
                    throw new Error('فایل sites.json معتبر نیست');
                }
            })
            .then(function (data) {
                var result = validateSites(data);
                if (result.error) throw new Error(result.error);
                sites = result.valid;
                skipped = result.skipped;
                if (!sites.length) {
                    throw new Error('هیچ سایت معتبری در sites.json نیست');
                }
                renderSkippedWarning();
                return checkAllSites();
            })
            .catch(function (error) {
                console.error('loadSites failed:', error);
                showError(error && error.message ? error.message : 'خطای نامشخص');
            });
    }

    function renderSkippedWarning() {
        var box = document.getElementById('skippedWarning');
        if (!skipped.length) {
            box.hidden = true;
            box.textContent = '';
            return;
        }
        box.hidden = false;
        box.textContent = skipped.length + ' ورودی نامعتبر در sites.json نادیده گرفته شد. جزئیات در کنسول مرورگر است.';
        skipped.forEach(function (entry) {
            console.warn('sites.json: skipped entry', entry.index, '-', entry.reason);
        });
    }

    function showError(message) {
        var container = document.getElementById('sitesList');
        container.replaceChildren();
        var box = el('div', 'error-box');
        box.append(el('div', 'error-title', 'خطا در بارگذاری'));
        box.append(el('div', 'error-message', message));
        container.append(box);
        var overall = document.getElementById('overallStatus');
        overall.classList.remove('checking', 'all-online', 'all-offline', 'partial');
        overall.classList.add('all-offline');
        overall.querySelector('.status-icon').className = 'status-icon offline';
        overall.querySelector('.status-badge').textContent = 'خطا در بارگذاری لیست سایت‌ها';
    }

    function refreshAll() {
        if (isChecking) return Promise.resolve();
        var btn = document.getElementById('refreshBtn');
        btn.classList.add('loading');
        btn.disabled = true;
        statusCache = {};
        return checkAllSites().finally(function () {
            btn.classList.remove('loading');
            btn.disabled = false;
        });
    }

    function checkAllSites() {
        if (!sites.length) return loadSites();
        isChecking = true;
        renderSites();
        updateOverallStatus();
        updateLastUpdate();
        return mapWithConcurrency(sites, MAX_CONCURRENT_CHECKS, function (site) {
            return checkSite(site).then(function () {
                renderSites();
                updateOverallStatus();
            });
        }).then(function () {
            renderSites();
            updateOverallStatus();
            updateLastUpdate();
        }).finally(function () {
            isChecking = false;
        });
    }

    // A static page cannot read the real HTTP status of a cross-origin site:
    // fetch with mode 'no-cors' returns an opaque response. A response at the
    // network level (even 404/500) therefore means "reachable", not "OK".
    // That limitation is stated in the README and in the page footer.
    function checkSite(site) {
        var key = site.url;
        var controller = new AbortController();
        var timeoutId = setTimeout(function () { controller.abort(); }, TIMEOUT);
        var startTime = performance.now();
        return fetch(site.url, {
            method: 'HEAD',
            mode: 'no-cors',
            signal: controller.signal,
            referrerPolicy: 'no-referrer',
            cache: 'no-cache'
        }).then(function () {
            statusCache[key] = {
                status: 'reachable',
                responseTime: Math.round(performance.now() - startTime),
                timestamp: Date.now()
            };
        }).catch(function () {
            statusCache[key] = {
                status: 'unreachable',
                responseTime: null,
                timestamp: Date.now()
            };
        }).finally(function () {
            clearTimeout(timeoutId);
        });
    }

    function stateOf(site) {
        var data = statusCache[site.url];
        if (data) return data.status;
        return isChecking ? 'checking' : 'unreachable';
    }

    function stateLabel(state) {
        if (state === 'reachable') return 'در دسترس';
        if (state === 'checking') return 'در حال بررسی…';
        return 'در دسترس نیست';
    }

    function renderSites() {
        var container = document.getElementById('sitesList');
        if (!sites.length) return;
        container.replaceChildren();
        sites.forEach(function (site) {
            var data = statusCache[site.url];
            var state = stateOf(site);
            var responseTime = data ? data.responseTime : null;

            var card = el('div', 'site-card ' + state);
            var info = el('div', 'info');
            info.append(el('span', 'name', site.name));
            info.append(el('span', 'url', hostnameOf(site.url)));
            if (responseTime !== null) {
                var time = el('span', 'response-time', responseTime + 'ms');
                if (responseTime > 2000) time.style.color = '#ef4444';
                else if (responseTime > 1000) time.style.color = '#f59e0b';
                info.append(time);
            } else if (state === 'checking') {
                info.append(el('span', 'response-time checking', 'در حال بررسی…'));
            } else {
                info.append(el('span', 'response-time offline', 'نامشخص'));
            }
            card.append(info);

            var status = el('div', 'status');
            status.append(el('span', 'status-dot ' + state));
            status.append(el('span', 'status-text ' + state, stateLabel(state)));
            card.append(status);

            container.append(card);
        });
    }

    function updateOverallStatus() {
        if (!sites.length) return;
        var total = sites.length;
        var reachable = 0;
        var checked = 0;
        var totalTime = 0;
        var timeCount = 0;
        sites.forEach(function (site) {
            var data = statusCache[site.url];
            if (!data) return;
            checked++;
            if (data.status === 'reachable') {
                reachable++;
                if (data.responseTime !== null) {
                    totalTime += data.responseTime;
                    timeCount++;
                }
            }
        });

        var container = document.getElementById('overallStatus');
        var icon = container.querySelector('.status-icon');
        var badge = container.querySelector('.status-badge');
        container.classList.remove('checking', 'all-online', 'all-offline', 'partial');

        var avgTime = '';
        if (timeCount > 0) {
            avgTime = ' | میانگین: ' + Math.round(totalTime / timeCount) + 'ms';
        }

        if (isChecking && checked < total) {
            icon.className = 'status-icon checking';
            badge.textContent = 'در حال بررسی…';
            container.classList.add('checking');
        } else if (reachable === total) {
            icon.className = 'status-icon online';
            badge.textContent = 'همه سرویس‌ها در دسترس' + avgTime;
            container.classList.add('all-online');
        } else if (reachable === 0) {
            icon.className = 'status-icon offline';
            badge.textContent = 'همه سرویس‌ها در دسترس نیستند';
            container.classList.add('all-offline');
        } else {
            icon.className = 'status-icon partial';
            badge.textContent = reachable + ' از ' + total + ' سرویس در دسترس' + avgTime;
            container.classList.add('partial');
        }
    }

    function updateLastUpdate() {
        var timeString = new Date().toLocaleString('fa-IR', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit'
        });
        document.getElementById('lastUpdate').textContent = 'آخرین بروزرسانی: ' + timeString;
    }

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = {
            hostnameOf: hostnameOf,
            isPrivateHostname: isPrivateHostname,
            mapWithConcurrency: mapWithConcurrency,
            readLimitedText: readLimitedText,
            stateLabel: stateLabel,
            validateSites: validateSites,
            MAX_SITES: MAX_SITES,
            MAX_NAME_LENGTH: MAX_NAME_LENGTH,
            MAX_URL_LENGTH: MAX_URL_LENGTH,
            MAX_SITES_JSON_BYTES: MAX_SITES_JSON_BYTES,
            MAX_CONCURRENT_CHECKS: MAX_CONCURRENT_CHECKS
        };
    }

    if (typeof document !== 'undefined') {
        document.addEventListener('DOMContentLoaded', function () {
            document.getElementById('refreshBtn').addEventListener('click', refreshAll);
            loadSites();
            setInterval(function () {
                if (!isChecking) checkAllSites();
            }, CHECK_INTERVAL);
        });
    }
})();
