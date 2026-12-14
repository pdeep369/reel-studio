from harness import open_app, Check, sync_playwright
c = Check('storage')
with sync_playwright() as p:
    b, page, errors = open_app(p)
    page.wait_for_function("window.__rs && window.__rs.mods && window.__rs.mods.storage", timeout=8000)
    page.evaluate("""async () => {
      const {storage, model} = window.__rs.mods;
      const pr = model.newProject({name: 'Saved trip'}); pr.id = 'p_test';
      pr.clips.push(model.newClip({id:'m_test', type:'video', duration: 2}));
      await storage.putMedia({id:'m_test', name:'clip.mp4', type:'video', size: 123456}, new Blob([new Uint8Array(123456).fill(7)], {type:'video/mp4'}));
      await storage.putProject(pr);
      await storage.setKV('brand', {name:'Sunrise Events'});
    }""")
    page.reload()
    page.wait_for_function("window.__rs && window.__rs.mods && window.__rs.mods.storage", timeout=8000)
    r = page.evaluate("""async () => {
      const {storage} = window.__rs.mods;
      const list = await storage.listProjects();
      const p = await storage.getProject('p_test');
      const m = await storage.getMedia('m_test');
      const kv = await storage.getKV('brand');
      const est = await storage.estimate();
      await storage.deleteProject('p_test');
      const after = await storage.listProjects();
      const gone = await storage.getMedia('m_test');
      return {names: list.map(x=>x.name), clipMedia: p && p.clips[0].media, size: m && m.blob.size, meta: m && m.meta.name, kv, hasEst: typeof est.usage === 'number', after: after.length, gone: gone === null};
    }""")
    c.ok('Saved trip' in r['names'], 'project listed after reload')
    c.ok(r['clipMedia'] == 'm_test', 'project content restored')
    c.ok(r['size'] == 123456 and r['meta'] == 'clip.mp4', 'media blob restored with metadata')
    c.ok(r['kv'] == {'name': 'Sunrise Events'}, 'kv value restored')
    c.ok(r['hasEst'], 'storage estimate works')
    c.ok(r['after'] == 0 and r['gone'], 'delete removes project and its unused media')
    rt = page.evaluate("""async () => {
      const {projectfile, model} = window.__rs.mods;
      const pr = model.newProject({name:'File test'});
      const f = await projectfile.saveProjectFile(pr, {media:[{meta:{id:'x', name:'x.jpg'}, blob:new Blob(['abc'])}]});
      const back = await projectfile.openProjectFile(new File([f], 'a.reelproj'));
      return back.project.name + '|' + await back.media[0].blob.text();
    }""")
    c.ok(rt == 'File test|abc', 'project file round trip in browser')
    c.ok(not errors, 'no console errors ' + repr(errors[:3]))
    b.close()
c.done()
