/* 빌드 탭 데이터 생성기.
 *
 *   node tools/build-builddata.js > build-data.js
 *
 * --sets=키,키 로 지정한 세트만 갱신할 수 있습니다. mhn.quest 번들은 직접 받고,
 * 장비 이름표는 tools/data/ 에서,
 * 스킬 최대 레벨은 skill-desc.js 에서 읽습니다. 번들을 미리 받아 뒀다면
 * MHNKR_BUNDLE=경로 로 넘겨 오프라인에서도 돌릴 수 있습니다.
 *
 * 스킬·표류슬롯·공격력 곡선은 mhn.quest 번들에서, 장비 이름은 monsterhunternow.com
 * 공식 목록에서 가져온다. 두 곳의 키가 달라 영문 몬스터명을 다리로 매핑한다.
 * 무기의 공격력·속성·회심·장비 스킬은 공식(weapon-specs.json)에 있으면 공식을 우선한다.
 * 번들은 공식 공개 전의 신규 장비(마이닝 자료)를 먼저 쓰게 하는 용도다.
 *
 * 장비 등급은 항상 최대(10 Lv5) 기준이다. 실전에서 강화를 끝낸 상태로 비교하므로
 * 등급별 해금 과정은 담지 않는다 — 곡선의 마지막 값과 최고 스킬 레벨만 쓴다.
 * 갱신 방법은 README 의 빌드 탭 절 참고.
 */
const fs = require('fs');
const path = require('path');

const SLOTS = ['helm', 'mail', 'gloves', 'belt', 'greaves'];
const PART_SUFFIX = { helm: 'head', mail: 'chest', gloves: 'arms', belt: 'waist', greaves: 'legs' };
const PART_KO = { helm: '머리', mail: '몸', gloves: '팔', belt: '허리', greaves: '다리' };

/* 무기 종류: 번들 키 → 공식 슬러그 접미사 + 한국어 이름 */
const WEAPONS = [
  ['shield-sword', 'swordshield', '한손검'],
  ['great-sword', 'greatsword', '대검'],
  ['long-sword', 'longsword', '태도'],
  ['dual-blades', 'dualblades', '쌍검'],
  ['hammer', 'hammer', '해머'],
  ['hunting-horn', 'huntinghorn', '수렵피리'],
  ['lance', 'lance', '랜스'],
  ['gunlance', 'gunlance', '건랜스'],
  ['switch-axe', 'switchaxe', '슬래시액스'],
  ['charge-blade', 'chargeblade', '차지액스'],
  ['insect-glaive', 'insectglaive', '조충곤'],
  ['light-gun', 'lightbowgun', '라이트보우건'],
  ['heavy-gun', 'heavybowgun', '헤비보우건'],
  ['bow', 'bow', '활'],
];
const WEAPON_KEYS = new Set(WEAPONS.map(w => w[0]));

/* 임시 데이터로 저장된 빌드·공유 링크의 키는 계속 유지한다. */
const SET_KEYS = { brac: 'brachy', 'a-somn': 'a-somna' };
const onlySets = process.argv.find(a => a.startsWith('--sets='))?.slice(7).split(',');

/* 공식 장비 목록·공통 제작비용만으로 종류를 판단할 수 없는 이벤트 무기.
   공식 공지로 확인한 종류·이름을 우선하고 수치·스킬은 번들 값을 쓴다. */
const EVENT_WEAPONS = {
  // monsterhunternow.com/ko/news/ 아래의 공식 공지 슬러그.
  // mrbeast
  'mr-beast': { types: ['shield-sword'], names: { 'shield-sword': 'MrBeast 소드' } },
  // halloween-2024
  'halloween-24': { types: ['long-sword'], names: { 'long-sword': '데스퍼레이션' } },
  // halloween-2025
  'halloween-25': { types: ['hunting-horn'], names: { 'hunting-horn': '스컬휘슬' } },
  // holidays2025-2026
  'winter-25': { types: ['dual-blades', 'bow'], names: { 'dual-blades': '트윈리스', bow: '래핑애로우' } },
  'spring-26': { types: ['light-gun'], names: { 'light-gun': '로즈어썰트' } },
};

/* 수동 유지하기로 한 이벤트 장비. 번들에 같은 키가 생겨도 이 값을 우선한다.
   공식 전환은 확인 후 해당 항목을 제거할 때만 진행한다.
   en 은 mhnow.me 아이콘 파일 이름(fetch-icons)이 된다. */
