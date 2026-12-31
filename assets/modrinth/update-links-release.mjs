// Writes links-release.json with the newest listed release-channel version of NeON on Modrinth, then points the footer's release
// link in description.md and preview.html at it. The GitHub pill in the footer shows that version and links to it.
// After a release: run this, rebuild the six links-* strips (see build.mjs), then push the strips and description.md together.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = dirname(fileURLToPath(import.meta.url));
const PROJECT_ID = 'RO9bFaqG'; // NeON on Modrinth. The id still resolves if the slug changes.
const get = async (path) => {
  const res = await fetch(`https://api.modrinth.com/v2${path}`, { headers: { 'user-agent': 'neon-modrinth-build' } });
  if (!res.ok) throw new Error(`Modrinth returned HTTP ${res.status} for ${path}`);
  return res.json();
};

const project = await get(`/project/${PROJECT_ID}`);
const versions = await get(`/project/${PROJECT_ID}/version`);
const release = versions
  .filter((v) => v.version_type === 'release' && (v.status ?? 'listed') === 'listed')
  .sort((a, b) => Date.parse(b.date_published) - Date.parse(a.date_published))[0];
if (!release) throw new Error(`no listed release-channel version of ${project.slug} on Modrinth`);

const label = {
  version: release.version_number,
  url: `https://modrinth.com/${project.project_type}/${project.slug}/version/${encodeURIComponent(release.version_number)}`,
  published: release.date_published,
};
const file = join(dir, 'links-release.json');
let previous = null;
try { previous = JSON.parse(readFileSync(file, 'utf8')).url ?? null; } catch { /* first run: no file yet */ }
writeFileSync(file, JSON.stringify(label, null, 2) + '\n');
console.log(`latest Modrinth release: ${label.version} (${label.url})`);

if (previous === label.url) {
  console.log('release link already current');
} else if (previous) {
  for (const name of ['description.md', 'preview.html']) {
    const path = join(dir, name);
    if (!existsSync(path)) continue;
    const text = readFileSync(path, 'utf8');
    if (text.includes(previous)) {
      writeFileSync(path, text.split(previous).join(label.url));
      console.log(`${name}: release link ${previous} -> ${label.url}`);
    } else {
      console.warn(`${name} does not link to ${previous}; update its release link by hand`);
    }
  }
}
