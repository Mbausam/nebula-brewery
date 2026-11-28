// The project as a set of files: version numbers that agree, and no file pointing at one that is
// not there. The game has no build step, so nothing else would notice a broken path before a player did.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { VERSION, ISSUES_URL } from '../js/version.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (path) => readFileSync(resolve(ROOT, path), 'utf8');
function files(dir, pattern) {
    return readdirSync(resolve(ROOT, dir), { withFileTypes: true }).flatMap((f) => {
        const path = dir + '/' + f.name;
        return f.isDirectory() ? files(path, pattern) : pattern.test(f.name) ? [path] : [];
    });
}

test('the version is the same everywhere it is written', () => {
    const pkg = JSON.parse(read('package.json'));
    const meta = /<meta name="nb-version" content="([^"]+)">/.exec(read('index.html'));
    assert.equal(pkg.version, VERSION, 'package.json and js/version.js');
    assert.equal(meta && meta[1], VERSION, 'index.html and js/version.js');
    assert.ok(read('index.html').includes(ISSUES_URL), 'the failure screen in index.html and js/version.js point at different places');
});

test('the project has no dependencies to install', () => {
    const pkg = JSON.parse(read('package.json'));
    assert.equal(pkg.dependencies, undefined);
    assert.equal(pkg.devDependencies, undefined);
    assert.equal(existsSync(resolve(ROOT, 'node_modules')), false);
});

test('every import points at a file that exists', () => {
    const missing = [];
    for (const file of [...files('js', /\.js$/), ...files('tools', /\.mjs$/), ...files('tests', /\.js$/)]) {
        const src = read(file);
        /* import x from '…', import '…', and in the game's own code import('…'). The tools also hold
           import('…') inside text they run in the browser, where paths start from the page instead. */
        const pattern = file.startsWith('js/') ? /(?:from\s+|import\s*\(\s*|import\s+)(['"])(\.{1,2}\/[^'"]+)\1/g : /(?:from\s+|^import\s+)(['"])(\.{1,2}\/[^'"]+)\1/gm;
        for (const m of src.matchAll(pattern)) {
            if (!existsSync(resolve(ROOT, dirname(file), m[2]))) missing.push(`${file} imports ${m[2]}`);
        }
    }
    assert.deepEqual(missing, []);
});

test('the game never imports by absolute path (the site is served from a sub-folder)', () => {
    const found = [];
    for (const file of files('js', /\.js$/)) {
        for (const m of read(file).matchAll(/(?:from\s+|import\s*\(\s*)(['"])(\/[^'"]*)\1/g)) found.push(`${file} imports ${m[2]}`);
    }
    assert.deepEqual(found, []);
});

test('everything the page and the stylesheet ask for is there', () => {
    const missing = [];
    const page = read('index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, (tag) => tag.slice(0, tag.indexOf('>') + 1));     /* tags, not the code inside them */
    for (const m of page.matchAll(/(?:href|src)="([^"#]+)"/g)) {
        if (/^(https?:|data:|mailto:)/.test(m[1])) continue;
        if (!existsSync(resolve(ROOT, m[1]))) missing.push('index.html asks for ' + m[1]);
    }
    for (const sheet of files('css', /\.css$/)) {
        for (const m of read(sheet).matchAll(/url\((['"]?)([^'")]+)\1\)/g)) {
            if (/^(https?:|data:)/.test(m[2])) continue;
            if (!existsSync(resolve(ROOT, dirname(sheet), m[2]))) missing.push(`${sheet} asks for ${m[2]}`);
        }
    }
    assert.deepEqual(missing, []);
});

test('the licence is the MIT text GitHub recognises', () => {
    const text = read('LICENSE');
    assert.ok(text.startsWith('MIT License\n') || text.startsWith('MIT License\r\n'));
    assert.ok(text.includes('Permission is hereby granted, free of charge, to any person obtaining a copy'));
});
