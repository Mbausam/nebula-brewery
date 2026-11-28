/**
 * Nebula Brewery — icons
 * Hand-drawn line icons, one per building and a few for the interface.
 * They are drawn like neon tubes: a single stroke, glowing, no fills.
 */

const wrap = (body, vb = 32) =>
    `<svg viewBox="0 0 ${vb} ${vb}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const BUILDING_ICONS = {
    starCursor: wrap('<path d="M9 5v19l5-4.6 3.4 7.6 3-1.4-3.4-7.4 6.8-.4z"/><path d="M24.5 4.5v5M22 7h5"/>'),
    observatory: wrap('<path d="M6 25a10 10 0 0 1 20 0z"/><path d="M4 25h24"/><path d="M14.5 15.4 22 5.5l3 2.2-6 8.6"/><path d="M11 25v-4h4"/>'),
    cosmicDistillery: wrap('<circle cx="13" cy="21" r="7"/><path d="M10.2 14.6 11.6 8h2.8l1.4 6.6"/><path d="M13 8c0-5 12-5 12 2v6"/><path d="M22.5 16h5M22.5 19.5h5M22.5 23h5"/><path d="M8 21h10"/>'),
    nebulaFarm: wrap('<path d="M9 15a5 5 0 0 1 1.6-9.7A6.5 6.5 0 0 1 23 6.6 4.5 4.5 0 0 1 23.5 15z"/><path d="M7 20h18M5 24h22M9 28h14"/><path d="M16 15v5"/>'),
    pulsarEngine: wrap('<circle cx="16" cy="16" r="3.4"/><path d="M13.6 13.6 4 4M18.4 18.4 28 28"/><path d="M22.5 9.5a9.2 9.2 0 0 1 0 13M9.5 22.5a9.2 9.2 0 0 1 0-13"/><path d="M26 6a14 14 0 0 1 0 20M6 26A14 14 0 0 1 6 6" opacity=".5"/>'),
    blackHoleTap: wrap('<circle cx="15" cy="14" r="5.2"/><ellipse cx="15" cy="14" rx="12" ry="3.6" transform="rotate(-18 15 14)"/><path d="M24 21v3.5a2 2 0 0 0 4 0"/><path d="M19.6 18.4 24 21"/><path d="M26 28.5v.5"/>'),
    wormholePipeline: wrap('<ellipse cx="7" cy="16" rx="3.2" ry="9"/><ellipse cx="25" cy="16" rx="3.2" ry="9"/><path d="M7 7c6 5 12 5 18 0M7 25c6-5 12-5 18 0"/><path d="M13 16h6" stroke-dasharray="1.5 2.5"/>'),
    dysonSwarm: wrap('<circle cx="16" cy="16" r="4.4"/><path d="m16 3 2.6 1.5v3L16 9l-2.6-1.5v-3zM16 23l2.6 1.5v3L16 29l-2.6-1.5v-3zM27.3 9.5l2.6 1.5v3l-2.6 1.5-2.6-1.5v-3zM4.7 9.5l2.6 1.5v3l-2.6 1.5-2.6-1.5v-3zM27.3 16.5l2.6 1.5v3l-2.6 1.5-2.6-1.5v-3zM4.7 16.5l2.6 1.5v3l-2.6 1.5-2.6-1.5v-3z" opacity=".85"/>'),
    galacticBrewery: wrap('<circle cx="16" cy="16" r="2"/><path d="M16 11a5 5 0 0 1 5 5c0 5.5-4.5 9-10 9"/><path d="M16 21a5 5 0 0 1-5-5c0-5.5 4.5-9 10-9"/><path d="M26 12a11 11 0 0 0-5-5M6 20a11 11 0 0 0 5 5" opacity=".55"/>'),
    darkMatterSiphon: wrap('<circle cx="16" cy="12" r="8" stroke-dasharray="2 3.2"/><path d="M11 17.5 14.2 24h3.6L21 17.5"/><path d="M16 24v5"/><path d="M13 29h6"/>'),
    multiverseTap: wrap('<circle cx="11.5" cy="12" r="7"/><circle cx="20.5" cy="12" r="7"/><circle cx="16" cy="19.5" r="7"/><path d="M16 12.5v5" stroke-width="2.2"/>'),
};

export const UPGRADE_ICONS = {
    click: wrap('<path d="M13 14V7.5a2 2 0 0 1 4 0V15l5.4 1.3a3 3 0 0 1 2.2 3.6L23.4 26H13.6L9 19.6a1.9 1.9 0 0 1 3-2.3z"/><path d="M8.5 6.5 6.6 4.6M21.5 6.5l1.9-1.9M15 3.6V1.5"/>'),
    building: wrap('<circle cx="16" cy="16" r="4"/><path d="M16 4v4M16 24v4M4 16h4M24 16h4M7.5 7.5l2.8 2.8M21.7 21.7l2.8 2.8M24.5 7.5l-2.8 2.8M10.3 21.7l-2.8 2.8"/>'),
    global: wrap('<path d="m16 3 3.4 8.4L28 12l-6.5 5.8 2 8.7L16 22l-7.5 4.5 2-8.7L4 12l8.6-.6z"/>'),
    tech: wrap('<path d="M16 3c4.5 3.5 6.5 8.5 6 15l-3 3h-6l-3-3c-.5-6.5 1.500-11.5 6-15z"/><circle cx="16" cy="12.5" r="2.3"/><path d="M10 17.5 6 22l4.5.5M22 17.5l4 4.5-4.5.5M13.500 24.500 16 29l2.500-4.500"/>'),
};

export const UI_ICONS = {
    chart: wrap('<circle cx="16" cy="16" r="12.500"/><path d="m20.800 11.200-2.600 7-7 2.600 2.600-7z"/><circle cx="16" cy="16" r="1"/>'),
    ledger: wrap('<path d="M6 5.500h14a4 4 0 0 1 4 4v17H10a4 4 0 0 1-4-4z"/><path d="M6 22.500a4 4 0 0 1 4-4h14"/><path d="M11 10.500h8M11 14.500h5"/>'),
    settings: wrap('<path d="M5 9h13M23 9h4M5 16h4M14 16h13M5 23h10M20 23h7"/><circle cx="20.500" cy="9" r="2.500"/><circle cx="11.500" cy="16" r="2.500"/><circle cx="17.500" cy="23" r="2.500"/>'),
    bang: wrap('<circle cx="16" cy="16" r="2.500"/><path d="M16 3v6M16 23v6M3 16h6M23 16h6M6.800 6.800l4.200 4.200M21 21l4.200 4.200M25.200 6.800 21 11M11 21l-4.200 4.200"/>'),
    close: wrap('<path d="M7 7l18 18M25 7 7 25"/>'),
    down: wrap('<path d="m7 12 9 9 9-9"/>'),
    lock: wrap('<rect x="7" y="14" width="18" height="13" rx="3"/><path d="M11 14v-3.500a5 5 0 0 1 10 0V14"/>'),
    ship: wrap('<path d="M16 3c4 4.500 5.500 10 4.500 17h-9C10.500 13 12 7.500 16 3z"/><path d="M11.500 16 7 21.500l5 .5M20.500 16l4.500 5.500-5 .5M14 23.500l2 5 2-5"/><circle cx="16" cy="11.500" r="2"/>'),
    back: wrap('<path d="M19 6 9 16l10 10"/>'),
    star: wrap('<path d="M16 4c1 6.500 5.500 11 12 12-6.500 1-11 5.500-12 12-1-6.500-5.500-11-12-12 6.500-1 11-5.500 12-12z"/>'),
};
