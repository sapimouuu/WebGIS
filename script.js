// KONFIGURASI DATASET GEOJSON SESUAI ISI FOLDER data/
const DATASET_CONFIG = {
    semua: {
        url: 'data/dataset_final.geojson',
        label: 'Semua Rumah Makan'
    },
    dekat200m: {
        url: 'data/clipped_rumahmakan_200m.geojson',
        label: 'Dekat Kos, Kampus & Perkantoran (200m)'
    },
    jam11: {
        url: 'data/data_rumahmakan_diatasjam11.geojson',
        label: 'Buka di Atas Jam 11 Malam'
    },
    harga25k: {
        url: 'data/data_dibawah_25ribu.geojson',
        label: 'Harga Terjangkau (< Rp25.000)'
    }
};

// RUMUS HAVERSINE: MENGHITUNG JARAK (METER) ANTARA 2 TITIK KOORDINAT
function hitungJarakMeter(lat1, lon1, lat2, lon2) {
    const R = 6371000; // Radius bumi dalam meter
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

// FUNGSI HELPER FILTER & PARSING
function filterRegion(feature, region) {
    if (!region || region === 'Semua Wilayah' || region === 'Semua wilayah') return true;

    const address = (feature.properties.alamat || '').toLowerCase();
    const coords = feature.geometry && feature.geometry.coordinates;
    const lng = coords ? coords[0] : 0;
    const lat = coords ? coords[1] : 0;

    if (region === 'Banjarmasin') {
        return address.includes('banjarmasin') || (lng < 114.66);
    }

    if (region === 'Martapura') {
        return address.includes('martapura') ||
               (lng >= 114.825 && lat >= -3.436);
    }

    if (region === 'Banjarbaru') {
        const isMartapuraArea = address.includes('martapura') || (lng >= 114.825 && lat >= -3.436);
        if (isMartapuraArea) return false;

        return address.includes('banjarbaru') ||
               address.includes('banjar baru') ||
               (lng >= 114.66 && lat < -3.40);
    }

    return true;
}

function isOpen24Hours(hours) {
    return (hours || '').toLowerCase().includes('buka 24 jam');
}

function isOpenAfter23(hours) {
    const text = (hours || '').trim();
    if (isOpen24Hours(text)) return true;

    const match = text.match(/(\d{1,2})[.:](\d{2})\s*[–—-]\s*(\d{1,2})[.:](\d{2})/);
    if (!match) return false;

    const start = Number(match[1]) * 60 + Number(match[2]);
    let end = Number(match[3]) * 60 + Number(match[4]);
    if (end <= start) end += 1440;

    return start <= 1380 && end > 1380;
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

// =========================================================================
// 1. LOGIKA HALAMAN PETA (peta.html)
// =========================================================================
const mapElement = document.getElementById('map');

if (mapElement) {
    const map = L.map('map').setView([-3.355, 114.68], 11);

    const osm = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }).addTo(map);

    let allFeatures = [];
    let resultLayer;

    // Variabel State Lokasi Pengguna & Radius
    let userLocation = null; // { lat, lng }
    let userMarker = null;
    let userRadiusCircle = null;

    // Layer Tambahan Referensi Kos/Kampus/Kantor & Buffer 200m dari QGIS
    const layerKosKantor = L.layerGroup();
    const layerBuffer = L.layerGroup();

    fetch('data/ref_kantor_kos.geojson')
        .then(r => r.ok ? r.json() : null)
        .then(data => {
            if (!data) return;
            L.geoJSON(data, {
                pointToLayer: (f, latlng) => L.circleMarker(latlng, {
                    radius: 5, fillColor: '#8b5cf6', color: '#fff', weight: 1, fillOpacity: 0.85
                }),
                onEachFeature: (f, l) => {
                    const p = f.properties || {};
                    l.bindPopup(`<b>${p.name || p.tempat || 'Kos / Kampus / Perkantoran'}</b><br>${p.alamat || ''}`);
                }
            }).addTo(layerKosKantor);
        });

    fetch('data/buffer_ref_kantor_kos.geojson')
        .then(r => r.ok ? r.json() : null)
        .then(data => {
            if (!data) return;
            L.geoJSON(data, {
                style: { color: '#ef4444', weight: 1.5, fillColor: '#ef4444', fillOpacity: 0.12 }
            }).addTo(layerBuffer);
        });

    // ========================================
    // LAYER BATAS WILAYAH
    // ========================================

    const layerBanjarmasin = L.geoJSON(null, {
        style: {
            color: '#2563eb',
            weight: 2,
            fillColor: '#2563eb',
            fillOpacity: 0.10
        }
    });

    const layerBanjarbaru = L.geoJSON(null, {
        style: {
            color: '#16a34a',
            weight: 2,
            fillColor: '#16a34a',
            fillOpacity: 0.10
        }
    });

    const layerMartapura = L.geoJSON(null, {
        style: {
            color: '#f59e0b',
            weight: 2,
            fillColor: '#f59e0b',
            fillOpacity: 0.10
        }
    });

    // Memuat GeoJSON batas wilayah
    fetch('data/batas_bjm.geojson')
        .then(res => {
            if (!res.ok) throw new Error('File batas Banjarmasin tidak ditemukan');
            return res.json();
        })
        .then(data => layerBanjarmasin.addData(data))
        .catch(err => console.error(err));

    fetch('data/batas_bjb.geojson')
        .then(res => {
            if (!res.ok) throw new Error('File batas Banjarbaru tidak ditemukan');
            return res.json();
        })
        .then(data => layerBanjarbaru.addData(data))
        .catch(err => console.error(err));

    fetch('data/martapura.geojson')
        .then(res => {
            if (!res.ok) throw new Error('File batas Martapura tidak ditemukan');
            return res.json();
        })
        .then(data => layerMartapura.addData(data))
        .catch(err => console.error(err));

    // ========================================
    // KONTROL LAYER PETA
    // ========================================

    L.control.layers(
        {
            "OpenStreetMap": osm
        },
        {
            "Batas Kota Banjarmasin": layerBanjarmasin,
            "Batas Kota Banjarbaru": layerBanjarbaru,
            "Batas Kecamatan Martapura": layerMartapura,
            "Titik Kos, Kampus, & Kantor": layerKosKantor,
            "Radius Buffer 200m (QGIS)": layerBuffer
        }
    ).addTo(map);


    // Elemen Sidebar
    const datasetSelect = document.getElementById('datasetSelect');
    const searchInput = document.getElementById('search');
    const regionButtons = document.querySelectorAll('.region-list button');
    const operationalFilter = document.getElementById('operasional');
    const priceFilter = document.getElementById('harga');
    const resultCount = document.querySelector('.result-header span');
    const resultSection = document.querySelector('.result-section');
    const emptyResult = document.querySelector('.empty-result');
    const legendLabel = document.getElementById('legendLabel');

    // Elemen Filter GPS & Radius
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

    // Fungsi Mengatur Titik Lokasi & Lingkaran Radius Pengguna
    function setUserPosition(lat, lng, labelPopup = 'Lokasi Anda Saat Ini') {
        userLocation = { lat, lng };
        const radiusMeter = radiusSlider ? Number(radiusSlider.value) : 1000;

        if (userMarker) map.removeLayer(userMarker);
        if (userRadiusCircle) map.removeLayer(userRadiusCircle);

        const userIcon = L.divIcon({
            className: 'user-pin-icon',
            html: `<div style="width:16px;height:16px;background:#ef4444;border:3px solid #fff;border-radius:50%;box-shadow:0 0 8px rgba(0,0,0,0.4);"></div>`,
            iconSize: [16, 16],
            iconAnchor: [8, 8]
        });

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

    // Event Klik Langsung di Peta (Bisa dipakai simulasi posisi kampus/kos saat demo!)
    map.on('click', (e) => {
        setUserPosition(e.latlng.lat, e.latlng.lng, 'Titik Lokasi Pilihan');
    });

    // Event Geser Slider Radius Jarak
    if (radiusSlider) {
        radiusSlider.addEventListener('input', () => {
            if (!userLocation) return;
            const radiusMeter = Number(radiusSlider.value);
            if (radiusValue) radiusValue.textContent = formatJarak(radiusMeter);
            if (userRadiusCircle) {
                userRadiusCircle.setRadius(radiusMeter);
            }
            updateResults();
        });
    }

    if (btnClearLocation) {
        btnClearLocation.addEventListener('click', clearUserPosition);
    }

    function createPopup(feature, layer) {
        const info = feature.properties || {};
        const jarakInfo = info._jarakMeter !== undefined
            ? `<span style="display:inline-block;margin-bottom:6px;padding:2px 6px;background:#dbeafe;color:#1e40af;border-radius:4px;font-size:11px;font-weight:600;">📏 ${formatJarak(info._jarakMeter)} dari lokasi Anda</span><br>`
            : '';

        layer.bindPopup(`
            <b>${info.tempat || '-'}</b><br>
            ${jarakInfo}
            ${info.alamat || '-'}<br><br>
            <b>Jam Operasional:</b> ${info.jam_buka || '-'}<br>
            <b>Kisaran Harga:</b> ${info.harga_makanan || '-'}<br><br>
            ${info.link ? `<a href="${info.link}" target="_blank">Lihat di Google Maps</a>` : ''}
        `);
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

            // Filter Jarak Radius jika lokasi aktif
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

        // Jika lokasi pengguna aktif, urutkan dari jarak paling dekat!
        if (userLocation) {
            filteredFeatures.sort((a, b) => (a.properties._jarakMeter || 0) - (b.properties._jarakMeter || 0));
        }

        if (resultLayer) map.removeLayer(resultLayer);

        resultLayer = L.geoJSON({
            type: 'FeatureCollection',
            features: filteredFeatures
        }, {
            onEachFeature: createPopup
        }).addTo(map);

        resultCount.textContent = `${filteredFeatures.length} lokasi`;
        resultList.innerHTML = '';

        filteredFeatures.forEach((feature, index) => {
            const item = document.createElement('button');
            item.className = 'result-item';
            const labelJarak = feature.properties._jarakMeter !== undefined
                ? ` (${formatJarak(feature.properties._jarakMeter)})`
                : '';
            item.textContent = `${feature.properties.tempat || 'Tanpa Nama'}${labelJarak}`;
            item.addEventListener('click', () => {
                const layer = resultLayer.getLayers()[index];
                map.setView(layer.getLatLng(), 16);
                layer.openPopup();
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

    function muatDatasetPeta(kodeDataset, isFirstLoad = false) {
        const cfg = DATASET_CONFIG[kodeDataset] || DATASET_CONFIG.semua;
        if (legendLabel) legendLabel.textContent = cfg.label;

        if (kodeDataset === 'dekat200m') {
            layerKosKantor.addTo(map);
            layerBuffer.addTo(map);
        }

        fetch(cfg.url)
            .then(res => {
                if (!res.ok) throw new Error(`File ${cfg.url} tidak ditemukan`);
                return res.json();
            })
            .then(data => {
                allFeatures = data.features || [];

                if (isFirstLoad) {
                    const params = new URLSearchParams(window.location.search);
                    const selectedRegions = (params.get('wilayah') || '').split(',').filter(Boolean);
                    const keywordFromHome = params.get('cari');

                    if (selectedRegions.length > 0) {
                        regionButtons.forEach(button => {
                            const regionName = button.textContent.trim().toLowerCase();
                            button.classList.toggle('active', selectedRegions.includes(regionName));
                        });
                    }
                    if (keywordFromHome) searchInput.value = keywordFromHome;
                    if (emptyResult) emptyResult.remove();
                    resultSection.appendChild(dropdown);
                }

                updateResults();
            })
            .catch(err => console.error('Gagal memuat GeoJSON:', err));
    }

    if (datasetSelect) {
        datasetSelect.addEventListener('change', (e) => muatDatasetPeta(e.target.value, false));
    }
    searchInput.addEventListener('input', updateResults);
    regionButtons.forEach(button => {
        button.addEventListener('click', function () {
            regionButtons.forEach(item => item.classList.remove('active'));
            this.classList.add('active');
            updateResults();
        });
    });
    operationalFilter.addEventListener('change', updateResults);
    priceFilter.addEventListener('change', updateResults);

    muatDatasetPeta('semua', true);
    setTimeout(() => map.invalidateSize(), 100);
}


/* =====================================================
   LOGIKA HALAMAN DAFTAR RUMAH MAKAN (daftar.html)
   Sumber data: dataset_final.geojson
===================================================== */

const tableCard = document.querySelector('.table-card');

if (tableCard) {

    let daftarFeatures = [];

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

    // Membuat tbody untuk menampilkan data
    let tbody = tableElement.querySelector('tbody');

    if (!tbody) {
        tbody = document.createElement('tbody');
        tableElement.appendChild(tbody);
    }

    // Menampilkan data sesuai filter
    function renderTabelDaftar() {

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
                matchHours = isOpenAfter23(p.jam_buka);
            }

            if (hoursVal === '24') {
                matchHours = isOpen24Hours(p.jam_buka);
            }

            const matchPrice = filterPrice(p.harga_makanan, priceVal);

            return matchSearch && matchReg && matchHours && matchPrice;
        });

        // Pengurutan data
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

        // Mengosongkan isi tabel sebelum menampilkan hasil baru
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
            strong.textContent = p.tempat || '-';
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

    // Memuat dataset terbaru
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

            document.fonts.ready.then(() => {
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

    // Event pencarian
    searchListInput.addEventListener('input', renderTabelDaftar);

    // Event filter wilayah
    regionFilterBtns.forEach(btn => {

        btn.addEventListener('click', function () {

            regionFilterBtns.forEach(b => b.classList.remove('selected'));

            this.classList.add('selected');

            renderTabelDaftar();
        });
    });

    // Event filter jam operasional
    filterHoursSelect.addEventListener('change', renderTabelDaftar);

    // Event filter harga
    filterPriceSelect.addEventListener('change', renderTabelDaftar);

    // Event pengurutan
    sortSelect.addEventListener('change', renderTabelDaftar);

    // Event reset filter
    resetBtn.addEventListener('click', () => {

        searchListInput.value = '';
        filterHoursSelect.value = '';
        filterPriceSelect.value = '';
        sortSelect.value = 'name';

        regionFilterBtns.forEach((b, i) => {
            b.classList.toggle('selected', i === 0);
        });

        renderTabelDaftar();
    });
}

/* =========================================
   HALAMAN DAFTAR RUMAH MAKAN
========================================= */

const restaurantTableBody = document.getElementById('restaurantTableBody');

if (restaurantTableBody) {

    const totalRestaurant = document.getElementById('totalRestaurant');
    const emptyTable = document.getElementById('emptyTable');

    let restaurantData = [];

    // Membaca dataset GeoJSON utama
    fetch('data/dataset_final.geojson')
        .then(response => {
            if (!response.ok) {
                throw new Error('Dataset GeoJSON tidak ditemukan');
            }
            return response.json();
        })
        .then(data => {

            restaurantData = data.features.map(feature => {

                const p = feature.properties || {};

                const alamat = p.alamat || '';

                // Menentukan wilayah berdasarkan alamat
                let wilayah = 'Kabupaten Banjar';

                if (alamat.toLowerCase().includes('banjarmasin')) {
                    wilayah = 'Banjarmasin';
                } else if (
                    alamat.toLowerCase().includes('banjarbaru') ||
                    alamat.toLowerCase().includes('banjar baru')
                ) {
                    wilayah = 'Banjarbaru';
                } else if (alamat.toLowerCase().includes('martapura')) {
                    wilayah = 'Martapura';
                }

                return {
                    nama: p.tempat || '-',
                    alamat: alamat || '-',
                    wilayah: wilayah,
                    jam: p.jam_buka || '-',
                    harga: p.harga_makanan || '-'
                };
            });

            tampilkanDaftar(restaurantData);

        })
        .catch(error => {
            console.error('Gagal memuat daftar rumah makan:', error);

            totalRestaurant.textContent = 'Data gagal dimuat';
            emptyTable.style.display = 'block';
        });


    // Menampilkan data ke tabel
    function tampilkanDaftar(data) {

        restaurantTableBody.innerHTML = '';

        totalRestaurant.textContent =
            `${data.length} dari ${restaurantData.length} record`;

        emptyTable.style.display = data.length === 0 ? 'block' : 'none';

        data.forEach(rumah => {

            const row = document.createElement('tr');

            [
                rumah.nama,
                rumah.alamat,
                rumah.wilayah,
                rumah.jam,
                rumah.harga
            ].forEach(value => {

                const cell = document.createElement('td');
                cell.textContent = value;
                row.appendChild(cell);

            });

            restaurantTableBody.appendChild(row);

        });
    }

}