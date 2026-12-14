import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { crc32, makeZip, readZip } from '../../src/zip.js';
import { referencedMedia, saveProjectFile, openProjectFile } from '../../src/projectfile.js';
import { newProject, newClip, newOverlay, newAudioClip } from '../../src/model.js';

const enc = s => new TextEncoder().encode(s);

test('crc32 of "123456789" is 0xCBF43926', () => {
  assert.equal(crc32(enc('123456789')), 0xcbf43926);
});

test('zip round trip keeps text and 1 MB binary byte-exact', async () => {
  const big = new Uint8Array(1 << 20); for (let i = 0; i < big.length; i++) big[i] = (i * 31 + 7) & 255;
  const z = await makeZip([{ name: 'a/hello.txt', data: 'héllo ✓' }, { name: 'b.bin', data: new Blob([big]) }, { name: 'c.u8', data: enc('xyz') }]);
  const m = await readZip(z);
  assert.equal(await m.get('a/hello.txt').text(), 'héllo ✓');
  const got = new Uint8Array(await m.get('b.bin').arrayBuffer());
  assert.equal(got.length, big.length);
  assert.ok(got.every((v, i) => v === big[i]));
  assert.equal(await m.get('c.u8').text(), 'xyz');
});

test('our zip is readable by Python zipfile and we read a stored zip it made', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'z'));
  const ours = path.join(dir, 'ours.zip');
  const z = await makeZip([{ name: 'project.json', data: '{"a":1}' }, { name: 'media/m1', data: new Blob([new Uint8Array([1, 2, 3])]) }]);
  fs.writeFileSync(ours, Buffer.from(await z.arrayBuffer()));
  const listed = execFileSync('python3', ['-c', `import zipfile,sys;z=zipfile.ZipFile(sys.argv[1]);print(z.testzip());print(z.read('project.json').decode())`, ours]).toString();
  assert.match(listed, /^None\n\{"a":1\}/);
  const theirs = path.join(dir, 'theirs.zip');
  execFileSync('python3', ['-c', `import zipfile,sys;z=zipfile.ZipFile(sys.argv[1],'w',zipfile.ZIP_STORED);z.writestr('x/y.txt','from python');z.close()`, theirs]);
  const m = await readZip(new Blob([fs.readFileSync(theirs)]));
  assert.equal(await m.get('x/y.txt').text(), 'from python');
});

test('referencedMedia collects clip, overlay, audio, region plate and brand logo ids', () => {
  const p = newProject({});
  p.clips.push(newClip({ id: 'v1', type: 'video', duration: 3 }, { regions: [{ mode: 'plate', plate: 'pl1' }] }));
  p.overlays.push(newOverlay('gif', { media: 'g1' }), newOverlay('text', {}));
  p.audio.push(newAudioClip({ id: 's1', type: 'audio', duration: 9 }));
  assert.deepEqual([...referencedMedia(p, { logo: 'L' })].sort(), ['L', 'g1', 'pl1', 's1', 'v1']);
});

test('project file round trip restores project, media and brand', async () => {
  const p = newProject({ name: 'Trip' });
  p.clips.push(newClip({ id: 'v1', type: 'video', duration: 3 }));
  const media = [{ meta: { id: 'v1', name: 'a.mp4', type: 'video', duration: 3 }, blob: new Blob([new Uint8Array(5000).fill(9)], { type: 'video/mp4' }) }];
  const file = await saveProjectFile(p, { media, brand: { name: 'Enjoy', logo: null } });
  const back = await openProjectFile(file);
  assert.equal(back.project.name, 'Trip');
  assert.equal(back.project.clips[0].media, 'v1');
  assert.equal(back.media.length, 1);
  assert.equal(back.media[0].meta.name, 'a.mp4');
  assert.equal(back.media[0].blob.size, 5000);
  assert.equal(back.brand.name, 'Enjoy');
  await assert.rejects(openProjectFile(new Blob(['nope'])), e => e.code === 'bad_file');
});
