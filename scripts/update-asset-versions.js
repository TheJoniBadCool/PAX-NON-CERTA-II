// Run with --check to verify versions, or without arguments to update them.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const htmlPath = path.join(root, 'PaxNonCerta.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const assets = /(<(?:script\s+src|link\s+rel="stylesheet"\s+href)=")((?:js\/[^"?]+\.js|styles\.css))(?:\?v=[^"]*)?(")/g;
let count = 0;
const updated = html.replace(assets, (match, prefix, asset, suffix) => {
    count++;
    const hash = crypto.createHash('sha256')
        .update(fs.readFileSync(path.join(root, asset)))
        .digest('hex').slice(0, 16);
    return `${prefix}${asset}?v=${hash}${suffix}`;
});

if (!count) throw new Error('No local assets found in PaxNonCerta.html');
if (process.argv.slice(2).some(arg => arg !== '--check')) {
    throw new Error('Usage: node scripts/update-asset-versions.js [--check]');
}
if (process.argv.includes('--check')) {
    if (html !== updated) {
        console.error('Asset versions are stale. Run node scripts/update-asset-versions.js and commit PaxNonCerta.html.');
        process.exitCode = 1;
    } else {
        console.log(`Verified ${count} local asset versions.`);
    }
} else if (html !== updated) {
    fs.writeFileSync(htmlPath, updated);
    console.log(`Updated ${count} local asset versions.`);
} else {
    console.log(`All ${count} local asset versions are current.`);
}
