import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const N = createRequire(import.meta.url)('../features/names/core.js');
const { TABLE, TAGS } = createRequire(import.meta.url)('../features/names/table.js');
const row = (name, stance, extra = {}) => ({ id: 1, name, also: [], stance, ...extra });

test('ordinary words do not trigger short names', () => {
  for (const [name, text] of [['니케', '커뮤니케이션 잘하는 법'], ['명조', '구명조끼 추천'], ['롤', '컨트롤 좋은 사람'], ['롤', '롤러코스터 타이쿤'], ['원신', '구원 신호'], ['원신', '구원신앙'], ['ニケ', 'コミュニケーション能力'], ['LoL', 'lollipop'], ['미쿠', '아미쿠스'], ['SAO', 'Sa on the road'], ['One Piece', 'phone piecemeal']]) assert.equal(N.contains(name, text), false, `${name} / ${text}`);
});
test('real mentions are found, with or without spaces on either side', () => {
  for (const [name, text] of [['니케', '니케 신캐 뽑기'], ['명조', '[명조] 3.0 업데이트'], ['롤', '롤은 역시'], ['롤', '오늘 롤 5인큐'], ['원신', '원신이 그립다'], ['ニケ', '【ニケ】新キャラ'], ['LoL', 'LoL 롤드컵'], ['블루 아카이브', '블루아카이브 메인 스토리'], ['블루아카이브', '블루 아카이브 메인 스토리'], ['리그오브레전드', '리그 오브 레전드 입문'], ['이터널리턴', '이터널 리턴 시즌'], ['BlueArchive', 'Blue Archive OST'], ['프리렌', '#장송의프리렌 명장면'], ['Frieren', "Frieren's smile"], ['フリーレン', '葬送のフリーレン 2期'], ['Blue Archive', 'BLUEARCHIVE OST'], ['ｆｒｉｅｒｅｎ', 'FRIEREN']]) assert.equal(N.contains(name, text), true, `${name} / ${text}`);
});
test('words that only look like a name across a space are left alone', () => {
  for (const [name, text] of [['아이유', '아이 유치원 등원 브이로그'], ['아이브', '우리 아이 브이로그'], ['이브이', '크리스마스 이브 이벤트'], ['나나미', '바나나 미니 케이크'], ['아이리', '우리 아이 리액션 모음'], ['소아온', '소아 온라인 진료'], ['학원마스', '학원 마스터 클래스'], ['블루아카', '블루 아카데미'], ['아이마스', '온열 아이마스크 솔직 후기'], ['아이마스', '아이 마스크 추천'], ['니케', '니케이 지수 최고치'], ['최애의 아이', '최애의 아이돌 직캠'], ['최애의 아이', '최애의 아이템'], ['原神', '橿原神宮 初詣'], ['原神', '河原神社'], ['LoL', 'my cat did this LOL'], ['LoL', 'Try not to laugh lol'], ['명조', '명조체 무료 글꼴']]) assert.equal(N.contains(name, text), false, `${name} / ${text}`);
  for (const [name, text] of [['아이유', '아이유 신곡'], ['아이유', '가수 아이 유 의 노래'], ['블루아카', '블루 아카 이벤트'], ['블루아카', '블루 아카는 재밌다'], ['원신', '원신팬 모임'], ['原神', '【原神】新キャラ'], ['니케', '니케는 역시'], ['최애의 아이', '최애의 아이 3기']]) assert.equal(N.contains(name, text), true, `${name} / ${text}`);
});
test('marks between the parts of a name do not matter', () => {
  const found = title => TABLE.filter(names => names.some(name => N.contains(name, title))).map(names => names[0]).join();
  for (const [title, name] of [['Spy x Family Season 3 Trailer', '스파이 패밀리'], ['Fate Grand Order Summer Event', '페이트/그랜드 오더'], ['リーグオブレジェンド 初心者', '리그 오브 레전드'], ['ソードアートオンライン 名場面', '소드 아트 온라인'], ['Re Zero Season 4', '리제로'], ['ReZero OST', '리제로'], ['Dungeon and Fighter Mobile', '던전앤파이터'], ['붕괴 스타레일 신캐', '붕괴: 스타레일']]) assert.equal(found(title), name, title);
  assert.equal(N.same('Re:Zero', 're zero'), true); assert.equal(N.same('-', '-'), true); assert.equal(N.same('-', '!'), false);
});
test('a name never spans the title and the person', () => {
  const judge = N.build([row('블루 아카이브', 'hide')]);
  assert.equal(judge({ site: 'youtube', title: '하늘은 블루', person: { id: '', name: '아카이브 채널' } }).hide, null);
});
test('on a channel page its own name colours nothing by itself', () => {
  const judge = N.build([row('블루 아카이브', 'fav')]), person = { id: 'youtube:@ba', name: '블루 아카이브 공식' };
  assert.equal(judge({ site: 'youtube', title: '새 소식', person, implied: true }).favs.length, 0);
  assert.equal(judge({ site: 'youtube', title: '블루 아카이브 새 소식', person, implied: true }).favs.length, 1);
  assert.equal(judge({ site: 'youtube', title: '새 소식', person }).favs.length, 1, 'elsewhere it does');
});
test('order: blocked account, favourite person, blocked word, favourite word', () => {
  const judge = N.build([row('티메토', 'fav', { also: ['Timeto'] }), row('리그 오브 레전드', 'hide', { also: ['롤'] }), row('프리렌', 'fav'), row('스포', 'hide'), row('ㅇㅇ', 'hide', { ids: ['x:1'] })]);
  assert.equal(judge({ site: 'x', title: '롤 배치고사', person: { id: 'a', name: '티메토' } }).hide, null, 'a favourite playing a blocked game stays');
  assert.equal(judge({ site: 'x', title: '티메토랑 롤 하는 날', person: { id: 'b', name: '서포터곰' } }).hide.name, '리그 오브 레전드', 'a mention alone does not save a blocked word');
  assert.equal(judge({ site: 'x', title: '프리렌 결말 스포', person: { id: 'c', name: '극장' } }).hide.name, '스포');
  assert.equal(judge({ site: 'x', title: '글', person: { id: 'x:1', name: '티메토' } }).hide.name, 'ㅇㅇ', 'a blocked account beats a favourite name');
  assert.equal(judge({ site: 'x', title: '글', person: { id: 'x:2', name: 'ㅇㅇ' } }).hide, null, 'another account with the same name stays');
});
test('a board nickname is not proof of who wrote it', () => {
  const judge = N.build([row('티메토', 'fav'), row('롤', 'hide'), { id: -1, name: '팔로우', also: [], stance: 'fav', nick: true, ids: ['arca:ㅇㅇ#1'] }]);
  assert.equal(judge({ site: 'arca', title: '롤 하자', person: { id: '', name: '티메토', nick: true } }).hide.name, '롤');
  assert.equal(judge({ site: 'arca', title: '롤 하자', person: { id: 'arca:ㅇㅇ#1', name: 'ㅇㅇ', nick: true } }).hide, null, 'a followed account is a person');
  assert.equal(judge({ site: 'arca', title: '롤 하자', person: { id: 'arca:ㅇㅇ#2', name: 'ㅇㅇ', nick: true } }).hide.name, '롤');
  assert.deepEqual(judge({ site: 'arca', title: '팔로우 부탁', person: { id: '', name: 'ㅇㅇ', nick: true } }).favs, [], 'the follow row has no word of its own');
});
test('a site mark matches the mark only, on its own site, and before a favourite person', () => {
  const judge = N.build([row('회원 전용', 'hide', { also: ['Members only'], where: 'tag', sites: ['youtube'] }), row('티메토', 'fav')]);
  assert.equal(judge({ site: 'youtube', title: '새 영상', person: { id: 'a', name: '티메토' }, tags: ['회원 전용'] }).hide.name, '회원 전용');
  assert.equal(judge({ site: 'youtube', title: '회원 전용 방송 전체 공개', tags: [] }).hide, null);
  assert.equal(judge({ site: 'arca', title: '글', tags: ['회원 전용'] }).hide, null);
});
test('an ended block stops working and other spellings are reported', () => {
  assert.equal(N.build([row('스포', 'hide', { until: 100 })], 200)({ site: 'x', title: '스포 주의' }).hide, null);
  const judge = N.build([row('프리렌', 'fav', { also: ['Frieren'] })]);
  assert.equal(judge({ site: 'x', title: 'Frieren ep 1' }).alias, true);
  assert.equal(judge({ site: 'x', title: '프리렌 1화' }).alias, false);
});
test('saved rows are cleaned', () => {
  assert.deepEqual(N.cleanList([{ id: 3, name: '  가   나 ', also: ['가나', ' 다 ', '다', 7], stance: 'odd', color: 'red', ids: ['bad', 'youtube:@a'] }, { id: 'x', name: '이름' }, { id: 4, name: ' ' }]), [{ id: 3, name: '가 나', also: ['다'], stance: 'fav', ids: ['youtube:@a'] }]);
});
test('the spelling table has no name twice and no spelling that finds another row', () => {
  const all = [...TABLE, ...TAGS].flatMap(names => names.map(name => N.squeeze(name)));
  assert.equal(new Set(all).size, all.length, all.filter((name, i) => all.indexOf(name) !== i).join());
  assert.ok(TABLE.flat().every(name => N.contains(name, `${name} 이야기`)), TABLE.flat().filter(name => !N.contains(name, `${name} 이야기`)).join());
});
test('trial days follow the calendar and colours rest for one day', () => {
  const start = new Date(2026, 11, 25, 23, 50).getTime(), at = days => new Date(2026, 11, 25 + days, 0, 10).getTime(), trial = { start, offDay: 3, days: {} };
  assert.equal(N.trialDay(trial, start), 1); assert.equal(N.trialDay(trial, at(1)), 2);
  assert.equal(N.quiet(trial, at(1)), false); assert.equal(N.quiet(trial, at(2)), true);
  assert.equal(N.running(trial, at(6)), true); assert.equal(N.running(trial, at(7)), false); assert.equal(N.running({ ...trial, stopped: 1 }, at(1)), false); assert.equal(N.running(null), false);
});
test('200 names with four spellings judge 100 cards quickly', () => {
  const list = Array.from({ length: 200 }, (_, i) => row(`이름 ${i}번`, i % 2 ? 'fav' : 'hide', { id: i + 1, also: [`nameno${i}`, `なまえ${i}`, `별칭${i}`] })), judge = N.build(list);
  const from = performance.now(); for (let i = 0; i < 100; i++) judge({ site: 'x', title: `평범한 제목 ${i} 오늘의 방송 하이라이트 모음`, person: { id: 'p' + i, name: '채널' + i }, tags: [] });
  assert.ok(performance.now() - from < 250, `${performance.now() - from} ms`);
});