const HAND_SETS = [
  {
    /* 사냥꾼들의 여름 축제 2026. 수치는 mhnow.me, 스킬·속성은 공식 공지
       (monsterhunternow.com/ko/news/summerofhunters-2026), 포격 유형은 etims.info 확인. */
    key: 'summer-26', name: '여름 축제26', en: 'Tropical Cannon',
    u: 6, id: 99, g: 1, o: 999, pieces: {},
    weaponSkills: [{ s: '각성의 일격', lv: 3 }],
    weapons: [{ t: 'gunlance', tn: '건랜스', name: '트로피컬캐논', e: '수면', atk: 1817, ele: 516, crit: 0, x: ['방사형 포격'] }],
  },
  {
    /* 장비명·점프 철인 한국어 표기를 포함해 현재 수동 등록값을 유지한다. */
    key: 'guardian', name: '가디언', u: 6, id: 100, g: 1, o: 999,
    pieces: {
      helm: { name: '가디언헬름', skills: [{ s: '폭파 피해 내성', lv: 3 }], slot: 1 },
      mail: { name: '가디언슈트', skills: [{ s: '귀마개', lv: 3 }], slot: 1 },
      gloves: { name: '가디언암', skills: [{ s: '록온', lv: 1 }, { s: '점프 철인', lv: 1 }], slot: 1 },
      belt: { name: '가디언코일', skills: [{ s: '장전 속도', lv: 2 }], slot: 1 },
      greaves: { name: '가디언부츠', skills: [{ s: '반동 경감', lv: 1 }, { s: '특수 스킬 위력 상승', lv: 1 }], slot: 1 },
    },
    weaponSkills: [], weapons: [],
  },
  /* ── 2026-12-09 업데이트 (2026-12-13 사용자 제공 패치 정리 이미지). 공식·mhn.quest 공개 전 수작업 등록.
     장비 이름은 임시(소재명 + 종류). 아이콘은 사용자 제공(몬스터 3종, 2026-12-13), 동계 축제26 은 없음(build.js BD_NOICON). 공식 데이터가 나오면 항목을 지우고 생성기 값으로 바꾼다
     (번들 키가 여기 키와 다르면 SET_KEYS 로 연결해 저장 빌드·공유 링크를 유지). 신규 스킬은 점수 없음(build.js BD_PENDING_SKILLS). */
  {
    key: 's-mizu', name: '타마미츠네 희소종', en: 'Soulseer Mizutsune', u: 6, id: 102, g: 0, o: 999,
    pieces: {
      helm: { name: '타마미츠네 희소종 머리', skills: [{ s: '록온', lv: 1 }, { s: '표적이 될 각오', lv: 1 }], slot: 2 },
      mail: { name: '타마미츠네 희소종 몸', skills: [{ s: '불속성 공격 강화·경지', lv: 1 }, { s: '불속성 공격 강화', lv: 2 }], slot: 1 },
      gloves: { name: '타마미츠네 희소종 팔', skills: [{ s: '불속성 공격 강화·경지', lv: 1 }, { s: '회심격【속성】', lv: 1 }, { s: '간파', lv: 1 }], slot: 1 },
      belt: { name: '타마미츠네 희소종 허리', skills: [{ s: '불속성 공격 강화·경지', lv: 1 }, { s: '하이 차지【불】', lv: 1 }, { s: '무심', lv: 1 }], slot: 1 },
      greaves: { name: '타마미츠네 희소종 다리', skills: [{ s: '불속성 공격 강화·경지', lv: 1 }, { s: '무심', lv: 2 }], slot: 1 },
    },
    weaponSkills: [{ s: '불속성 공격 강화·경지', lv: 1 }, { s: '불속성 공격 강화', lv: 2 }],
    weapons: [
      ['shield-sword', '한손검'], ['great-sword', '대검'], ['long-sword', '태도'], ['dual-blades', '쌍검'], ['hammer', '해머'],
      ['hunting-horn', '수렵피리', ['회피거리UP', 'SP게이지 가속【소】', '회심률UP【대】']], ['lance', '랜스'], ['gunlance', '건랜스', ['확산형 포격']],
      ['switch-axe', '슬래시액스', ['강격병']], ['charge-blade', '차지액스', ['유탄병']], ['insect-glaive', '조충곤', ['공투형', '절단', '퀵', '채취 제한 해제']],
      ['light-gun', '라이트보우건', ['관통탄 3', '통상탄 5']], ['heavy-gun', '헤비보우건', ['관통탄 6', '통상탄 6']], ['bow', '활', ['Lv1 연사', 'Lv2 연사', 'Lv4 연사', 'Lv4 관통']],
    ].map(([t, tn, x = null]) => ({ t, tn, name: `타마미츠네 희소종 ${tn}`, e: '불', atk: 2168, ele: 760, crit: 20, x })),
  },
  {
    // 보우건만 공격력 2698·속성 없음, 나머지는 마비 596. 회심은 모두 -30%.
    key: 'a-glav', name: '디노발드 아종', en: 'Acid Glavenus', u: 5, id: 103, g: 0, o: 999,
    pieces: {
      helm: { name: '디노발드 아종 머리', skills: [{ s: '힘 모으기【마비】', lv: 2 }, { s: '특수 스킬 위력 상승', lv: 1 }], slot: 1 },
      mail: { name: '디노발드 아종 몸', skills: [{ s: '록온', lv: 1 }, { s: '투기 활성', lv: 2 }], slot: 1 },
      gloves: { name: '디노발드 아종 팔', skills: [{ s: '공격·경지', lv: 1 }, { s: '앙갚음', lv: 1 }, { s: '공격 활성', lv: 1 }], slot: 1 },
      belt: { name: '디노발드 아종 허리', skills: [{ s: '공격·경지', lv: 1 }, { s: '천안', lv: 1 }, { s: '공격 활성', lv: 1 }], slot: 1 },
      greaves: { name: '디노발드 아종 다리', skills: [{ s: '힘 모으기【마비】', lv: 1 }, { s: '추가 공격【마비】', lv: 1 }], slot: 1 },
    },
    weaponSkills: [{ s: '힘 모으기【마비】', lv: 1 }],
    weapons: [
      ['shield-sword', '한손검'], ['great-sword', '대검'], ['long-sword', '태도'], ['dual-blades', '쌍검'], ['hammer', '해머'],
      ['hunting-horn', '수렵피리', ['열상 내성', '청각 보호【소】', '속성치UP【대】']], ['lance', '랜스'], ['gunlance', '건랜스', ['일반형 포격']],
      ['switch-axe', '슬래시액스', ['강격병']], ['charge-blade', '차지액스', ['유탄병']], ['insect-glaive', '조충곤', ['공투형', '절단', '파워', '혼신의 공투격']],
      ['light-gun', '라이트보우건', ['마비탄 3', '관통탄 3']], ['heavy-gun', '헤비보우건', ['마비탄 5', '통상탄 6']], ['bow', '활', ['Lv2 연사', 'Lv3 연사', 'Lv3 확산', 'Lv4 확산']],
    ].map(([t, tn, x = null]) => ({ t, tn, name: `디노발드 아종 ${tn}`, x, crit: -30,
      ...(['light-gun', 'heavy-gun'].includes(t) ? { e: null, atk: 2698, ele: null } : { e: '마비', atk: 2127, ele: 596 }) })),
  },
  {
    /* 12종(해머·차지액스 없음). 가드 가능 무기(한손검·랜스·건랜스·헤비보우건)는 견수공세 1, 나머지는 강갑신 2,
       한손검·수렵피리는 추격 1 을 더 가진다 (이미지의 무기 아이콘을 사이트 아이콘과 대조해 읽음, 2026-12-13). */
    key: 'daim', name: '다이묘자자미', en: 'Daimyo Hermitaur', u: 4, id: 104, g: 0, o: 999,
    pieces: {
      helm: { name: '다이묘자자미 머리', skills: [{ s: '강갑신', lv: 1 }, { s: '점프 철인', lv: 1 }], slot: 2 },
      mail: { name: '다이묘자자미 몸', skills: [{ s: '물속성 공격 강화·경지', lv: 1 }, { s: '견수공세', lv: 2 }], slot: 1 },
      gloves: { name: '다이묘자자미 팔', skills: [{ s: '강갑신', lv: 2 }, { s: '특수 게이지 가속', lv: 1 }], slot: 1 },
      belt: { name: '다이묘자자미 허리', skills: [{ s: '반사', lv: 1 }, { s: '과감', lv: 1 }, { s: '특수 게이지 가속【가드】', lv: 1 }], slot: 1 },
      greaves: { name: '다이묘자자미 다리', skills: [{ s: '견수공세', lv: 2 }, { s: '가드 성능', lv: 1 }], slot: 1 },
    },
    weaponSkills: [{ s: '강갑신', lv: 2 }],
    weapons: [
      ['shield-sword', '한손검', null, [{ s: '견수공세', lv: 1 }, { s: '추격', lv: 1 }]], ['great-sword', '대검'], ['long-sword', '태도'], ['dual-blades', '쌍검'],
      ['hunting-horn', '수렵피리', ['불 내성UP', '움츠리기 무효', 'SP게이지 가속【대】'], [{ s: '강갑신', lv: 2 }, { s: '추격', lv: 1 }]],
      ['lance', '랜스', null, [{ s: '견수공세', lv: 1 }]], ['gunlance', '건랜스', ['일반형 포격'], [{ s: '견수공세', lv: 1 }]],
      ['switch-axe', '슬래시액스', ['강격병']], ['insect-glaive', '조충곤', ['공투형', '타격', '스태미나', '기절 위력 UP']],
      ['light-gun', '라이트보우건', ['산탄 3', '관통탄 3']], ['heavy-gun', '헤비보우건', ['통상탄 6', '통상탄 7'], [{ s: '견수공세', lv: 1 }]],
      ['bow', '활', ['Lv1 관통', 'Lv2 관통', 'Lv3 연사', 'Lv4 연사']],
    ].map(([t, tn, x = null, sk]) => ({ t, tn, name: `다이묘자자미 ${tn}`, e: '물', atk: 1322, ele: 1358, crit: 0, x, ...(sk ? { sk } : {}) })),
  },
  {
    // 다가올해도 사냥해 겨울 축제 2026~2027. 스타일 강화 Lv20 가능(수치 미확인이라 스타일 선택만).
    key: 'winter-26', name: '동계 축제26', en: 'Winter 2026', u: 3, id: 105, g: 1, o: 999, pieces: {},
    weaponSkills: [],
    weapons: [{ t: 'shield-sword', tn: '한손검', name: '동계 축제26 한손검', e: '얼음', atk: 1649, ele: 1231, crit: 0, x: null, styleSelectable: true,
      sk: [{ s: '절대 회피【SP】', lv: 3 }, { s: '단결력【다가올해도 사냥해 겨울 축제】', lv: 1 }] }],
  },
];

