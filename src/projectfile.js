// .reelproj = store-only zip: manifest.json, project.json, brand.json, media/index.json, media/<id>
import { makeZip, readZip } from './zip.js';

export const PROJECT_EXT = 'reelproj';
export function referencedMedia(project, brand) {
  const ids = new Set();
  for (const c of project.clips) { if (c.media) ids.add(c.media); if (c.reverseMedia) ids.add(c.reverseMedia); for (const r of c.regions || []) if (r.plate) ids.add(r.plate); }
  for (const o of project.overlays) if (o.media) ids.add(o.media);
  for (const a of project.audio) if (a.media) ids.add(a.media);
  if (brand && brand.logo) ids.add(brand.logo);
  for (const f of project.meta?.fonts || []) if (f.media) ids.add(f.media);
  return ids;
}
/** media: [{meta, blob}] for every referenced id that exists. */
export async function saveProjectFile(project, { media = [], brand = null, onProgress } = {}) {
  const entries = [
    { name: 'manifest.json', data: JSON.stringify({ app: 'Reel Studio', format: 1, saved: Date.now() }) },
    { name: 'project.json', data: JSON.stringify(project) },
    { name: 'media/index.json', data: JSON.stringify(media.map(m => m.meta)) },
  ];
  if (brand) entries.push({ name: 'brand.json', data: JSON.stringify(brand) });
  for (const m of media) entries.push({ name: `media/${m.meta.id}`, data: m.blob });
  return makeZip(entries, onProgress);
}
export async function openProjectFile(file) {
  let zip;
  try { zip = await readZip(file); } catch (e) { throw Object.assign(new Error(e.message || 'Not a Reel Studio project file'), { code: 'bad_file' }); }
  const pj = zip.get('project.json');
  if (!pj) throw Object.assign(new Error('This file is not a Reel Studio project (project.json missing)'), { code: 'bad_file' });
  const project = JSON.parse(await pj.text());
  const metas = zip.get('media/index.json') ? JSON.parse(await zip.get('media/index.json').text()) : [];
  const media = [];
  for (const meta of metas) {
    const b = zip.get(`media/${meta.id}`);
    if (b) media.push({ meta, blob: new Blob([b], { type: meta.mime || '' }) });
  }
  const brand = zip.get('brand.json') ? JSON.parse(await zip.get('brand.json').text()) : null;
  return { project, media, brand };
}
