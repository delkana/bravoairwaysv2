// Seeds a local demo game for trying the UI:  node tools/seed-demo.mjs [http://localhost:3000] [years=4]
// LOCAL TEST DATA ONLY. Creates two throwaway accounts (see DEMO below) and a test-mode game with three airlines.
const base = process.argv[2] || 'http://localhost:3000';
const years = Number(process.argv[3] || 4);
const DEMO = { player: { name: 'demo', password: 'demo-local-1' }, rival: { name: 'rival', password: 'demo-local-2' }, third: { name: 'third', password: 'demo-local-3' } };
const call = async (method, url, body, token) => {
  const r = await fetch(base + url, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${method} ${url} -> ${r.status} ${j.error || ''}`);
  return j;
};
const signIn = async (u) => { try { return (await call('POST', '/api/register', u)).token; } catch { return (await call('POST', '/api/login', u)).token; } };
const t1 = await signIn(DEMO.player), t2 = await signIn(DEMO.rival), t3 = await signIn(DEMO.third);
const { game } = await call('POST', '/api/games', { name: 'Demo skies', turnMode: 'manual', eventMode: 'historical' }, t1);
const g = `/api/g/${game.id}`;
await call('POST', '/api/games/join', { code: game.code }, t2);
await call('POST', '/api/games/join', { code: game.code }, t3);
const act = (tok, a) => call('POST', `${g}/action`, a, tok).catch((e) => console.log('  !', a.type, e.message));
await call('POST', `${g}/found`, { name: 'Gateway Air', code: 'GW', ctry: 'US', home: 'STL', archetype: 'trunk', preset: 'tristar', color: '#e8743b' }, t1);
await call('POST', `${g}/found`, { name: 'Rocky Mountain', code: 'RM', ctry: 'US', home: 'DEN', archetype: 'local', preset: 'b737', color: '#3a8ee6' }, t2);
await call('POST', `${g}/found`, { name: 'Chesapeake Express', code: 'CX', ctry: 'US', home: 'BWI', archetype: 'startup', preset: 'dc9', color: '#3fb27f' }, t3);
for (const [tok, hub, banks] of [[t1, 'STL', 6], [t2, 'DEN', 0], [t3, 'BWI', 0]]) {
  await act(tok, { type: 'station', ap: hub, kind: tok === t3 ? 'focus' : 'hub' });
  if (banks) await act(tok, { type: 'banks', ap: hub, preset: banks });
  await act(tok, { type: 'draft', hub });
  if (banks) await act(tok, { type: 'align', ap: hub });
  await act(tok, { type: 'policy', key: 'deputies.growth', value: 0 });
}
await act(t1, { type: 'rtAdd', a: 'STL', b: 'DEN', n: 2 });
await act(t2, { type: 'rtAdd', a: 'DEN', b: 'STL', n: 2 });
for (let i = 0; i < years * 4; i++) {
  if (i === 2) { await act(t1, { type: 'policy', key: 'ffpPct', value: 0.018 }); await act(t1, { type: 'lounge', ap: 'STL', seats: 140 }); await act(t1, { type: 'routeOpen', a: 'STL', b: 'SGF', reg: [{ model: 'R19', freq: 21 }] }); }
  const r = await call('POST', `${g}/host`, { op: 'endTurn', n: 3 }, t1);
  if (i % 4 === 3) console.log('advanced to', r.date);
}
console.log(`\nDemo game "${game.name}" (code ${game.code}) is ready at ${base}`);
console.log(`Sign in as  ${DEMO.player.name} / ${DEMO.player.password}   (rivals: ${DEMO.rival.name}, ${DEMO.third.name})`);
