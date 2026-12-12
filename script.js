let layerBanjarmasin = null;
let layerBanjarbaru = null;
let layerMartapura = null;
let layerMaskOSM = null;

const DATASET_CONFIG = {
    semua: {
        url: 'data/dataset_final.geojson',
        label: 'Semua Rumah Makan'
    }
};

function hitungJarakMeter(lat1, lon1, lat2, lon2) {
    const R = 6371000;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
        Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
}

function formatJarak(meter) {
    if (meter < 1000) return `${Math.round(meter)} m`;
    return `${(meter / 1000).toFixed(2)} km`;
}

function formatNamaTempat(nama) {
    if (!nama || typeof nama !== 'string') return '-';

    const pertahankan = new Set(['RM', 'APK', 'LEPISA', 'II', 'LC', 'IDM']);
    const khusus = {
        'WI4': 'Wi4',
        "N'ANGKRINGYUK": "N'angkringYuk",
        'BOHOBE': 'BoHoBe'
    };

    return nama
        .trim()
        .split(/\s+/)
        .map(kata => {
            const bersih = kata.replace(/^[("']+|[)"',.!?]+$/g, '');
            const upper = bersih.toUpperCase();

            let hasil;
            if (khusus[upper]) {
                hasil = khusus[upper];
            } else if (pertahankan.has(upper)) {
                hasil = upper;
            } else {
                hasil = bersih
                    .toLowerCase()
                    .replace(/(^|[-'/])([a-z])/g, (_, p1, p2) => p1 + p2.toUpperCase());
            }

            return bersih ? kata.replace(bersih, hasil) : kata;
        })
        .join(' ');
}

function titikDalamWilayah(feature, boundaryLayer) {
    if (!boundaryLayer) return false;

    const coords = feature.geometry?.coordinates;

    if (!coords || feature.geometry.type !== 'Point') {
        return false;
    }

    const [lng, lat] = coords;

    if (!Number.isFinite(lng) || !Number.isFinite(lat)) {
        return false;
    }

    const titik = turf.point([lng, lat]);
    const batas = boundaryLayer.toGeoJSON();

    const daftarPolygon = batas.type === 'FeatureCollection'
        ? batas.features
        : [batas];

    return daftarPolygon.some(polygon => {
        if (
            !polygon.geometry ||
            !['Polygon', 'MultiPolygon'].includes(polygon.geometry.type)
        ) {
            return false;
        }

        return turf.booleanPointInPolygon(titik, polygon);
    });
}

function filterRegion(feature, region) {
    if (!region || region === 'Semua Wilayah' ||
        region === 'Semua wilayah') {
        return true;
    }

    if (region === 'Banjarmasin') {
        return titikDalamWilayah(feature, layerBanjarmasin);
    }

    if (region === 'Banjarbaru') {
        return titikDalamWilayah(feature, layerBanjarbaru);
    }

    if (region === 'Martapura') {
        return titikDalamWilayah(feature, layerMartapura);
    }

    return false;
}

function isOpen24Hours(hours) {
    return (hours || '').toLowerCase().includes('buka 24 jam');
}

function isOpenAfter23(hours) {
    const text = (hours || '').trim();

    if (isOpen24Hours(text)) return true;

    const match = text.match(
        /(\d{1,2})[.:](\d{2})\s*[–—-]\s*(\d{1,2})[.:](\d{2})/
    );

    if (!match) return false;

    const start = Number(match[1]) * 60 + Number(match[2]);
    let end = Number(match[3]) * 60 + Number(match[4]);

    if (end <= start) end += 1440;

    return end > 1380;
}

function filterPrice(price, selectedPrice) {
    if (!selectedPrice) return true;

    const match = (price || '').match(/<\s*Rp\s*([\d.]+)/i);
    if (!match) return false;

    const limit = Number(match[1].replace(/\./g, ''));

    if (selectedPrice === '15000') return limit <= 25000;
    if (selectedPrice === '25000') return limit > 25000 && limit <= 50000;
    if (selectedPrice === '50000') return limit > 50000;

    return true;
}

function deteksiWilayah(feature) {
    if (filterRegion(feature, 'Banjarmasin')) return 'Banjarmasin';
    if (filterRegion(feature, 'Martapura')) return 'Martapura';
    if (filterRegion(feature, 'Banjarbaru')) return 'Banjarbaru';
    return 'Kalimantan Selatan';
}

function getWarnaMarker(feature) {
    const wilayah = deteksiWilayah(feature);

    const warna = {
        'Banjarmasin': '#2563eb',
        'Banjarbaru': '#16a34a',
        'Martapura': '#eab308'
    };

    return warna[wilayah] || '#6b7280';
}

/* TAMBAHKAN TEPAT DI BAWAH fungsi getWarnaMarker(feature) { ... } */
function buatIkonRumahMakan3D(wilayah, isSelected = false) {
    const w = (wilayah || '').toLowerCase();
    let tema = { id: 'bjm', light: '#60a5fa', main: '#2563eb', dark: '#1d4ed8', rim: '#1e3a8a' }; // Banjarmasin (Biru)

    if (w.includes('banjarbaru')) {
        tema = { id: 'bjb', light: '#4ade80', main: '#16a34a', dark: '#15803d', rim: '#14532d' }; // Banjarbaru (Hijau)
    } else if (w.includes('martapura')) {
        tema = { id: 'mtp', light: '#fde047', main: '#eab308', dark: '#ca8a04', rim: '#854d0e' }; // Martapura (Kuning)
    }

    return L.divIcon({
        className: 'restaurant-pin-3d-wrapper',
        html: `
            <div class="restaurant-pin-3d ${isSelected ? 'is-selected' : ''}">
                <svg xmlns="http://www.w3.org/2000/svg" width="30" height="38" viewBox="0 0 32 40">
                    <defs>
                        <linearGradient id="rmBody-${tema.id}" x1="20%" y1="0%" x2="85%" y2="100%">
                            <stop offset="0%" stop-color="${tema.light}"/>
                            <stop offset="50%" stop-color="${tema.main}"/>
                            <stop offset="100%" stop-color="${tema.dark}"/>
                        </linearGradient>
                    </defs>
                    <ellipse cx="16" cy="36.5" rx="7.5" ry="2.5" fill="rgba(0,0,0,0.3)"/>
                    <path d="M16 3 C9.4 3 4 8.4 4 15 C4 23.2 16 35 16 35 C16 35 28 23.2 28 15 C28 8.4 22.6 3 16 3 Z"
                          transform="translate(1.2, 1.5)" fill="${tema.rim}"/>
                    <path d="M16 2.5 C9.4 2.5 4 7.9 4 14.5 C4 22.7 16 34.5 16 34.5 C16 34.5 28 22.7 28 14.5 C28 7.9 22.6 2.5 16 2.5 Z"
                          fill="url(#rmBody-${tema.id})" stroke="rgba(255,255,255,0.65)" stroke-width="1"/>
                    <path d="M9 10 C10.5 6.8 13.5 5 17 5.2" fill="none" stroke="rgba(255,255,255,0.55)" stroke-width="1.6" stroke-linecap="round"/>
                    <g fill="#ffffff" stroke="#ffffff" stroke-width="0.4" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M12.2 9.5 v4.2 c0 0.9 0.7 1.5 1.3 1.6 v5.2 h1 v-5.2 c0.6-0.1 1.3-0.7 1.3-1.6 v-4.2 h-0.8 v3 h-0.6 v-3 h-0.8 v3 h-0.6 v-3 z" transform="translate(-1.2, 0)"/>
                        <path d="M18.8 9.5 c-1.1 0-1.9 1.1-1.9 2.5 c0 1.1 0.5 2 1.3 2.3 v6.2 h1.2 v-6.2 c0.8-0.3 1.3-1.2 1.3-2.3 c0-1.4-0.8-2.5-1.9-2.5 z" transform="translate(0.5, 0)"/>
                    </g>
                </svg>
            </div>
        `,
        iconSize: [30, 38],
        iconAnchor: [15, 36],
        popupAnchor: [0, -34]
    });
}

const mapElement = document.getElementById('map');

if (mapElement) {
    const map = L.map('map', {
        center: [-3.38, 114.72],
        zoom: 11,
        rotate: true,
        rotateControl: {
            position: 'topright',
            closeOnZeroBearing: false,
            visualizePitch: false
        },
        shiftKeyRotate: false,
        pitchDrag: false,
        touchRotate: true
    })

const ResetMapButton = L.Control.extend({
    options: { position: 'topright' },

    onAdd: function () {
        const container = L.DomUtil.create('div', 'leaflet-bar rotate-button');
        const button = L.DomUtil.create('button', '', container);
        const iconSpan = L.DomUtil.create('span', 'reset-icon', button);

        button.type = 'button';
        button.title = 'Reset tampilan & rotasi peta';
        iconSpan.textContent = '↺';
        iconSpan.style.display = 'inline-block';
        iconSpan.style.lineHeight = '1';

        L.DomEvent.disableClickPropagation(container);

        L.DomEvent.on(button, 'click', function () {
            iconSpan.style.transition = 'transform 0.35s ease';
            iconSpan.style.transform = 'rotate(-360deg)';
            setTimeout(() => {
                iconSpan.style.transition = 'none';
                iconSpan.style.transform = 'rotate(0deg)';
            }, 350);

            map.setBearing(0);
            map.setView([-3.38, 114.72], 11, { animate: true });
        });

        return container;
    }
});

map.addControl(new ResetMapButton());

const osm = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
}).addTo(map);

const koordinatControl = L.control({ position: 'bottomleft' });

koordinatControl.onAdd = function () {
    const div = L.DomUtil.create('div', 'koordinat-kursor');
    div.innerHTML = 'Lat: -, Lng: -';
    return div;
};

koordinatControl.addTo(map);

map.on('mousemove', function (e) {
    const lat = e.latlng.lat.toFixed(6);
    const lng = e.latlng.lng.toFixed(6);

    document.querySelector('.koordinat-kursor').textContent =
        `Lat: ${lat} | Lng: ${lng}`;
});

map.on('mouseout', function () {
    document.querySelector('.koordinat-kursor').textContent =
        'Lat: -, Lng: -';
});

    let allFeatures = [];
    let resultLayer;
    let selectedRestaurantMarker = null;
    let userLocation = null;
    let userMarker = null;
    let userRadiusCircle = null;
    let userLocationLabel = 'Lokasi Anda Saat Ini';

    const buatClusterKosKantor = () => L.markerClusterGroup({
        maxClusterRadius: 45,
        disableClusteringAtZoom: 15,
        showCoverageOnHover: false,
        spiderfyOnMaxZoom: true,
        iconCreateFunction: function (cluster) {
            return L.divIcon({
                html: `<div class="cluster-badge cluster-kk">${cluster.getChildCount()}</div>`,
                className: 'custom-cluster-wrapper',
                iconSize: [36, 36]
            });
        }
    });

    const layerKosKantor = L.layerGroup();
    const kkBjm = buatClusterKosKantor();
    const kkBjb = buatClusterKosKantor();
    const kkMtp = buatClusterKosKantor();
    const kkLain = buatClusterKosKantor();
    layerKosKantor.addLayer(kkBjm).addLayer(kkBjb).addLayer(kkMtp).addLayer(kkLain);

    const layerBuffer = L.layerGroup();
    const ikonKosKantor3D = L.divIcon({
        className: 'kos-kantor-3d-wrapper',
        html: `
            <div class="kos-kantor-3d">
                <svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 32 32">
                    <defs>
                        <linearGradient id="kkTop" x1="0%" y1="0%" x2="100%" y2="100%">
                            <stop offset="0%" stop-color="#ddd6fe"/>
                            <stop offset="100%" stop-color="#976ff2"/>
                        </linearGradient>
                        <linearGradient id="kkLeft" x1="0%" y1="0%" x2="0%" y2="100%">
                            <stop offset="0%" stop-color="#8b5cf6"/>
                            <stop offset="100%" stop-color="#6d28d9"/>
                        </linearGradient>
                        <linearGradient id="kkRight" x1="0%" y1="0%" x2="0%" y2="100%">
                            <stop offset="0%" stop-color="#6d28d9"/>
                            <stop offset="100%" stop-color="#4c1d95"/>
                        </linearGradient>
                    </defs>
                    <ellipse cx="16" cy="27.5" rx="9" ry="3" fill="rgba(0,0,0,0.28)"/>
                    <polygon points="6,11 16,16 16,27 6,22" fill="url(#kkLeft)"/>
                    <polygon points="26,11 16,16 16,27 26,22" fill="url(#kkRight)"/>
                    <polygon points="16,6 26,11 16,16 6,11" fill="url(#kkTop)"/>
                    <polygon points="8.5,14.5 10.5,15.5 10.5,17.8 8.5,16.8" fill="#ede9fe" opacity="0.9"/>
                    <polygon points="12,16.2 14,17.2 14,19.5 12,18.5" fill="#ede9fe" opacity="0.9"/>
                    <polygon points="8.5,18.5 10.5,19.5 10.5,21.8 8.5,20.8" fill="#ede9fe" opacity="0.75"/>
                    <polygon points="18,17.2 20,16.2 20,18.5 18,19.5" fill="#c4b5fd" opacity="0.85"/>
                    <polygon points="21.5,15.5 23.5,14.5 23.5,16.8 21.5,17.8" fill="#c4b5fd" opacity="0.85"/>
                    <polygon points="21.5,19.5 23.5,18.5 23.5,20.8 21.5,21.8" fill="#c4b5fd" opacity="0.7"/>
                </svg>
            </div>
        `,
        iconSize: [26, 26],
        iconAnchor: [13, 24],
        popupAnchor: [0, -22]
    });

    queueMicrotask(() => {
        Promise.all([
            batasWilayahSiap,
            fetch('data/kos_kantor_final.geojson').then(r => r.ok ? r.json() : null)
        ]).then(([, data]) => {
            if (!data || !data.features) return;

            data.features.forEach(f => {
                const coords = f.geometry?.coordinates;
                if (!coords || f.geometry.type !== 'Point') return;

                const p = f.properties || {};
                const marker = L.marker([coords[1], coords[0]], { icon: ikonKosKantor3D })
                    .bindPopup(`<b>${p.name || p.tempat || 'Kos / Kampus / Perkantoran'}</b><br>${p.alamat || ''}`);

                const wilayah = deteksiWilayah(f);
                if (wilayah === 'Banjarmasin') kkBjm.addLayer(marker);
                else if (wilayah === 'Banjarbaru') kkBjb.addLayer(marker);
                else if (wilayah === 'Martapura') kkMtp.addLayer(marker);
                else kkLain.addLayer(marker);
            });
        });
    });

    let layerBufferData = null;
    let daftarPoligonBuffer = [];

    function titikDalamBuffer(feature) {
        if (!daftarPoligonBuffer.length || typeof turf === 'undefined') return false;

        const coords = feature.geometry?.coordinates;
        if (!coords || feature.geometry.type !== 'Point') return false;

        const titik = turf.point([coords[0], coords[1]]);
        return daftarPoligonBuffer.some(poly => turf.booleanPointInPolygon(titik, poly));
    }

    function sinkronkanBufferDenganZoom() {
        if (!layerBufferData) return;

        if (map.getZoom() >= 15) {
            if (!layerBuffer.hasLayer(layerBufferData)) {
                layerBuffer.addLayer(layerBufferData);
            }
        } else {
            if (layerBuffer.hasLayer(layerBufferData)) {
                layerBuffer.removeLayer(layerBufferData);
            }
        }
    }

    map.on('zoomend', sinkronkanBufferDenganZoom);

    map.on('overlayadd overlayremove', function (e) {
        if (e.layer === layerBuffer) {
            updateResults();
        }
    });

    fetch('data/buffer.geojson')
        .then(r => r.ok ? r.json() : null)
        .then(data => {
            if (!data) return;

            const fitur = data.type === 'FeatureCollection' ? data.features : [data];
            daftarPoligonBuffer = fitur.filter(
                f => f?.geometry && ['Polygon', 'MultiPolygon'].includes(f.geometry.type)
            );

            layerBufferData = L.geoJSON(data, {
                style: { color: '#ef4444', weight: 1.5, fillColor: '#ef4444', fillOpacity: 0.12 }
            });
            sinkronkanBufferDenganZoom();

            if (map.hasLayer(layerBuffer)) {
                updateResults();
            }
        });

layerBanjarmasin = L.geoJSON(null, {
        style: {
            color: '#60a5fa',
            weight: 2,
            fillColor: '#bfdbfe',
            fillOpacity: 0.45
        }
    }).addTo(map);

    layerBanjarbaru = L.geoJSON(null, {
        style: {
            color: '#4ade80',
            weight: 2,
            fillColor: '#bbf7d0',
            fillOpacity: 0.45
        }
    }).addTo(map);

    layerMartapura = L.geoJSON(null, {
        style: {
            color: '#facc15',
            weight: 2,
            fillColor: '#fef08a',
            fillOpacity: 0.45
        }
    }).addTo(map);

    const layerBatasKabBanjar = L.geoJSON(null, {
        style: {
            color: '#f472b6',
            weight: 2,
            opacity: 1,
            fillColor: '#fbcfe8',
            fillOpacity: 0.38
        }
    }).addTo(map);

    function pilihFilterWilayah(namaWilayah) {
        const tombolWilayah = document.querySelectorAll('.region-list button');
        const tombolTarget = Array.from(tombolWilayah).find(
            btn => btn.textContent.trim().toLowerCase() === namaWilayah.toLowerCase()
        );
        if (!tombolTarget || tombolTarget.classList.contains('active')) return;

        tombolWilayah.forEach(item => item.classList.remove('active'));
        tombolTarget.classList.add('active');
        updateResults();
    }

    const daftarStyleWilayah = [
        {
            layer: layerBanjarmasin,
            nama: 'Banjarmasin',
            normal: { color: '#60a5fa', weight: 2, fillColor: '#bfdbfe', fillOpacity: 0.45 },
            zoomDekat: { color: '#60a5fa', weight: 2, fillColor: '#bfdbfe', fillOpacity: 0.12 },
            hover: { color: '#3b82f6', weight: 4, fillColor: '#93c5fd', fillOpacity: 0.62 }
        },
        {
            layer: layerBanjarbaru,
            nama: 'Banjarbaru',
            normal: { color: '#4ade80', weight: 2, fillColor: '#bbf7d0', fillOpacity: 0.45 },
            zoomDekat: { color: '#4ade80', weight: 2, fillColor: '#bbf7d0', fillOpacity: 0.12 },
            hover: { color: '#22c55e', weight: 4, fillColor: '#86efac', fillOpacity: 0.62 }
        },
        {
            layer: layerMartapura,
            nama: 'Martapura',
            normal: { color: '#facc15', weight: 2, fillColor: '#fef08a', fillOpacity: 0.45 },
            zoomDekat: { color: '#facc15', weight: 2, fillColor: '#fef08a', fillOpacity: 0.12 },
            hover: { color: '#eab308', weight: 4, fillColor: '#fde047', fillOpacity: 0.62 }
        }
    ];

    function resetTampilanSemuaWilayah() {
        const sedangZoomDekat = map.getZoom() >= 13;
        daftarStyleWilayah.forEach(item => {
            item.layer.setStyle(sedangZoomDekat ? item.zoomDekat : item.normal);
            item.layer.eachLayer(l => {
                const el = l.getElement && l.getElement();
                if (el) el.classList.remove('wilayah-timbul');
            });
        });
        if (layerMartapura && map.hasLayer(layerMartapura)) {
            layerMartapura.bringToFront();
        }
    }

    daftarStyleWilayah.forEach(item => {
        item.layer.on('mouseover', function () {
            if (map.getZoom() >= 13) return;

            item.layer.setStyle(item.hover);
            item.layer.bringToFront();
            item.layer.eachLayer(l => {
                const el = l.getElement && l.getElement();
                if (el) el.classList.add('wilayah-timbul');
            });
            pilihFilterWilayah(item.nama);
        });

        item.layer.on('mouseout', resetTampilanSemuaWilayah);

        item.layer.on('click', function (e) {
            if (map.getZoom() < 13) {
                L.DomEvent.stopPropagation(e);
                pilihFilterWilayah(item.nama);
                zoomToRegion(item.nama);
            }
        });
    });

    map.on('zoomend dragstart', resetTampilanSemuaWilayah);

    async function zoomToRegion(region) {
        await batasWilayahSiap;

        let targetLayer;

        if (region === 'Banjarmasin') {
            targetLayer = layerBanjarmasin;
        } else if (region === 'Banjarbaru') {
            targetLayer = layerBanjarbaru;
        } else if (region === 'Martapura') {
            targetLayer = layerMartapura;
        }

        if (targetLayer) {
            const bounds = targetLayer.getBounds();

            if (bounds.isValid()) {
                map.fitBounds(bounds, {
                    padding: [30, 30],
                    maxZoom: 13
                });
            } else {
                console.error('Batas wilayah kosong:', region);
            }

            return;
        }

        if (
            region === 'Semua Wilayah' ||
            region === 'Semua wilayah'
        ) {
            const bounds = L.latLngBounds([]);

            [layerBanjarmasin, layerBanjarbaru, layerMartapura]
                .forEach(layer => {
                    if (layer.getLayers().length > 0) {
                        bounds.extend(layer.getBounds());
                    }
                });

            if (bounds.isValid()) {
                map.fitBounds(bounds, {
                    padding: [30, 30],
                    maxZoom: 11
                });
            }
        }
    }

    function buatMaskerOSM(geojsonList) {
        const worldRing = [
            [-180, -90],
            [180, -90],
            [180, 90],
            [-180, 90],
            [-180, -90]
        ];

        const allPolygons = [];
        geojsonList.forEach(data => {
            const features = data?.type === 'FeatureCollection' ? data.features : [data];
            features.forEach(f => {
                if (f?.geometry && ['Polygon', 'MultiPolygon'].includes(f.geometry.type)) {
                    allPolygons.push(f);
                }
            });
        });

        let sumberHole = allPolygons;
        if (allPolygons.length > 1 && typeof turf !== 'undefined' && turf.union) {
            try {
                const gabungan = turf.union(turf.featureCollection(allPolygons));
                if (gabungan) sumberHole = [gabungan];
            } catch (e) {
                let acc = allPolygons[0];
                for (let i = 1; i < allPolygons.length; i++) {
                    try { acc = turf.union(acc, allPolygons[i]); } catch (_) {}
                }
                if (acc) sumberHole = [acc];
            }
        }

        const holes = [];
        sumberHole.forEach(f => {
            const geom = f?.geometry;
            if (!geom) return;
            if (geom.type === 'Polygon' && geom.coordinates?.[0]) {
                holes.push(geom.coordinates[0]);
            } else if (geom.type === 'MultiPolygon' && geom.coordinates) {
                geom.coordinates.forEach(poly => {
                    if (poly?.[0]) holes.push(poly[0]);
                });
            }
        });

        return L.geoJSON({
            type: 'Feature',
            geometry: {
                type: 'Polygon',
                coordinates: [worldRing, ...holes]
            }
        }, {
            interactive: false,
            style: {
                stroke: false,
                fillColor: document.body.classList.contains('dark-mode') ? '#182235' : '#e5e7eb',
                fillOpacity: 1
            }
        });
    }

    const batasWilayahSiap = Promise.all([
        fetch('data/batas_kab_banjar.geojson').then(r => r.json()),
        fetch('data/batas_bjm.geojson').then(r => r.json()),
        fetch('data/batas_bjb.geojson').then(r => r.json()),
        fetch('data/martapura.geojson').then(r => r.json())
    ]).then(([dataBanjar, dataBjm, dataBjb, dataMtp]) => {
        layerMaskOSM = buatMaskerOSM([dataBanjar, dataBjm, dataBjb, dataMtp]).addTo(map);

        layerBatasKabBanjar.addData(dataBanjar);
        layerBanjarmasin.addData(dataBjm);
        layerBanjarbaru.addData(dataBjb);
        layerMartapura.addData(dataMtp);

        layerBatasKabBanjar.bringToBack();
        layerMaskOSM.bringToBack();
        layerMartapura.bringToFront();

        if (!new URLSearchParams(window.location.search).get('wilayah') && layerBatasKabBanjar.getBounds().isValid()) {
            map.fitBounds(layerBatasKabBanjar.getBounds());
        }

        map.on('overlayadd', function () {
            if (layerBatasKabBanjar && map.hasLayer(layerBatasKabBanjar)) {
                layerBatasKabBanjar.bringToBack();
            }
            if (layerMaskOSM && map.hasLayer(layerMaskOSM)) {
                layerMaskOSM.bringToBack();
            }
            if (layerMartapura && map.hasLayer(layerMartapura)) {
                layerMartapura.bringToFront();
            }
        });
    }).catch(err => console.error('Gagal memuat batas wilayah:', err));

const layerControl = L.control.layers(
    {},
    {
        "OpenStreetMap": osm,
        "Batas Kabupaten Banjar": layerBatasKabBanjar,
        "Batas Kota Banjarmasin": layerBanjarmasin,
        "Batas Kota Banjarbaru": layerBanjarbaru,
        "Batas Kecamatan Martapura": layerMartapura,
        "Titik Kos, Kampus, Kantor": layerKosKantor,
        "Radius Buffer 200m": layerBuffer
    },
    {
        collapsed: true,
        autoZIndex: true
    }
).addTo(map);

map.on('overlayadd', function (event) {
    const layer = event.layer;

    if (
        layer === layerBanjarmasin ||
        layer === layerBanjarbaru ||
        layer === layerMartapura
    ) {
        const bounds = layer.getBounds();

        if (bounds.isValid()) {
            map.fitBounds(bounds, {
                padding: [30, 30],
                maxZoom: 14
            });
        }
    }
});

    const datasetSelect = document.getElementById('datasetSelect');
    const searchInput = document.getElementById('search');
    const regionButtons = document.querySelectorAll('.region-list button');
    const operationalFilter = document.getElementById('operasional');
    const priceFilter = document.getElementById('harga');
    const resultCount = document.querySelector('.result-header span');
    const resultSection = document.querySelector('.result-section');
    const emptyResult = document.querySelector('.empty-result');
    const legendLabel = document.getElementById('legendLabel');

    const btnLocateMe = document.getElementById('btnLocateMe');
    const btnClearLocation = document.getElementById('btnClearLocation');
    const radiusSliderContainer = document.getElementById('radiusSliderContainer');
    const radiusSlider = document.getElementById('radiusSlider');
    const radiusValue = document.getElementById('radiusValue');

    const dropdown = document.createElement('details');
    dropdown.className = 'result-dropdown';
    const dropdownTitle = document.createElement('summary');
    dropdownTitle.textContent = 'Lihat Daftar Rumah Makan';
    const resultList = document.createElement('div');
    resultList.className = 'result-list';
    dropdown.appendChild(dropdownTitle);
    dropdown.appendChild(resultList);

    const ikonLokasiPilihan = L.divIcon({
        className: 'selected-location-marker',
        html: '<div class="selected-location-pin">📍</div>',
        iconSize: [36, 36],
        iconAnchor: [18, 36],
        popupAnchor: [0, -34]
    });

    function setUserPosition(lat, lng, labelPopup = 'Lokasi Anda Saat Ini') {
        userLocation = { lat, lng };
        userLocationLabel = labelPopup;
        const radiusMeter = radiusSlider ? Number(radiusSlider.value) : 200;

        if (userMarker) map.removeLayer(userMarker);
        if (userRadiusCircle) map.removeLayer(userRadiusCircle);

        const userIcon = ikonLokasiPilihan;

        userMarker = L.marker([lat, lng], { icon: userIcon })
            .addTo(map)
            .bindPopup(`<b>📍 ${labelPopup}</b><br>Radius pencarian: ${formatJarak(radiusMeter)}`)
            .openPopup();

        userRadiusCircle = L.circle([lat, lng], {
            radius: radiusMeter,
            color: '#2563eb',
            weight: 2,
            fillColor: '#3b82f6',
            fillOpacity: 0.12
        }).addTo(map);

        if (radiusSliderContainer) radiusSliderContainer.style.display = 'block';
        if (btnClearLocation) btnClearLocation.style.display = 'inline-block';
        if (radiusValue) radiusValue.textContent = formatJarak(radiusMeter);

        map.fitBounds(userRadiusCircle.getBounds(), { padding: [20, 20] });
        updateResults();
    }

    function clearUserPosition() {
        userLocation = null;
        if (userMarker) map.removeLayer(userMarker);
        if (userRadiusCircle) map.removeLayer(userRadiusCircle);
        userMarker = null;
        userRadiusCircle = null;

        if (radiusSliderContainer) radiusSliderContainer.style.display = 'none';
        if (btnClearLocation) btnClearLocation.style.display = 'none';
        if (radiusValue) radiusValue.textContent = 'Semua jarak';

        updateResults();
    }

    if (btnLocateMe) {
        btnLocateMe.addEventListener('click', () => {
            if (!navigator.geolocation) {
                alert('Browser tidak mendukung fitur lokasi GPS. Silakan klik langsung di peta.');
                return;
            }
            btnLocateMe.textContent = '⏳ Mencari Lokasi...';
            navigator.geolocation.getCurrentPosition(
                (pos) => {
                    btnLocateMe.textContent = '📍 Posisi Saya';
                    setUserPosition(pos.coords.latitude, pos.coords.longitude, 'Lokasi Anda');
                },
                () => {
                    btnLocateMe.textContent = '📍 Posisi Saya';
                    alert('Izin tidak tersedia. Klik titik mana saja di peta untuk mengatur titik awal.');
                },
                { enableHighAccuracy: true, timeout: 8000 }
            );
        });
    }

    map.on('click', (e) => {
        const titikKlik = {
            type: 'Feature',
            geometry: {
                type: 'Point',
                coordinates: [e.latlng.lng, e.latlng.lat]
            }
        };

        const diDalamWilayah =
            titikDalamWilayah(titikKlik, layerBanjarmasin) ||
            titikDalamWilayah(titikKlik, layerBanjarbaru) ||
            titikDalamWilayah(titikKlik, layerMartapura);

        if (!diDalamWilayah) return;

        setUserPosition(
            e.latlng.lat,
            e.latlng.lng,
            'Titik Lokasi Pilihan'
        );
    });
    
    if (radiusSlider) {
        radiusSlider.addEventListener('input', () => {
            if (!userLocation) return;

            const radiusMeter = Number(radiusSlider.value);

            if (radiusValue) {
                radiusValue.textContent = formatJarak(radiusMeter);
            }
            if (userRadiusCircle) {
                userRadiusCircle.setRadius(radiusMeter);
                clearTimeout(window.sliderZoomTimer);
                window.sliderZoomTimer = setTimeout(() => {
                    map.fitBounds(userRadiusCircle.getBounds(), {
                        padding: [40, 40],
                        animate: true,
                        duration: 0.35
                    });
                }, 80);
            }
            if (userMarker) {
                userMarker.setPopupContent(
                    `<b>📍 ${userLocationLabel}</b><br>
                    Radius pencarian: ${formatJarak(radiusMeter)}`
                );
            }
            updateResults();
        });
    }

    if (btnClearLocation) {
        btnClearLocation.addEventListener('click', clearUserPosition);
    }

function getGambarRumahMakan(id) {
    const daftarGambar = {
        1: 'nasgor al-fariz.jpg',
        2: 'pak lik.jpg',
        3: '3 bersaudara.jpg',
        4: 'anawas.jpg',
        5: 'batang banyu.jpg',
        6: 'abws pasar lama.jpg',
        7: 'abws ternate.jpg',
        8: 'nuryanto.jpg',
        9: 'agkp pr.jpg',
        10: 'agkp kp.jpg',
        11: 'abang hadi.jpg',
        12: 'bangkit bjb.jpg',
        13: 'bangkit bjm.jpg',
        14: 'mie ayam nugroho.jpg',
        15: 'seblak wi4.jpg',
        16: 'lepisa.jpg',
        17: 'richeese kt.jpg',
        18: 'bubur samarinda.jpg',
        19: 'gubuk ale.jpg',
        20: 'rahayu fc.jpg',
        21: 'mas hadi.jpg',
        22: 'bakso pak min.jpg',
        23: 'mas panji.jpg',
        24: 'laponda.jpg',
        25: 'mas afid.jpg',
        26: 'nasgor umbuy.jpg',
        27: 'gacoan landasan ulin.jpg',
        28: 'gacoan bjb.jpg',
        29: 'gacoan bjm.jpg',
        30: 'warmindo palm.jpg',
        31: 'mas abi.jpg',
        32: 'katsu amang.jpg',
        33: 'wijoyo.jpg',
        34: 'surya.jpg',
        35: 'martabak rizki.jpg',
        36: 'nasgor cak-cuk.jpg',
        37: 'om neo.jpg',
        38: 'marisa 2.jpg',
        39: 'pondok mkn remaja.jpg',
        40: 'mama habibi.jpg',
        41: 'rm bebek ma haji.jpg',
        42: 'rm orari.jpg',
        43: 'jali.jpg',
        44: 'taichan big borneo.jpg',
        45: 'warung acil inung.jpg',
        46: 'abg h iyan.jpg',
        47: 'rm suramadu.jpg',
        48: 'rm yuli.jpg',
        49: 'padatuan.jpg',
        50: 'mas bimo.jpg',
        51: 'sarla.jpg',
        52: 'bangkit 2.jpg',
        53: 'barokah.jpg',
        54: 'abg mas jono.jpg',
        55: 'sedap malam.jpg',
        56: 'sate sederhana.jpg',
        57: 'gondronk.jpg',
        58: '3 dara.jpg',
        59: 'sei bjm.jpg',
        60: 'pak soleh.jpg',
        61: "n'angkringyuk.jpg",
        62: 'acil imai.jpg',
        63: 'rakab.jpg',
        64: 'aulia.jpg',
        65: 'urbanjar.jpg',
        66: 'wp bahari.jpg',
        67: 'lc.jpg',
        68: 'cwie mie.jpg',
        69: 'warung acil endang.jpg',
        70: 'warung adit.jpg',
        71: 'warung al khaizan.jpg',
        72: 'karoma.jpg',
        73: 'bohobe.jpg',
        74: 'gardu.jpg',
        75: 'gudeng ygy.jpg',
        76: 'hj ilis.jpg',
        77: 'idm nusantara.jpg',
        78: 'sego kucing.jpg',
        79: '2 bersaudara.jpg',
        80: 'warung julak.jpg',
        81: 'al mira.jpg',
        82: 'telu sedulur 1.jpg',
        83: 'wm rizky.jpg',
        84: 'mama edo.jpg',
        85: 'apk.jpg',
        86: 'mbak siti.jpg',
        87: 'naja.jpg',
        88: 'nasgor bejo.jpg',
        89: 'goyang lidah.jpg',
        90: 'pawargo.jpg',
        91: 'warung ipul.jpg',
        92: 'pak mus.jpg',
        93: 'mbah uti.jpg',
        94: 'warung rahayu.jpg',
        95: 'iwan samudra.jpg',
        96: 'sidomulyo.jpg',
        97: 'tanpa wadah.jpg',
        98: 'ulumi.jpg',
        99: 'kediri 3.jpg',
        100: 'kediri 1.jpg'
    };

    return daftarGambar[id]
        ? `images/${encodeURIComponent(daftarGambar[id])}`
        : '';
}


function createPopup(feature, layer) {
    const info = feature.properties || {};
    const gambar = getGambarRumahMakan(info.id);
    
    const jarakInfo = info._jarakMeter !== undefined
        ? `<span class="popup-jarak">📏 ${formatJarak(info._jarakMeter)} dari lokasi Anda</span>`
        : '';

    const gambarInfo = gambar
        ? `<img class="popup-gambar"
            src="${gambar}"
            alt="${info.tempat || 'Foto rumah makan'}"
            onerror="this.style.display='none';">`
        : '';

    layer.bindPopup(`
        <div class="popup-card">
            ${gambarInfo}

            <div class="popup-body">
            <b class="popup-nama">${formatNamaTempat(info.tempat)}</b>
                ${jarakInfo}

                <div class="popup-alamat">
                    ${info.alamat || '-'}
                </div>

                <div class="popup-detail">
                    <b>Jam Operasional:</b>
                    ${info.jam_buka || '-'}
                </div>

                <div class="popup-detail">
                    <b>Kisaran Harga:</b>
                    ${info.harga_makanan || '-'}
                </div>

                ${info.link
                    ? `<a class="popup-link" href="${info.link}"
                        target="_blank" rel="noopener noreferrer">
                        Lihat di Google Maps
                    </a>`
                    : ''}
            </div>
        </div>
    `, {
        className: 'popup-rumah-makan'
    });
}

function clearHighlightRestaurantMarker(layer) {
    const target = layer || selectedRestaurantMarker;
    if (!target) return;

    const element = target.getElement();
    if (element) {
        element.querySelector('.restaurant-pin-3d')
            ?.classList.remove('is-selected');
    }

    if (selectedRestaurantMarker === target) {
        selectedRestaurantMarker = null;
    }
}

function highlightRestaurantMarker(layer) {
    if (selectedRestaurantMarker && selectedRestaurantMarker !== layer) {
        clearHighlightRestaurantMarker(selectedRestaurantMarker);
    }

    selectedRestaurantMarker = layer;

    const element = layer.getElement();

    if (element) {
        element.querySelector('.restaurant-pin-3d')
            ?.classList.add('is-selected');
    }
}

    function updateResults() {
        const keyword = searchInput.value.trim().toLowerCase();
        const activeRegions = Array.from(document.querySelectorAll('.region-list button.active'))
            .map(b => b.textContent.trim());
        const operational = operationalFilter.value;
        const price = priceFilter.value;
        const maxRadius = (userLocation && radiusSlider) ? Number(radiusSlider.value) : null;

        let filteredFeatures = allFeatures.filter(feature => {
            const info = feature.properties || {};
            const coords = feature.geometry && feature.geometry.coordinates;

            const matchSearch =
                (info.tempat || '').toLowerCase().includes(keyword) ||
                (info.alamat || '').toLowerCase().includes(keyword);

            const matchArea = activeRegions.length === 0 ||
                activeRegions.includes('Semua Wilayah') ||
                activeRegions.some(region => filterRegion(feature, region));

            let matchOperational = true;
            if (operational === '23') {
                matchOperational = isOpenAfter23(info.jam_buka) && !isOpen24Hours(info.jam_buka);
            } else if (operational === '00') {
                matchOperational = isOpen24Hours(info.jam_buka);
            }

            const matchPrice = filterPrice(info.harga_makanan, price);

            let matchRadius = true;
            if (maxRadius !== null && coords) {
                const jarak = hitungJarakMeter(userLocation.lat, userLocation.lng, coords[1], coords[0]);
                info._jarakMeter = jarak;
                matchRadius = jarak <= maxRadius;
            } else {
                delete info._jarakMeter;
            }

            return matchSearch && matchArea && matchOperational && matchPrice && matchRadius;
        });

        if (userLocation) {
            filteredFeatures.sort((a, b) => (a.properties._jarakMeter || 0) - (b.properties._jarakMeter || 0));
        } else {
            filteredFeatures.sort((a, b) =>
                formatNamaTempat(a.properties?.tempat).localeCompare(
                    formatNamaTempat(b.properties?.tempat),
                    'id',
                    { sensitivity: 'base' }
                )
            );
        }
        if (resultLayer) map.removeLayer(resultLayer);

        const buatClusterWilayah = (kelasCss) => L.markerClusterGroup({
            maxClusterRadius: 45,
            disableClusteringAtZoom: 15,
            showCoverageOnHover: false,
            spiderfyOnMaxZoom: false,
            iconCreateFunction: function (cluster) {
                return L.divIcon({
                    html: `<div class="cluster-badge ${kelasCss}">${cluster.getChildCount()}</div>`,
                    className: 'custom-cluster-wrapper',
                    iconSize: [38, 38]
                });
            }
        });

        const clusterBjm = buatClusterWilayah('cluster-rm-bjm');
        const clusterBjb = buatClusterWilayah('cluster-rm-bjb');
        const clusterMtp = buatClusterWilayah('cluster-rm-mtp');
        const clusterLain = buatClusterWilayah('cluster-rm-lain');

        const markerEntries = [];
        const bufferAktif = map.hasLayer(layerBuffer) && daftarPoligonBuffer.length > 0;

        filteredFeatures.forEach(feature => {
            const coords = feature.geometry?.coordinates;
            if (!coords) {
                markerEntries.push(null);
                return;
            }

            const wilayah = deteksiWilayah(feature);
            const masukBuffer = !bufferAktif || titikDalamBuffer(feature);

            const marker = L.marker([coords[1], coords[0]], {
                icon: buatIkonRumahMakan3D(wilayah),
                opacity: masukBuffer ? 1 : 0.28
            });

            if (!masukBuffer) {
                marker.on('add', function () {
                    const el = marker.getElement && marker.getElement();
                    if (el) el.classList.add('rm-diluar-buffer');
                });
            }

            createPopup(feature, marker);

            marker.on('click', function () {
                highlightRestaurantMarker(marker);
            });

            marker.on('popupclose', function () {
                clearHighlightRestaurantMarker(marker);
            });

            let targetCluster = clusterLain;
            if (wilayah === 'Banjarmasin') targetCluster = clusterBjm;
            else if (wilayah === 'Banjarbaru') targetCluster = clusterBjb;
            else if (wilayah === 'Martapura') targetCluster = clusterMtp;

            targetCluster.addLayer(marker);
            markerEntries.push({ marker, targetCluster });
        });

        resultLayer = L.layerGroup([clusterBjm, clusterBjb, clusterMtp, clusterLain]).addTo(map);

        const showAllRegions =
            activeRegions.length === 0 ||
            activeRegions.includes('Semua Wilayah');

        const toggleSubLayer = (subLayer, tampil) => {
            if (tampil && !layerKosKantor.hasLayer(subLayer)) {
                layerKosKantor.addLayer(subLayer);
            } else if (!tampil && layerKosKantor.hasLayer(subLayer)) {
                layerKosKantor.removeLayer(subLayer);
            }
        };

        toggleSubLayer(kkBjm, showAllRegions || activeRegions.includes('Banjarmasin'));
        toggleSubLayer(kkBjb, showAllRegions || activeRegions.includes('Banjarbaru'));
        toggleSubLayer(kkMtp, showAllRegions || activeRegions.includes('Martapura'));
        toggleSubLayer(kkLain, showAllRegions);

resultCount.textContent = `${filteredFeatures.length} lokasi`;
resultList.innerHTML = '';

filteredFeatures.forEach((feature, index) => {
    const item = document.createElement('button');
    item.className = 'result-item';
    const labelJarak = feature.properties._jarakMeter !== undefined
        ? ` (${formatJarak(feature.properties._jarakMeter)})`
        : '';
    item.textContent = `${feature.properties.tempat ? formatNamaTempat(feature.properties.tempat) : 'Tanpa Nama'}${labelJarak}`;
    item.addEventListener('click', () => {
        const entry = markerEntries[index];
        if (!entry) return;

        entry.targetCluster.zoomToShowLayer(entry.marker, () => {
            highlightRestaurantMarker(entry.marker);
            entry.marker.openPopup();
        });
    });
    resultList.appendChild(item);
});

if (filteredFeatures.length === 0) {
    const message = document.createElement('p');
    message.className = 'no-result';
    message.style.padding = '8px';
    message.style.fontSize = '11px';
    message.textContent = userLocation
        ? 'Tidak ada rumah makan dalam radius ini. Coba geser slider radius lebih besar.'
        : 'Rumah makan tidak ditemukan.';
       resultList.appendChild(message);
    }
}

async function muatDatasetPeta(kodeDataset, isFirstLoad = false) {
    try {
        await batasWilayahSiap;

        const cfg = DATASET_CONFIG[kodeDataset] || DATASET_CONFIG.semua;

        if (legendLabel) {
            legendLabel.textContent = cfg.label;
        }

        map.removeLayer(layerKosKantor);
        map.removeLayer(layerBuffer);

        if (kodeDataset === 'dekat200m') {
            layerKosKantor.addTo(map);
            layerBuffer.addTo(map);
        }

        const res = await fetch(cfg.url);

        if (!res.ok) {
            throw new Error(`File ${cfg.url} tidak ditemukan`);
        }

        const data = await res.json();

        allFeatures = data.features || [];

        if (isFirstLoad) {
            const params = new URLSearchParams(window.location.search);
            const selectedRegions = (params.get('wilayah') || '')
                .split(',')
                .filter(Boolean)
                .map(region => region.toLowerCase());

            const keywordFromHome = params.get('cari');

            if (selectedRegions.length > 0) {
                regionButtons.forEach(button => {
                    const regionName = button.textContent.trim().toLowerCase();

                    button.classList.toggle(
                        'active',
                        selectedRegions.includes(regionName)
                    );
                });

                const boundsGabungan = L.latLngBounds([]);

                if (selectedRegions.includes('banjarmasin')) {
                    layerBanjarmasin.addTo(map);
                    if (layerBanjarmasin.getBounds().isValid()) {
                        boundsGabungan.extend(layerBanjarmasin.getBounds());
                    }
                }
                if (selectedRegions.includes('banjarbaru')) {
                    layerBanjarbaru.addTo(map);
                    if (layerBanjarbaru.getBounds().isValid()) {
                        boundsGabungan.extend(layerBanjarbaru.getBounds());
                    }
                }
                if (selectedRegions.includes('martapura')) {
                    layerMartapura.addTo(map);
                    if (layerMartapura.getBounds().isValid()) {
                        boundsGabungan.extend(layerMartapura.getBounds());
                    }
                }

                if (boundsGabungan.isValid()) {
                    setTimeout(() => {
                        map.fitBounds(boundsGabungan, {
                            padding: [30, 30],
                            maxZoom: 13
                        });
                    }, 550);
                }
            } else {
                regionButtons.forEach(button => {
                    const regionName = button.textContent.trim().toLowerCase();

                    button.classList.toggle(
                        'active',
                        regionName === 'semua wilayah'
                    );
                });
            }

            if (keywordFromHome) {
                searchInput.value = keywordFromHome;
            }

            if (emptyResult) emptyResult.remove();

            resultSection.appendChild(dropdown);
        }
        updateResults();

    } catch (err) {
        console.error('Gagal memuat GeoJSON:', err);
    }
}

    if (datasetSelect) {
        datasetSelect.addEventListener('change', (e) => muatDatasetPeta(e.target.value, false));
    }
    searchInput.addEventListener('input', updateResults);
    regionButtons.forEach(button => {
        button.addEventListener('click', function () {
            regionButtons.forEach(item => item.classList.remove('active'));
            this.classList.add('active');

            const selectedRegion = this.textContent.trim();

            zoomToRegion(selectedRegion);
            updateResults();
        });
    });
    operationalFilter.addEventListener('change', updateResults);
    priceFilter.addEventListener('change', updateResults);

    const toggleSidebar = document.getElementById('toggleSidebar');
    const containerPeta = document.querySelector('.container');

    if (toggleSidebar && containerPeta) {
        toggleSidebar.addEventListener('click', function () {
            containerPeta.classList.toggle('sidebar-collapsed');

            const sidebarTertutup =
                containerPeta.classList.contains('sidebar-collapsed');

            this.innerHTML = sidebarTertutup ? '&gt;' : '&lt;';

            this.setAttribute(
                'aria-label',
                sidebarTertutup ? 'Tampilkan sidebar' : 'Sembunyikan sidebar'
            );

            setTimeout(() => {
                map.invalidateSize(true);
            }, 400);
        });
    }

    muatDatasetPeta('semua', true);

    setTimeout(() => {
        map.invalidateSize({ pan: false });
    }, 500);
}

const tombolTema = document.querySelectorAll('.theme-toggle');

function aturTema(mode) {
    document.body.classList.toggle('dark-mode', mode === 'dark');
    localStorage.setItem('geofood-theme', mode);

    if (layerMaskOSM) {
        layerMaskOSM.setStyle({
            fillColor: mode === 'dark' ? '#182235' : '#e5e7eb'
        });
    }

    tombolTema.forEach(tombol => {
        tombol.textContent = mode === 'dark' ? '☀️' : '🌙';
        tombol.setAttribute(
            'aria-label',
            mode === 'dark' ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'
        );
    });
}

// Terapkan tema yang tersimpan
aturTema(localStorage.getItem('geofood-theme') || 'light');

// Tombol pergantian tema
tombolTema.forEach(tombol => {
    tombol.addEventListener('click', () => {
        const modeGelap = document.body.classList.contains('dark-mode');
        aturTema(modeGelap ? 'light' : 'dark');
    });
});

const tableCard = document.querySelector('.table-card');

if (tableCard) {
    let daftarFeatures = [];

    const batasTabelSiap = Promise.all([
        fetch('data/batas_bjm.geojson'),
        fetch('data/batas_bjb.geojson'),
        fetch('data/martapura.geojson')
    ])
    .then(async responses => {
        if (responses.some(r => !r.ok)) {
            throw new Error('Gagal memuat file batas wilayah');
        }
        return Promise.all(responses.map(r => r.json()));
    })
    .then(([bjm, bjb, mtp]) => {
        layerBanjarmasin = L.geoJSON(bjm);
        layerBanjarbaru = L.geoJSON(bjb);
        layerMartapura = L.geoJSON(mtp);
    })
    .catch(err => {
        console.error('Gagal memuat batas tabel:', err);
        return false;
    });

    const searchListInput = document.getElementById('searchRestaurant');
    const regionFilterBtns = document.querySelectorAll('.region-filter-list button');
    const filterHoursSelect = document.getElementById('filterHours');
    const filterPriceSelect = document.getElementById('filterPrice');
    const sortSelect = document.getElementById('sortRestaurant');
    const resetBtn = document.getElementById('resetFilter');

    const tableCountSpan = document.querySelector('.table-heading span');
    const datasetStatus = document.querySelector('.dataset-status');
    const emptyTableBox = document.querySelector('.empty-table');
    const tableElement = document.querySelector('.table-scroll table');

    let tbody = null;

    if (!tableElement) {
        console.error('Elemen tabel tidak ditemukan!');
    } else {
        tbody = tableElement.querySelector('tbody');

        if (!tbody) {
            tbody = document.createElement('tbody');
            tableElement.appendChild(tbody);
        }
    }

    function renderTabelDaftar() {
        if (!tbody) return;
        const keyword = searchListInput.value.trim().toLowerCase();

        const activeBtn = document.querySelector(
            '.region-filter-list button.selected'
        );

        const selectedRegion = activeBtn
            ? activeBtn.textContent.trim()
            : 'Semua wilayah';

        const hoursVal = filterHoursSelect.value;
        const priceVal = filterPriceSelect.value;
        const sortVal = sortSelect.value;

        let hasil = daftarFeatures.filter(f => {

            const p = f.properties || {};

            const matchSearch =
                (p.tempat || '').toLowerCase().includes(keyword) ||
                (p.alamat || '').toLowerCase().includes(keyword);

            const matchReg = filterRegion(f, selectedRegion);

            let matchHours = true;

            if (hoursVal === '23') {
                matchHours = isOpenAfter23(p.jam_buka) &&
                            !isOpen24Hours(p.jam_buka);
            }

            if (hoursVal === '24') {
                matchHours = isOpen24Hours(p.jam_buka);
            }

            const matchPrice = filterPrice(p.harga_makanan, priceVal);

            return matchSearch && matchReg && matchHours && matchPrice;
        });

        hasil.sort((a, b) => {

            const pa = a.properties || {};
            const pb = b.properties || {};

            if (sortVal === 'name') {
                return (pa.tempat || '').localeCompare(pb.tempat || '');
            }

            if (sortVal === 'price') {
                return (pa.harga_makanan || '').localeCompare(
                    pb.harga_makanan || '',
                    'id',
                    { numeric: true }
                );
            }

            return (pa.jam_buka || '').localeCompare(pb.jam_buka || '');
        });

        tbody.innerHTML = '';
        tbody.style.fontFamily = 'inherit';
        tbody.style.fontSize = 'inherit';

        hasil.forEach(f => {

            const p = f.properties || {};
            const tr = document.createElement('tr');

            const tdNama = document.createElement('td');
            tdNama.style.padding = '10px';
            tdNama.style.borderBottom = '1px solid #edf0f4';
            tdNama.style.fontSize = '11px';

            const strong = document.createElement('strong');
            strong.textContent = formatNamaTempat(p.tempat);
            tdNama.appendChild(strong);

            if (p.link) {
                const br = document.createElement('br');
                const link = document.createElement('a');

                link.href = p.link;
                link.target = '_blank';
                link.rel = 'noopener noreferrer';
                link.textContent = 'Buka Maps ↗';
                link.style.color = '#315f9d';
                link.style.fontSize = '10px';

                tdNama.append(br, link);
            }

            tr.appendChild(tdNama);

            [
                p.alamat || '-',
                deteksiWilayah(f),
                p.jam_buka || '-',
                p.harga_makanan || '-'
            ].forEach(value => {

                const td = document.createElement('td');
                td.style.padding = '10px';
                td.style.borderBottom = '1px solid #edf0f4';
                td.style.fontSize = '11px';
                td.textContent = value;

                tr.appendChild(td);
            });

            tbody.appendChild(tr);
        });

        tableCountSpan.textContent =
            `${hasil.length} dari ${daftarFeatures.length} record`;

        if (emptyTableBox) {
            emptyTableBox.style.display =
                hasil.length === 0 ? 'block' : 'none';
        }
    }

    fetch('data/dataset_final.geojson')
        .then(res => {
            if (!res.ok) {
                throw new Error('File dataset_final.geojson tidak ditemukan');
            }

            return res.json();
        })
        .then(data => {

            daftarFeatures = data.features || [];

            if (datasetStatus) {
                datasetStatus.innerHTML =
                    `<span style="background:#10b981;"></span> ${daftarFeatures.length} data rumah makan dimuat`;

                datasetStatus.style.background = '#eaf7f1';
                datasetStatus.style.borderColor = '#10b981';
                datasetStatus.style.color = '#166534';
            }

            renderTabelDaftar();

            batasTabelSiap.then(() => {
                renderTabelDaftar();
            });
        })

        .catch(err => {

            console.error('Gagal memuat daftar:', err);

            if (datasetStatus) {
                datasetStatus.textContent = 'Gagal memuat dataset';
            }

            tableCountSpan.textContent = 'Data gagal dimuat';
        });

    searchListInput.addEventListener('input', renderTabelDaftar);

    regionFilterBtns.forEach(btn => {
        btn.addEventListener('click', function () {

            regionFilterBtns.forEach(b => b.classList.remove('selected'));

            this.classList.add('selected');

            renderTabelDaftar();
        });
    });

    filterHoursSelect.addEventListener('change', renderTabelDaftar);
    filterPriceSelect.addEventListener('change', renderTabelDaftar);
    sortSelect.addEventListener('change', renderTabelDaftar);

    resetBtn.addEventListener('click', () => {
        searchListInput.value = '';
        filterHoursSelect.value = '';
        filterPriceSelect.value = '';
        sortSelect.value = 'name';

        filterHoursSelect.dispatchEvent(new Event('change'));
        filterPriceSelect.dispatchEvent(new Event('change'));
        sortSelect.dispatchEvent(new Event('change'));

        regionFilterBtns.forEach((b, i) => {
            b.classList.toggle('selected', i === 0);
        });

        renderTabelDaftar();
    });
}

document.querySelectorAll('.select-wrapper').forEach(wrapper => {
    const select = wrapper.querySelector('select');
    if (!select) return;

    select.style.display = 'none';

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'custom-select-trigger';
    trigger.textContent = select.options[select.selectedIndex]?.textContent || '';

    const menu = document.createElement('div');
    menu.className = 'custom-select-menu';

    const syncUI = () => {
        trigger.textContent = select.options[select.selectedIndex]?.textContent || '';
        menu.querySelectorAll('.custom-select-option').forEach(optBtn => {
            optBtn.classList.toggle('selected', optBtn.dataset.value === select.value);
        });
    };

    Array.from(select.options).forEach(option => {
        const optBtn = document.createElement('button');
        optBtn.type = 'button';
        optBtn.className = 'custom-select-option';
        optBtn.dataset.value = option.value;
        optBtn.textContent = option.textContent;
        if (option.selected) optBtn.classList.add('selected');

        optBtn.addEventListener('click', () => {
            select.value = option.value;
            syncUI();
            wrapper.classList.remove('open');
            select.dispatchEvent(new Event('change', { bubbles: true }));
        });

        menu.appendChild(optBtn);
    });

    trigger.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = wrapper.classList.contains('open');
        document.querySelectorAll('.select-wrapper.open').forEach(w => w.classList.remove('open'));
        if (!isOpen) wrapper.classList.add('open');
    });

    select.addEventListener('change', syncUI);

    wrapper.appendChild(trigger);
    wrapper.appendChild(menu);
});

document.addEventListener('click', () => {
    document.querySelectorAll('.select-wrapper.open').forEach(w => w.classList.remove('open'));
});

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        document.querySelectorAll('.select-wrapper.open').forEach(w => w.classList.remove('open'));
    }
});