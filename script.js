// KONFIGURASI DATASET GEOJSON SESUAI ISI FOLDER data/
const DATASET_CONFIG = {
    semua: {
        url: 'data/data_merged_rumahmakan.geojson',
        label: 'Semua Rumah Makan'
    },
    dekat200m: {
        url: 'data/clipped_rumahmakan_200m.geojson',
        label: 'Dekat Kos & Perkantoran (200m)'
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
        // Mencakup Antasan Senor, Keraton, Tanjung Rema, hingga Sekumpul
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

    if (selectedPrice === '15000') {
        // Menampilkan kategori harga terjangkau (mulai Rp15.000 - Rp25.000)
        return limit <= 25000;
    }

    if (selectedPrice === '25000') {
        // Menampilkan kategori menengah (Rp25.000 - Rp50.000)
        return limit > 25000 && limit <= 50000;
    }

    if (selectedPrice === '50000') {
        // Menampilkan kategori di atas Rp50.000
        return limit > 50000;
    }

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

    // Layer Tambahan Referensi Kos/Kantor & Buffer 200m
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
                    l.bindPopup(`<b>${p.name || p.tempat || 'Kos / Perkantoran'}</b><br>${p.alamat || ''}`);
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

    // Kontrol Layer di Pojok Kanan Atas Peta
    L.control.layers(
        { "OpenStreetMap": osm },
        {
            "Titik Kos & Perkantoran": layerKosKantor,
            "Radius Buffer 200m": layerBuffer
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

    const dropdown = document.createElement('details');
    dropdown.className = 'result-dropdown';
    const dropdownTitle = document.createElement('summary');
    dropdownTitle.textContent = 'Lihat Daftar Rumah Makan';
    const resultList = document.createElement('div');
    resultList.className = 'result-list';
    dropdown.appendChild(dropdownTitle);
    dropdown.appendChild(resultList);

    function createPopup(feature, layer) {
        const info = feature.properties || {};
        layer.bindPopup(`
            <b>${info.tempat || '-'}</b><br>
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

        const filteredFeatures = allFeatures.filter(feature => {
            const info = feature.properties || {};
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
            return matchSearch && matchArea && matchOperational && matchPrice;
        });

        if (resultLayer) map.removeLayer(resultLayer);

        // Pin Marker Biru Standar Leaflet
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
            item.textContent = feature.properties.tempat || 'Tanpa Nama';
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
            message.textContent = 'Rumah makan tidak ditemukan.';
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

// =========================================================================
// 2. LOGIKA HALAMAN DAFTAR RUMAH MAKAN (daftar.html)
// =========================================================================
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

    const tbody = document.createElement('tbody');
    tableElement.appendChild(tbody);

    function renderTabelDaftar() {
        const keyword = searchListInput.value.trim().toLowerCase();
        const activeBtn = document.querySelector('.region-filter-list button.selected');
        const selectedRegion = activeBtn ? activeBtn.textContent.trim() : 'Semua wilayah';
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
            if (hoursVal === '23') matchHours = isOpenAfter23(p.jam_buka);
            if (hoursVal === '24') matchHours = isOpen24Hours(p.jam_buka);

            const matchPrice = filterPrice(p.harga_makanan, priceVal);
            return matchSearch && matchReg && matchHours && matchPrice;
        });

        hasil.sort((a, b) => {
            const pa = a.properties || {};
            const pb = b.properties || {};
            if (sortVal === 'name') return (pa.tempat || '').localeCompare(pb.tempat || '');
            if (sortVal === 'price') return (pa.harga_makanan || 'zzz').localeCompare(pb.harga_makanan || 'zzz');
            return (pa.jam_buka || '').localeCompare(pb.jam_buka || '');
        });

        tbody.innerHTML = '';
        hasil.forEach(f => {
            const p = f.properties || {};
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td style="padding:10px;border-bottom:1px solid #edf0f4;font-size:11px;">
                    <strong>${p.tempat || '-'}</strong><br>
                    ${p.link ? `<a href="${p.link}" target="_blank" style="color:#315f9d;font-size:10px;">Buka Maps ↗</a>` : ''}
                </td>
                <td style="padding:10px;border-bottom:1px solid #edf0f4;font-size:11px;">${p.alamat || '-'}</td>
                <td style="padding:10px;border-bottom:1px solid #edf0f4;font-size:11px;">${deteksiWilayah(f)}</td>
                <td style="padding:10px;border-bottom:1px solid #edf0f4;font-size:11px;">${p.jam_buka || '-'}</td>
                <td style="padding:10px;border-bottom:1px solid #edf0f4;font-size:11px;">${p.harga_makanan || '-'}</td>
            `;
            tbody.appendChild(tr);
        });

        tableCountSpan.textContent = `${hasil.length} dari ${daftarFeatures.length} record`;
    }

    fetch('data/data_merged_rumahmakan.geojson')
        .then(res => res.json())
        .then(data => {
            daftarFeatures = data.features || [];
            if (emptyTableBox) emptyTableBox.style.display = 'none';
            if (datasetStatus) {
                datasetStatus.innerHTML = `<span style="background:#10b981;"></span> ${daftarFeatures.length} dataset dimuat`;
                datasetStatus.style.background = '#eaf7f1';
                datasetStatus.style.borderColor = '#10b981';
                datasetStatus.style.color = '#166534';
            }
            renderTabelDaftar();
        })
        .catch(err => console.error('Gagal memuat daftar:', err));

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
        regionFilterBtns.forEach((b, i) => b.classList.toggle('selected', i === 0));
        renderTabelDaftar();
    });
}