const ELEM_KO = {
  fire: '불', water: '물', thunder: '번개', thunder2: '번개', ice: '얼음', dragon: '용',
  poison: '독', paralysis: '마비', sleep: '수면', blast: '폭파', white: '무속성',
};

/* 공식 슬러그가 규칙에서 벗어나는 소재. B8 'leather' 세트가 공식 'ore' 슬러그다. */
const SLUG_FIX = { leather: 'ore', ore: 'ore' };

/* 몬스터가 아닌 기본 소재. 목록 최하단에 둔다. */
const BASIC = new Set(['ore', 'bone', 'leather', 'alloy']);

/* 정렬 그룹: 몬스터(0) → 이벤트(1) → 기본 소재(2).
   몬스터 장비를 먼저 찾는 일이 대부분이라 기타 소재를 아래로 내린다. */
function groupOf(key, mon) {
  if (BASIC.has(key)) return 2;
  if (mon.evtOnly || /^(halloween|lunar|ny-|carnival|easter|summer|winter|spring|mr-beast|hope)/.test(key)) return 1;
  return 0;
}

/* 번들 번역과 게임 내 공식 명칭이 다른 스킬. 표류연성 탭과 표기를 맞춘다. */
const SKILL_ALIAS = {
  '저스트 공격': '저스트 교격',
  '저스트 공격【지속】': '저스트 교격【지속】',
  '저스트 공격【상태 이상】': '저스트 교격【상태 이상】',
  '독속성 공격강화': '독속성 강화',
  '마비속성 공격강화': '마비속성 강화',
  '수면 공격 강화': '수면속성 강화',
  '특수 게이지 가속【방어】': '특수 게이지 가속【가드】',
  '즉시 반격': '앙갚음',
  '특수스킬 위력상승': '특수 스킬 위력 상승',
  '특수 스킬 위력 상승·경지': '특수 스킬 위력 UP·경지',
  '특수게이지 가속': '특수 게이지 가속',
  /* 아래는 최대 레벨을 붙이면서 발견한 표기 차이. 공식 스킬 목록과 대조해 확인했다. */
  '통상탄/속성 통상탄 강화': '통상탄·속성 통상탄 강화',
  '귀화전': '귀화 망토',
  '회심격 ［속성】': '회심격【속성】',
  '공격·경계': '공격·경지',
  '공격 활성화': '공격 활성',
  '공격 강화【회심】': '공격 증강【회심】',
  '진짜 실력': '진가 발휘',
  '강룡의 동풍': '강룡의 얼음바람',
  '빙룡의 갑옷': '빙룡의 얼음 갑옷',
  /* 번들에 한국어 번역이 없어 중국어 원문으로 오는 아마츠마가츠치 스킬 (공식 스킬 페이지 2026-11-13). */
  '嵐龍的驟天': '폭풍룡의 취천',
  '力量解放．境界': '힘의 해방·경지',
  '嵐龍的嵐渦刃': '폭풍룡의 회오리날',
};

