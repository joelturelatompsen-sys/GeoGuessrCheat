// ==UserScript==
// @name         GeoGuessr - Street View Location Info + 📍 Marker
// @namespace    http://tampermonkey.net/
// @version      2.0
// @description  Mostra país/cidade/rua a partir do panoid e plota 📍 no mapa de chute
// @author       Você
// @match        *://*.geoguessr.com/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function() {
    'use strict';

    // -------- Estado --------
    let guessMap = null;
    let currentMarker = null;
    let lastProcessedPano = null;
    const geoCache = new Map();

    // =========================================================
    // 1) CAPTURAR A INSTÂNCIA DO google.maps.Map
    // =========================================================
    function tryHookGoogleMaps() {
        const g = window.google;
        if (!g?.maps) return false;
        if (g.maps.__svHooked) return true;

        try {
            if (typeof g.maps.Map === 'function') {
                const OrigMap = g.maps.Map;
                g.maps.Map = new Proxy(OrigMap, {
                    construct(target, args) {
                        const instance = new target(...args);
                        setTimeout(() => {
                            try {
                                const div = instance.getDiv?.();
                                if (div) {
                                    // Prefere o mapa do GeoGuessr, mas aceita qualquer um como fallback
                                    if (div.closest('[data-qa="guess-map"], [class*="_guessMap"]')) {
                                        guessMap = instance;
                                        window.__guessMap = instance;
                                        console.log('[SV] Guess map confirmado');
                                    } else if (!guessMap) {
                                        guessMap = instance;
                                        window.__guessMap = instance;
                                        console.log('[SV] Map instance capturado');
                                    }
                                }
                            } catch (e) {}
                        }, 100);
                        return instance;
                    }
                });
            }
            g.maps.__svHooked = true;
            return true;
        } catch (e) {
            console.warn('[SV] hook fail', e);
            return false;
        }
    }

    const hookInterval = setInterval(() => {
        if (tryHookGoogleMaps()) clearInterval(hookInterval);
    }, 20);
    setTimeout(() => clearInterval(hookInterval), 60000);

    // Fallback: React fiber
    function findMapFromReact() {
        const el = document.querySelector('[data-qa="guess-map-canvas"], [class*="_canvas_"]');
        if (!el) return null;
        const key = Object.keys(el).find(k =>
            k.includes('reactFiber') || k.includes('reactInternalInstance')
        );
        if (!key) return null;
        let f = el[key];
        while (f) {
            const cands = [
                f.memoizedProps?.map,
                f.memoizedState?.map,
                f.stateNode?.map,
                f.ref?.current
            ];
            for (const c of cands) {
                if (c && typeof c.getDiv === 'function') return c;
            }
            f = f.return;
        }
        return null;
    }

    // =========================================================
    // 2) PAINEL FLUTUANTE
    // =========================================================
    function ensureFloatView() {
        let fv = document.getElementById('floatView');
        if (!fv) {
            fv = document.createElement('div');
            fv.id = 'floatView';
            fv.style.cssText = `
                position: fixed; left: 10px; top: 10px;
                background: rgba(0,0,0,0.88); color: #fff;
                padding: 12px 15px; border-radius: 8px;
                z-index: 2147483647; font-family: Arial, sans-serif;
                font-size: 14px; line-height: 1.5; max-width: 320px;
                box-shadow: 0 2px 10px rgba(0,0,0,.5);
                border-left: 4px solid #4285F4;
            `;
            fv.innerHTML = '<div><strong>📍 Localização</strong></div><div>Aguardando...</div>';
            (document.body || document.documentElement).appendChild(fv);
        }
        return fv;
    }

    function updateInfo(info) {
        const fv = ensureFloatView();
        fv.innerHTML = `
            <div><strong>📍 Localização</strong></div>
            <div style="margin-top:5px;"><strong>País:</strong> ${info.country || 'N/A'}</div>
            <div><strong>Cidade:</strong> ${info.city || 'N/A'}</div>
            <div><strong>Rua:</strong> ${info.road || 'N/A'}</div>
            <div style="margin-top:5px;font-size:12px;opacity:.85;">
                Lat: ${info.lat?.toFixed(5) ?? '-'} | Lon: ${info.lon?.toFixed(5) ?? '-'}
            </div>
            ${info.panoid ? `<div style="margin-top:5px;"><a href="https://www.google.com/maps/@?api=1&map_action=pano&pano=${info.panoid}" target="_blank" style="color:#8ab4f8;">Abrir no Maps</a></div>` : ''}
        `;
    }

    // =========================================================
    // 3) GEOCODIFICAÇÃO REVERSA (Nominatim, sem chave)
    // =========================================================
    async function reverseGeocode(lat, lon) {
        try {
            const r = await fetch(
                `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&zoom=18&addressdetails=1`,
                { headers: { 'User-Agent': 'StreetViewLocationInfo/2.0' } }
            );
            if (!r.ok) throw new Error('HTTP ' + r.status);
            const d = await r.json();
            return {
                country: d.address?.country || 'N/A',
                city: d.address?.city || d.address?.town || d.address?.village || d.address?.municipality || 'N/A',
                road: d.address?.road || d.address?.pedestrian || d.address?.path || 'N/A'
            };
        } catch (e) {
            console.warn('[SV] reverseGeocode', e);
            return { country: 'Erro', city: 'Erro', road: 'Erro' };
        }
    }

    async function reverseGeocodeCached(panoid, lat, lon) {
        if (geoCache.has(panoid)) return geoCache.get(panoid);
        const r = await reverseGeocode(lat, lon);
        geoCache.set(panoid, r);
        return r;
    }

    // =========================================================
    // 4) PLOTAR O 📍 NO MAPA
    // =========================================================
    function placeMarker(lat, lon) {
        if (!guessMap) guessMap = findMapFromReact();
        if (!guessMap) return false;
        if (!window.google?.maps?.Marker) return false;

        try {
            if (currentMarker) currentMarker.setMap(null);

            const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40"><text y="32" font-size="30">📍</text></svg>`;
            const iconUrl = 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg);

            currentMarker = new google.maps.Marker({
                position: { lat, lng: lon },
                map: guessMap,
                icon: {
                    url: iconUrl,
                    scaledSize: new google.maps.Size(40, 40),
                    anchor: new google.maps.Point(20, 36)
                },
                title: 'Localização real',
                zIndex: 999999
            });
            console.log('[SV] 📍 em', lat, lon);
            return true;
        } catch (e) {
            console.warn('[SV] marker fail', e);
            return false;
        }
    }

    // =========================================================
    // 5) PROCESSAR PANOID
    // =========================================================
    async function processPanoid(panoid) {
        if (!panoid || panoid.length < 8) return;
        if (panoid === lastProcessedPano) return;
        lastProcessedPano = panoid;
        console.log('[SV] panoid:', panoid);

        const g = window.google?.maps;
        if (!g?.StreetViewService) {
            lastProcessedPano = null;
            setTimeout(() => processPanoid(panoid), 300);
            return;
        }

        const svc = new g.StreetViewService();
        svc.getPanoramaById(panoid, async (data, status) => {
            if (status !== 'OK' || !data?.location?.latLng) {
                updateInfo({ country: 'Não encontrado', city: '-', road: '-', panoid });
                return;
            }
            const lat = data.location.latLng.lat();
            const lon = data.location.latLng.lng();
            const geo = await reverseGeocodeCached(panoid, lat, lon);
            updateInfo({ ...geo, lat, lon, panoid });

            if (!placeMarker(lat, lon)) {
                // retry até o mapa aparecer
                let tries = 0;
                const t = setInterval(() => {
                    tries++;
                    if (placeMarker(lat, lon) || tries > 20) clearInterval(t);
                }, 500);
            }
        });
    }

    // =========================================================
    // 6) CAPTURAR REQUISIÇÕES DE TILE
    // =========================================================
    function extractPanoFromUrl(u) {
        if (typeof u !== 'string') return null;
        if (!u.includes('streetviewpixels-pa.googleapis.com')) return null;
        const m = u.match(/[?&]panoid=([^&]+)/);
        return m ? decodeURIComponent(m[1]) : null;
    }

    // 6a) PerformanceObserver (PEGA imagem, canvas, img, fetch, xhr...)
    try {
        const po = new PerformanceObserver(list => {
            for (const e of list.getEntries()) {
                const p = extractPanoFromUrl(e.name);
                if (p) processPanoid(p);
            }
        });
        po.observe({ type: 'resource', buffered: true });
    } catch (e) { console.warn('[SV] PO', e); }

    // 6b) XHR
    const origOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function(m, u) {
        const p = extractPanoFromUrl(u);
        if (p) processPanoid(p);
        return origOpen.apply(this, arguments);
    };

    // 6c) fetch
    const origFetch = window.fetch;
    window.fetch = function(input, init) {
        const u = typeof input === 'string' ? input : input?.url;
        const p = extractPanoFromUrl(u);
        if (p) processPanoid(p);
        return origFetch.apply(this, arguments);
    };

    // 6d) HTMLImageElement.src (última linha de defesa)
    try {
        const desc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
        if (desc?.set) {
            Object.defineProperty(HTMLImageElement.prototype, 'src', {
                configurable: true,
                get() { return desc.get.call(this); },
                set(v) {
                    const p = extractPanoFromUrl(v);
                    if (p) processPanoid(p);
                    return desc.set.call(this, v);
                }
            });
        }
    } catch (e) { console.warn('[SV] src hook', e); }

    console.log('[SV] pronto');
    alert("Hack Ativado");
})();
