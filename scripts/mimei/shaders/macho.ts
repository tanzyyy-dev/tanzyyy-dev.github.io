/** Names of the functions, besides the beginning of each stage, that a compiled pipeline of an Apple graphics chip still has. */
export function left(b: Buffer): string[] {
  const names: string[] = [];
  let stages = 0;
  // A big file with small ones in it: each begins with the same four bytes.
  for (let at = b.indexOf('cffaedfe', 4, 'hex'); at > 0; at = b.indexOf('cffaedfe', at + 4, 'hex')) {
    let o = at + 32;
    let stage = false;
    const symbols: string[] = [];
    for (let i = b.readUInt32LE(at + 16); i > 0; i--) {
      const [kind, size] = [b.readUInt32LE(o), b.readUInt32LE(o + 4)];
      if (kind === 0x19) for (let k = 0; k < b.readUInt32LE(o + 64); k++) stage ||= b.toString('latin1', o + 72 + 80 * k + 16, o + 72 + 80 * k + 32).startsWith('__GPU_METADATA');
      if (kind === 2) {
        const [table, count, text] = [8, 12, 16].map((x) => b.readUInt32LE(o + x));
        for (let k = 0; k < count; k++) {
          const from = at + text + b.readUInt32LE(at + table + 16 * k);
          symbols.push(b.toString('latin1', from, b.indexOf(0, from)));
        }
      }
      o += size;
    }
    if (!stage) continue;
    stages++;
    for (const s of symbols) if (!s.startsWith('_agc.main')) {
      const m = /_ZL?(\d+)(\w+)/.exec(s);
      names.push(m ? m[2].slice(0, Number(m[1])).replace(/^_u/, '') : s);
    }
  }
  if (stages < 2) throw new Error('a compiled stage is missing');
  return names;
}
