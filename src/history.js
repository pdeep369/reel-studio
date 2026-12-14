// Undo/redo of JSON snapshots. push() is called with the state *before* a change.
export function createHistory(limit = 100, now = () => Date.now()) {
  let undo = [], redo = [], lastKey = null, lastAt = 0;
  return {
    push(snap, key = null) {
      const t = now();
      if (key && key === lastKey && t - lastAt < 800 && undo.length) { lastAt = t; return; }
      undo.push(snap); if (undo.length > limit) undo.shift();
      redo = []; lastKey = key; lastAt = t;
    },
    undo(current) { if (!undo.length) return null; redo.push(current); lastKey = null; return undo.pop(); },
    redo(current) { if (!redo.length) return null; undo.push(current); lastKey = null; return redo.pop(); },
    canUndo: () => undo.length > 0,
    canRedo: () => redo.length > 0,
    clear() { undo = []; redo = []; lastKey = null; },
  };
}
