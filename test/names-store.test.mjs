import test from 'node:test';
import assert from 'node:assert/strict';
const saved = {};
globalThis.chrome = { storage: { local: {
  get: async keys => Object.fromEntries((Array.isArray(keys) ? keys : [keys]).filter(key => key in saved).map(key => [key, structuredClone(saved[key])])),
  set: async values => { await new Promise(done => setTimeout(done, 1)); Object.assign(saved, structuredClone(values)); },
  remove: async keys => { for (const key of [keys].flat()) delete saved[key]; },
} } };
const store = await import('../features/names/store.mjs');
const reset = () => { for (const key of Object.keys(saved)) delete saved[key]; };
const names = async () => (await store.read()).list.map(entry => `${entry.name}:${entry.stance}`);

test('changes that arrive together are all kept, each with its own colour', async () => {
  reset();
  await Promise.all(['가', '나', '다', '라'].map(name => store.edit({ op: 'put', name, stance: 'fav' })));
  const { list } = await store.read();
  assert.equal(list.length, 4); assert.equal(new Set(list.map(entry => entry.color)).size, 4); assert.equal(new Set(list.map(entry => entry.id)).size, 4);
});
test('a known short form becomes the full name with its spellings, and is found again by any of them', async () => {
  reset();
  const first = await store.edit({ op: 'put', name: '블루아카', stance: 'fav' });
  assert.equal(first.entry.name, '블루 아카이브'); assert.ok(first.entry.also.includes('ブルアカ')); assert.equal(first.prev, null);
  assert.equal((await store.edit({ op: 'put', name: 'blue archive', stance: 'fav' })).already, true);
  const flipped = await store.edit({ op: 'put', name: '블루아카이브', stance: 'hide' });
  assert.equal(flipped.entry.id, first.entry.id); assert.equal(flipped.prev.stance, 'fav'); assert.deepEqual(flipped.entry.also, first.entry.also, 'spellings stay');
});
test('a block that ran out can be set again, and a favourite turned into a block blocks the name', async () => {
  reset();
  const { entry } = await store.edit({ op: 'put', name: '롤', stance: 'hide' }); await store.edit({ op: 'span', id: entry.id, days: 3 }); saved[store.KEY].list[0].until = 5;
  const again = await store.edit({ op: 'put', name: '롤', stance: 'hide' }); assert.equal(again.already, undefined); assert.equal(again.entry.until, undefined); assert.equal(again.prev.until, 5);
  const person = await store.edit({ op: 'put', name: '티메토', stance: 'fav', person: 'youtube:@timeto' }), flipped = await store.edit({ op: 'flip', id: person.entry.id });
  assert.equal(flipped.entry.ids, undefined); assert.deepEqual(flipped.prev.ids, ['youtube:@timeto'], 'undo brings the account back');
});
test('a channel picked from a card: an everyday name or a work colours only that channel', async () => {
  reset();
  const put = (name, person) => store.edit({ op: 'put', name, stance: 'fav', person });
  const day = (await put('하루', 'youtube:@haru')).entry, work = (await put('블루 아카이브', 'youtube:@ba')).entry, plain = (await put('백일서', 'youtube:@b')).entry;
  assert.equal(day.only, true); assert.equal(work.only, true); assert.deepEqual(work.also, [], 'the channel is not the whole work'); assert.equal(plain.only, undefined);
  const typed = await store.edit({ op: 'put', name: '블아', stance: 'fav' }); assert.equal(typed.already, undefined); assert.equal(typed.entry.name, '블루 아카이브', 'the work itself can still be added');
  assert.equal((await put('하루', '')).already, true, 'a card without a link finds the channel by its name');
  const judge = globalThis.KarmoNames.build((await store.read()).list), fav = (title, id, name) => judge({ site: 'youtube', title, person: { id, name } }).favs.map(entry => entry.id);
  assert.deepEqual(fav('하루종일 빗소리', 'youtube:@rain', '빗소리'), []); assert.deepEqual(fav('새 영상', 'youtube:@haru', '하루'), [day.id]); assert.deepEqual(fav('새 영상', '', '하루'), [day.id]); assert.deepEqual(fav('백일서 모음', 'youtube:@c', '모음집'), [plain.id]);
  assert.equal((await store.edit({ op: 'only', id: day.id, only: false })).entry.only, undefined);
});
test('a wrong hit is remembered as a mark, and old ones leave', async () => {
  reset(); saved.karmolabNamesExcused = [['old', 5]]; await store.excuse('abc123'); await store.excuse('/b/x/1');
  assert.deepEqual(saved.karmolabNamesExcused.map(item => item[0]), ['abc123']);
});
test('undo puts back one row and leaves later changes alone', async () => {
  reset();
  const one = await store.edit({ op: 'put', name: '하나', stance: 'fav' }), two = await store.edit({ op: 'put', name: '둘', stance: 'hide' });
  const gone = await store.edit({ op: 'remove', id: one.entry.id });
  await store.edit({ op: 'put', name: '셋', stance: 'fav' });
  await store.edit({ op: 'restore', id: one.entry.id, prev: gone.prev });
  assert.deepEqual(await names(), ['하나:fav', '둘:hide', '셋:fav']);
  await store.edit({ op: 'restore', id: two.entry.id, prev: two.prev });
  assert.deepEqual(await names(), ['하나:fav', '셋:fav'], 'undoing an addition removes it');
});
test('a site mark is kept apart from the same words in a title', async () => {
  reset();
  await store.edit({ op: 'put', name: '회원 전용', stance: 'hide', where: 'tag', sites: ['youtube'] });
  await store.edit({ op: 'put', name: '회원 전용', stance: 'hide' });
  const { list } = await store.read(); assert.equal(list.length, 2); assert.deepEqual(list[0].sites, ['youtube']); assert.equal(list[1].where, undefined);
});
test('block periods, colours, spellings and refusals', async () => {
  reset();
  const { entry } = await store.edit({ op: 'put', name: '스포', stance: 'hide' });
  assert.ok((await store.edit({ op: 'span', id: entry.id, days: 3 })).entry.until > Date.now() + 2.9 * 864e5);
  assert.equal((await store.edit({ op: 'span', id: entry.id, days: 0 })).entry.until, undefined);
  assert.deepEqual((await store.edit({ op: 'also', id: entry.id, also: [' 스포일러', '스포', ''] })).entry.also, ['스포일러']);
  await assert.rejects(store.edit({ op: 'color', id: entry.id, color: 'red' })); await assert.rejects(store.edit({ op: 'remove', id: 99 })); await assert.rejects(store.edit({ op: 'put', name: ' ', stance: 'fav' }));
  assert.deepEqual(await names(), ['스포:hide'], 'a refused change does not block the next one');
});
test('the trial counts a card once a day and keeps no names or addresses', async () => {
  reset(); await store.startTrial(); await store.rememberSubs(['youtube:@inside']);
  const items = [{ site: 'youtube', key: 'videoAAAAAA', person: 'youtube:@inside' }, { site: 'youtube', key: 'videoBBBBBB', person: 'youtube:@outside', alias: true }, { site: 'youtube', key: 'videoCCCCCC', person: '' }, { site: 'arca', key: '/b/x/1', inside: true }, { site: 'arca', key: '/b/x/2', hide: true }];
  await store.countCards(items); await store.countCards(items); await store.countPress('undo'); await store.countPress('openFav'); await store.countPress('fav'); await store.countPress('nonsense');
  const trial = await store.readTrial(), [day] = Object.values(trial.days);
  assert.deepEqual(day, { fav: 4, hide: 1, outside: 1, unknown: 1, alias: 1, openFav: 1, openOther: 0, undo: 1, wrongFav: 0, wrongHide: 0 });
  assert.ok(!/video|@inside|@outside|\/b\/x/.test(JSON.stringify(saved)), 'nothing readable is stored');
  assert.ok(trial.offDay >= 2 && trial.offDay <= 6);
});
test('the trial forgets yesterday, and forgets everything it compared with when it ends', async () => {
  reset(); await store.startTrial(); await store.countCards([{ site: 'arca', key: '/b/x/1', inside: false }]);
  saved[store.SEEN].day = '2000-01-01'; await store.countCards([{ site: 'arca', key: '/b/x/9', inside: false }]);
  assert.equal(saved[store.SEEN].cards.length, 1);
  await store.stopTrial(); assert.equal(saved[store.SEEN], undefined);
  await store.countCards([{ site: 'arca', key: '/b/x/3', inside: false }]); assert.equal(Object.values((await store.readTrial()).days)[0].fav, 2);
  saved[store.TRIAL] = { start: Date.now() - 8 * 864e5, offDay: 3, days: {} }; saved[store.SEEN] = { salt: 'x', cards: [], subs: ['a'] };
  await store.tidyTrial(); assert.equal(saved[store.SEEN], undefined, 'day eight clears the comparison list without a page');
});
