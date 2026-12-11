const searchForm = document.getElementById('searchForm');

if (searchForm) {
    searchForm.addEventListener('submit', function(event) {
        event.preventDefault();

        const keyword = document.getElementById('searchInput').value.trim();

        const selectedRegions = Array.from(
            document.querySelectorAll('.region-options input:checked')
        ).map(input => input.value.toLowerCase());

        const params = new URLSearchParams();

        if (keyword) {
            params.set('cari', keyword);
        }

        if (selectedRegions.length > 0) {
            params.set('wilayah', selectedRegions.join(','));
        }

        window.location.href = 'peta.html?' + params.toString();
    });
}

/* DARK MODE GEOFOOD */
const tombolTema = document.querySelectorAll('.theme-toggle');

function aturTema(mode) {
    document.body.classList.toggle('dark-mode', mode === 'dark');
    localStorage.setItem('geofood-theme', mode);

    tombolTema.forEach(tombol => {
        tombol.textContent = mode === 'dark' ? '☀️' : '🌙';
        tombol.setAttribute(
            'aria-label',
            mode === 'dark' ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'
        );
    });
}

aturTema(localStorage.getItem('geofood-theme') || 'light');

tombolTema.forEach(tombol => {
    tombol.addEventListener('click', () => {
        const modeGelap = document.body.classList.contains('dark-mode');
        aturTema(modeGelap ? 'light' : 'dark');
    });
});