function objAt(src, idx) {
  let d = 0, q = null;
  for (let i = idx; i < src.length; i++) {
    const c = src[i];
    if (q) { if (c === '\\') i++; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'") q = c;
    else if (c === '{') d++;
    else if (c === '}') { d--; if (d === 0) return eval('(' + src.slice(idx, i + 1) + ')'); }
  }
  throw new Error('닫히지 않은 객체 리터럴');
}

/* 이름표는 언어별로 같은 모양이 반복된다. 값이 해당 언어인 것을 골라야 한다. */
function pickTable(src, anchor) {
  const i = src.indexOf(anchor);
  if (i < 0) throw new Error('앵커 없음: ' + anchor);
  return objAt(src, src.lastIndexOf('{', i));
}

function koSkillTable(src) {
  const ko = /[가-힣]/;
  let i = -1;
  while ((i = src.indexOf('"skill-name":{', i + 1)) >= 0) {
    const t = objAt(src, src.indexOf('{', i + 13));
    const v = Object.values(t);
    if (v.filter(x => typeof x === 'string' && ko.test(x)).length / v.length > 0.8) return t;
  }
  throw new Error('한국어 skill-name 테이블을 찾지 못했습니다');
}

/* 단일값과 배열을 섞어 쓰므로 항상 배열로 맞춘다. */
const arr = v => (Array.isArray(v) ? v : [v]);
/* 등급을 최대로 보므로 해금 단계 중 마지막(=가장 높은) 레벨만 남는다. */
const maxLv = e => Math.max(...arr(e.lv).map(Number));

function skillNamer(skillKo, officialNames) {
  const norm = s => String(s).replace(/[\s　]+/g, '');
  const byNorm = new Map(officialNames.map(n => [norm(n), n]));
  return zh => {
    const ko = skillKo[zh] || zh;
    const aliased = SKILL_ALIAS[ko] || ko;
    return byNorm.get(norm(aliased)) || aliased;
  };
}

/* 공식 슬러그는 두 갈래다. 기본 몬스터는 전부 붙여 쓰고("Great Jagras" → greatjagras),
   아종·희소종은 수식어만 밑줄로 뗀다("Coral Pukei-Pukei" → coral_pukeipukei). */
function slugCandidates(en) {
  const w = String(en).toLowerCase().replace(/[^a-z0-9 ]/g, '').trim().split(/\s+/);
  const joined = w.join('');
  return w.length === 1 ? [joined] : [joined, w[0] + '_' + w.slice(1).join('')];
}

/* 무기 종류별 부가 정보 — 어떤 종류에 무엇을 붙일지.
   보우건은 탄, 활은 화살·병, 슬래시액스/차지액스는 병, 건랜스는 포격,
   수렵피리는 연주, 조충곤은 곤충. 종류와 무관한 값은 보여주지 않는다. */
const EXTRA_FOR = {
  'light-gun': ['ammo'],
  'heavy-gun': ['heavy-ammo'],
  bow: ['arrow', 'bottle'],
  'switch-axe': ['sa-phial'],
  'charge-blade': ['phial'],
  gunlance: ['shelling'],
  'hunting-horn': ['songs'],
  'insect-glaive': ['kinsect'],
};

/* 사냥벌레는 공식 사이트가 정답이다 — mhn.quest 번들은 쿠루루블레이드의 공격 계통을
   틀리게 담고 있었다(切斷, 실제는 打擊). fetch-official.js 가 받아 둔 kinsect.json 의
   열거값을 번들과 같은 중국어 키로 바꿔 세트의 kinsect 를 통째로 덮는다.
   모르는 열거값은 그대로 내보내 화면에서 눈에 띄게 한다(조용히 빠뜨리지 않는다). */
const KINSECT_ENUM = {
  SMASH: '共鬥', PIERCE: '飛翔', POWDER: '粉塵',
  BLUNT: '打擊', CUT: '切斷',
  QUICK: '迅速', STAMINA: '耐力', POWER: '力量',
  SMASH_TYPE_1: '昏厥威力UP', SMASH_TYPE_2: '全力共鬥攻擊', SMASH_TYPE_3: '強化時屬性值UP',
  PIERCE_TYPE_1: '追擊頻率UP', PIERCE_TYPE_2: '制空',
  POWDER_TYPE_1: '強化時最大耐力UP', POWDER_TYPE_2: '強爆粉塵', POWDER_TYPE_3: '連爆粉塵',
  EXTEND_ENHANCEMENT: '善於採集', ENHANCEMENT_HARVEST_UP: '解除採集限制',
};

/* 탄·화살은 [종류, 레벨…] 배열, 병·포격은 문자열, 연주는 {키:곡}, 곤충은 {속성…}.
   화면에 그대로 쓸 수 있도록 짧은 문자열 배열로 눌러 담는다. */
function weaponExtra(wkey, mon, X) {
  const out = [];
  for (const field of EXTRA_FOR[wkey] || []) {
    const v = mon[field];
    if (v == null) continue;
    if (field === 'ammo' || field === 'heavy-ammo') {
      const t = X.ammo || {};
      /* [종류, 발수, 재장전, 반동]. 속성탄은 [종류, 발수] 두 칸뿐이다.
         이름표가 «LV1 관통탄» 처럼 1레벨 기준이라 접두사를 떼고 발수를 붙인다.
         접두사만 보고 갈랐더니 속성탄(화염탄·수냉탄)에서 발수가 통째로 빠졌다. */
      out.push(...v.map(a => {
        const nm = String(t[a[0]] || a[0]).replace(/^LV\d+\s*/, '');
        return a[1] != null ? `${nm} ${a[1]}` : nm;
      }));
    } else if (field === 'arrow') {
      const t = X.arrow || {};
      /* 활은 Lv1~4 네 단계이고 단계마다 종류가 다르다(연사·관통·확산).
         종류만 모으면 몇 단계에서 무엇이 나오는지가 사라진다. */
      out.push(...v.map(a => `Lv${a[1]} ${t[a[0]] || a[0]}`));
    } else if (field === 'bottle') {
      const t = X.bottle || {};
      if (t[v] && v !== 'none') out.push(t[v]);
    } else if (field === 'sa-phial' || field === 'phial') {
      const t = X[field] || {};
      if (t[v]) out.push(t[v]);
    } else if (field === 'shelling') {
      const t = X.shelling || {};
      if (t[v]) out.push(t[v] + ' 포격');
    } else if (field === 'songs') {
      const t = X.songs || {};
      // 값이 [정식명, 약칭] 형태다. 정식명을 쓴다.
      out.push(...Object.values(v).map(z => (Array.isArray(t[z]) ? t[z][0] : t[z]) || z));
    } else if (field === 'kinsect') {
      /* {type,performance,attack,bonus} — 값이 중국어 키라 wextra 의 한국어 표로 바꾼다.
         표기는 Niantic 공식 도움말(조충곤 페이지)의 한국어 용어를 따랐다. */
      const t = X.kinsect || {};
      out.push(...['type', 'attack', 'performance', 'bonus'].map(f => t[v[f]] || v[f]).filter(Boolean));
    }
  }
  return out.length ? out : null;
}

const DATA = require('path').join(__dirname, 'data');
const QUEST = 'https://mhn.quest/';

/* mhn.quest 의 번들 주소는 배포 때마다 바뀝니다. 첫 페이지에서 script 태그를 읽어 찾습니다.
   장비·곡선 데이터는 본체가 지연 로드하는 data-*.js 청크에, 한국어 이름표는 lang-ko-*.js
   청크에 따로 들어 있어 셋을 모두 받습니다. MHNKR_BUNDLE=디렉터리 로 미리 받아 둔
   세 파일(index-*.js, data-*.js, lang-ko-*.js)을 읽으면 오프라인에서도 돌 수 있습니다. */
async function fetchBundle() {
  if (process.env.MHNKR_BUNDLE) {
    const dir = process.env.MHNKR_BUNDLE;
    const pick = (re) => {
      const f = fs.readdirSync(dir).find(n => re.test(n));
      if (!f) throw new Error(`${dir} 에 ${re} 파일이 없습니다`);
      return fs.readFileSync(path.join(dir, f), 'utf8');
    };
    return { src: pick(/^index.*\.js$/), data: pick(/^data-.*\.js$/), ko: pick(/^lang-ko.*\.js$/) };
  }
  const get = async (url) => (await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0' } })).text();
  const home = await get(QUEST);
  const cands = [...home.matchAll(/<script[^>]+src="([^"]+\.js[^"]*)"/g)].map(m => m[1]);
  let src = null;
  for (const c of cands) {
    const t = await get(new URL(c, QUEST).href);
    /* import("./data-….js") 를 가진 파일이 본체입니다. */
    if (/import\("\.\/data-[^"]+\.js"\)/.test(t)) { src = t; break; }
  }
  if (!src) throw new Error('mhn.quest 번들을 찾지 못했습니다 (사이트 구조가 바뀌었을 수 있습니다)');
  const chunk = async (name) => {
    const m = src.match(new RegExp(`import\\("\\./(${name}-[^"]+\\.js)"\\)`));
    if (!m) throw new Error(`${name} 청크 주소를 본체에서 찾지 못했습니다`);
    return get(QUEST + 'assets/' + m[1]);
  };
  return { src, data: await chunk('data'), ko: await chunk('lang-ko') };
}

/* 데이터 청크는 변수명이 빌드마다 바뀌지만 export 별칭은 고정입니다
   (export{c as set,k as eq,…}). 별칭으로 변수명을 알아내 그 객체를 꺼냅니다. */
function exportedObj(data, alias) {
  const names = data.match(/export\{([^}]*)\}/)[1];
  const m = names.match(new RegExp(`(?:^|,)\\s*([\\w$]+) as ${alias}\\s*(?:,|$)`));
  if (!m) throw new Error(`데이터 청크에 ${alias} export 가 없습니다`);
  const decl = data.match(new RegExp(`[,;({]${m[1].replace('$', '\\$')}=\\{`));
  if (!decl) throw new Error(`${alias}(${m[1]}) 선언을 찾지 못했습니다`);
  return objAt(data, decl.index + decl[0].length - 1);
}

async function main() {
  const { src, data, ko } = await fetchBundle();
  const off = JSON.parse(fs.readFileSync(path.join(DATA, 'official-names.json'), 'utf8'));
  const specs = JSON.parse(fs.readFileSync(path.join(DATA, 'weapon-specs.json'), 'utf8'));
  const STYLE_MANUAL = JSON.parse(fs.readFileSync(path.join(DATA, 'style-manual.json'), 'utf8'));
  /* 병·탄·포격 등의 한국어 이름표. 게임 패치와 무관하게 거의 바뀌지 않아 저장소에 둡니다. */
  const X = JSON.parse(fs.readFileSync(path.join(DATA, 'wextra.json'), 'utf8'));
  /* 공식 사이트의 조충곤별 사냥벌레(fetch-official.js 가 생성). */
  const KIN = JSON.parse(fs.readFileSync(path.join(DATA, 'kinsect.json'), 'utf8'));

  /* 스킬 최대 레벨은 공식 스킬 페이지의 레벨 표 행 수입니다.
     skill-desc.js 가 그 표를 그대로 담고 있어 따로 표를 두지 않습니다. */
  const descSrc = fs.readFileSync(path.join(__dirname, '..', 'skill-desc.js'), 'utf8');
  const SKILLDESC = new Function(descSrc + ';return SKILLDESC;')();
  const manualSrc = fs.readFileSync(path.join(__dirname, '..', 'skill-desc-overrides.js'), 'utf8');
  const SKILLDESC_MANUAL = new Function(manualSrc + ';return SKILLDESC_MANUAL;')();
  Object.assign(SKILLDESC, SKILLDESC_MANUAL);
  const official = Object.keys(SKILLDESC);

  /* 공식 방어구 목록의 세트 나열 순서. official-names.json 의 키 순서가 곧 그 순서입니다. */
  const armorOrder = [];
  for (const k of Object.keys(off.armor)) {
    const set = k.replace(/_(head|chest|arms|waist|legs)$/, '');
    if (!armorOrder.includes(set)) armorOrder.push(set);
  }

  const skillMax = {};   // 이름은 maxLv() 함수와 겹치지 않게 둔다
  /* 스킬 이름은 별칭 적용 전 표기일 수 있어, 장비 스킬과 같은 규칙으로 정규화해야
     짝이 맞습니다(예: '공격 활성화' → '공격 활성'). */
  const normName = (n) => {
    const a = SKILL_ALIAS[n] || n;
    const key = String(a).replace(/[\s　]+/g, '');
    return official.find(o => String(o).replace(/[\s　]+/g, '') === key) || a;
  };
  for (const [k, rows] of Object.entries(SKILLDESC)) {
    const n = rows[rows.length - 1][0];
    if (n > 0) skillMax[normName(k)] = n;
  }

  const B8 = exportedObj(data, 'eq');          // 장비 스킬·표류슬롯
  const I8 = exportedObj(data, 'set');         // 몬스터별 속성·곡선 참조
  const K7 = exportedObj(data, 'weaponVal');   // 등급별 공격력·속성 곡선
  const skillKo = koSkillTable(ko);
  /* mhn.quest 의 한국어 표기가 공식 표기와 다른 몬스터. */
  const MON_KO_FIX = { 멜제나: '멜-제나' };
  const monKo = pickTable(ko, 'anja:"안쟈나프"');
  for (const k of Object.keys(monKo)) if (MON_KO_FIX[monKo[k]]) monKo[k] = MON_KO_FIX[monKo[k]];
  const monEn = pickTable(src, 'anja:"Anjanath"');
  for (const [source, key] of Object.entries(SET_KEYS)) {
    monKo[key] = monKo[source];
    monEn[key] = monEn[source];
  }
  const skillName = skillNamer(skillKo, official);

  /* 무기 스킬. 소재 공통은 raw.weapon 이지만, 종류마다 스킬이 다른 소재는 종류 키에
     따로 든다(raw['long-sword'] 등). 종류 키는 공통에 더하는 게 아니라 통째로 갈음한다
     — 은룡 쌍검처럼 공통 스킬을 그대로 되풀이한 뒤 한 줄을 더 얹은 예가 있다.
     공통이 'varies'(=«무기 종류에 따라 다름») 하나뿐인 소재(바젤기우스·이블조 등)는
     종류 키가 전부 있으므로 그 자리표시자를 버리면 공통이 빈다. */
  const wsk = list => (list || []).filter(e => e.skill !== 'varies')
    .map(e => ({ s: skillName(e.skill), lv: maxLv(e) }));

  const armorSets = new Set(Object.keys(off.armor).map(k => k.replace(/_(head|chest|arms|waist|legs)$/, '')));
  const sets = [];
  const warn = [];
  const kinMiss = [];

  for (const [source, raw] of Object.entries(B8)) {
    const key = SET_KEYS[source] || source;
    if (onlySets && !onlySets.includes(key)) continue;
    if (HAND_SETS.some(s => s.key === key)) continue;
    const en = monEn[key] || key;
    const cands = slugCandidates(en);
    const slug = SLUG_FIX[key] || cands.find(c => armorSets.has(c)) || null;
    const mon = I8[source] || {};

    const pieces = {};
    for (const s of SLOTS) {
      if (!Array.isArray(raw[s])) continue;
      const name = slug ? off.armor[`${slug}_${PART_SUFFIX[s]}`] : null;
      if (!name) warn.push(`${key}/${s}`);
      pieces[s] = {
        name: name || `${monKo[key] || key} ${PART_KO[s]}`,
        skills: raw[s].map(e => ({ s: skillName(e.skill), lv: maxLv(e) })),
        slot: ((raw.slot && raw.slot[s]) || []).length,   // 최대 등급이면 전부 해금
      };
    }

    /* 무기: 소재 하나에 최대 14종류. 스킬은 소재 공통이고 이름·속성만 종류별로 다르다.
       공격력은 무기 종류와 무관하게 같은 곡선을 쓴다(공식 페이지로 확인). */
    /* 공식 목록에 이 소재의 무기가 하나라도 있으면 그 목록만 믿는다.
       종류마다 실제로 존재하는지가 다르므로(랜스 46종 vs 슬래시액스 53종),
       eff 만 보고 채우면 없는 무기를 만들어낸다. */
    const officialName = (suffix) => [slug, ...cands].filter(Boolean)
      .map(c => off.weapon[`${c}_${suffix}`]).find(Boolean);
    const hasOfficial = WEAPONS.some(([, suffix]) => officialName(suffix));

    /* 이벤트 장비는 공식 목록에 없어서 종류를 알 방법이 제작비용 표뿐이다.
       forge/craft 에 weapon 이 없으면 무기가 아예 없고(봄 축제26 등),
       무기 종류 키가 있으면 그 종류만 따로 제작된다는 뜻이다(이스터25 = 대검·차지액스).
       종류 키가 하나도 없으면 비용표 하나로 전 종류를 만드는 형태라 그대로 둔다.
       몬스터 소재는 공식 목록이 있으므로 이 규칙을 쓰지 않는다. */
    const isEvent = groupOf(key, mon) === 1;
    const ovr = isEvent ? EVENT_WEAPONS[key] : null;
    const forgeKeys = new Set([...Object.keys(mon.forge || {}), ...Object.keys(mon.craft || {})]);
    const evtTypes = new Set([...forgeKeys, ...Object.keys(raw)].filter(k => WEAPON_KEYS.has(k)));
    /* 비용표가 없어도 확인된 무기가 있으면 만든다(봄 축제26 로즈어썰트). */
    const evtNoWeapon = isEvent && !ovr && !forgeKeys.has('weapon');
    const evtOnly = ovr ? new Set(ovr.types) : (isEvent && evtTypes.size ? evtTypes : null);

    /* noWeapon 소재(가죽·합금)는 방어구만 있다. 이걸 안 보면 공식 'ore' 슬러그를
       공유하는 가죽에 광석 무기 이름이 붙는다. */
    const weapons = [];
    for (const [wkey, suffix, wko] of ((raw.noWeapon || evtNoWeapon) ? [] : WEAPONS)) {
      if (evtOnly && !evtOnly.has(wkey)) continue;
      const official = officialName(suffix);
      const elem = (mon.eff && (mon.eff[wkey] || mon.eff.all)) || null;
      /* 이벤트 장비는 공식 목록에 아예 없다. 그때만 "소재명 + 종류" 로 대체한다.
         (mhn.quest 도 이벤트 장비를 소재명으로 표시한다) */
      const name = (ovr && ovr.names[wkey]) || official || (hasOfficial ? null : (elem ? `${monKo[key] || key} ${wko}` : null));
      if (!name) continue;
      /* 조충곤은 공식 사냥벌레로 번들 값을 덮는다. 공식 목록에 없는 무기(이벤트)만 번들대로. */
      let wmon = mon;
      const officialId = [slug, ...cands].filter(Boolean).map(c => `${c}_${suffix}`).find(id => specs[id]);
      const spec = specs[officialId];
      if (spec) wmon = { ...mon, ...(spec.shelling ? { shelling: spec.shelling } : {}), ...(spec.phial ? { phial: spec.phial } : {}) };
      if (wkey === 'insect-glaive') {
        const spec = [slug, ...cands].filter(Boolean).map(c => KIN[`${c}_${suffix}`]).find(Boolean);
        const z = e => KINSECT_ENUM[e] || e;
        if (spec) wmon = { ...mon, kinsect: { type: z(spec.type), attack: z(spec.attack), performance: z(spec.perf), bonus: z(spec.bonus) } };
        else if (mon.kinsect) kinMiss.push(key);
      }
      const curve = elem && mon[elem];
      const atk = curve && K7[curve.base] ? K7[curve.base].at(-1) : null;
      const ele = curve && curve.ele && K7[curve.ele] ? K7[curve.ele].at(-1) : null;
      /* 회심(%). 음수인 무기가 많아 0 과 없음을 구분해야 한다. */
      const crit = curve && curve.crit && K7[curve.crit] ? K7[curve.crit].at(-1) : (curve ? 0 : null);
      weapons.push({
        t: wkey, tn: wko, name,
        e: elem && elem !== 'white' ? ELEM_KO[elem] || elem : null,
        atk: spec?.atk ?? atk, ele: spec ? (spec.ele || null) : ele, crit: spec?.crit ?? crit,
        /* 출처보다 먼저 열린 스타일강화는 사용자 확인값(style-manual.json)으로 선택을 연다. */
        ...(spec ? { officialId, styleSelectable: spec.styleSelectable || !!STYLE_MANUAL[key] } : {}),
        x: weaponExtra(wkey, wmon, X),
        /* 종류 전용 스킬이 있을 때만 담는다. 없으면 세트의 weaponSkills 를 쓴다.
           공식에 장비 스킬이 있으면 번들보다 우선한다(아래에서 세트 공통과 비교해 정리). */
        ...(spec?.sk ? { sk: spec.sk.map(x => ({ s: normName(x.s), lv: x.lv })), officialSk: true }
          : raw[wkey] ? { sk: wsk(raw[wkey]) } : {}),
      });
    }

    if (!Object.keys(pieces).length && !weapons.length) continue;
    /* 세트 공통 무기 스킬: 공식 스킬이 있는 무기가 모두 같은 스킬이면 그것을 공통으로 쓴다
       (번들이 공식 공개 전 데이터를 담고 있어도 공식이 이긴다). 공통과 같은 무기별 스킬은 지운다. */
    const bundleSkills = wsk(raw.weapon);
    let weaponSkills = bundleSkills;
    const officialSks = [...new Set(weapons.filter(w => w.officialSk).map(w => JSON.stringify(w.sk)))];
    if (officialSks.length === 1) {
      weaponSkills = JSON.parse(officialSks[0]);
      // 공식에 없는 무기(공개 전)는 번들 공통 스킬을 그대로 쓴다.
      for (const w of weapons) if (!w.officialSk && !w.sk) w.sk = bundleSkills;
    }
    for (const w of weapons) {
      if (w.sk && JSON.stringify(w.sk) === JSON.stringify(weaponSkills)) delete w.sk;
      delete w.officialSk;
    }
    sets.push({
      key,
      name: monKo[key] || key,
      /* 게임 진행(해금) 순서. 목록을 이 순서로 두면 실제 플레이 흐름과 같아
         원하는 장비를 훑어 찾기 쉽습니다. */
      u: mon.unlock ?? 99,
      id: mon.id ?? 9999,
      g: groupOf(key, mon),
      /* 공식 방어구 페이지 순서. 목록에 없으면(이벤트 장비) 뒤로 보냅니다. */
      o: (i => (i < 0 ? 999 : i))(armorOrder.indexOf(slug)),
      pieces,
      weaponSkills,
      weapons,
    });
  }

  for (const h of HAND_SETS) {
    if (onlySets && !onlySets.includes(h.key)) continue;
    sets.push(h);
  }

  if (onlySets) {
    for (const key of onlySets) {
      if (!sets.some(s => s.key === key)) throw new Error(`원본에 ${key} 세트가 없습니다`);
    }
    const current = new Function(fs.readFileSync(path.join(__dirname, '..', 'build-data.js'), 'utf8') + ';return BUILD;')();
    sets.push(...current.sets.filter(s => !onlySets.includes(s.key)));
  }
  sets.sort((a, b) => a.g - b.g || a.u - b.u || a.id - b.id);

  /* 장비 스킬 레벨이 스킬 최대치를 넘으면 최대치로 자른다. 패치로 최대치가 줄어도 번들은 늦게 바뀐다
     (2026-12-09 집중 5→3: 카니발26 대검·해머·활의 집중 5가 게임에서 3으로 줄었음, 사용자 확인). 자른 것은 알린다. */
  const clamped = [];
  const clamp = (where, list) => (list || []).forEach(x => {
    if (skillMax[x.s] && x.lv > skillMax[x.s]) { clamped.push(`${where} ${x.s} ${x.lv}→${skillMax[x.s]}`); x.lv = skillMax[x.s]; }
  });
  for (const s of sets) {
    for (const [part, p] of Object.entries(s.pieces)) clamp(`${s.key}/${part}`, p.skills);
    clamp(`${s.key}/무기 공통`, s.weaponSkills);
    for (const w of s.weapons) clamp(`${s.key}/${w.t}`, w.sk);
  }
  if (clamped.length) process.stderr.write(`스킬 최대치로 자름 ${clamped.length}개: ${clamped.join(', ')}\n`);

  const out = {
    parts: SLOTS.map(s => ({ k: s, n: PART_KO[s] })),
    weaponTypes: WEAPONS.map(([k, , n]) => ({ k, n })),
    /* 빌드에 실제로 쓰이는 스킬만 남긴다 */
    maxLv: Object.fromEntries(Object.entries(skillMax).filter(([k]) =>
      sets.some(s => [...Object.values(s.pieces).flatMap(p => p.skills), ...s.weaponSkills,
        ...s.weapons.flatMap(w => w.sk || [])].some(x => x.s === k)))),
    sets,
  };

  const nw = sets.reduce((n, s) => n + s.weapons.length, 0);
  const withAtk = sets.reduce((n, s) => n + s.weapons.filter(w => w.atk).length, 0);
  process.stderr.write(`세트 ${sets.length} / 방어구 ${sets.reduce((n, s) => n + Object.keys(s.pieces).length, 0)} / `
    + `무기 ${nw} (공격력 있음 ${withAtk})\n`);
  if (warn.length) process.stderr.write(`공식 이름 없어 대체 ${warn.length}개 (이벤트 장비)\n`);
  if (kinMiss.length) process.stderr.write(`공식 사냥벌레 없어 번들값 사용 ${kinMiss.length}개: ${kinMiss.join(', ')}\n`);

  /* 아이콘 받는 도구가 쓸 영문 이름표. 참조 사이트가 «great_jagras» 처럼 영문
     스네이크로 파일을 두어서, 짧은 키(g-jagr)만으로는 주소를 만들 수 없습니다. */
  /* 수동 세트는 번들 이름 대신 손으로 둔 값(en, 없으면 기존 항목)을 지킨다. */
  const enFile = path.join(DATA, 'monster-en.json');
  const oldEn = fs.existsSync(enFile) ? JSON.parse(fs.readFileSync(enFile, 'utf8')) : {};
  const enOf = s => HAND_SETS.some(h => h.key === s.key) ? s.en || oldEn[s.key]
    : onlySets && !onlySets.includes(s.key) ? oldEn[s.key] : monEn[s.key];
  fs.writeFileSync(enFile,
    JSON.stringify(Object.fromEntries(sets.map(s => [s.key, enOf(s) || s.en || s.key])), null, 1) + '\n');

  const output = '/* 자동 생성 파일 — tools/build-builddata.js 로 다시 만듭니다. 직접 수정하지 마세요. */\n'
    + 'const BUILD = ' + JSON.stringify(out) + ';\n';
  if (process.argv.includes('--write')) fs.writeFileSync(path.join(__dirname, '..', 'build-data.js'), output);
  else process.stdout.write(output);
}

/* CLI 실행 */
module.exports = { exportedObj, SET_KEYS };
if (require.main === module) main().catch(e => { process.stderr.write('실패: ' + e.message + '\n'); process.exit(1); });
