/* 빌드 탭 — 여러 빌드를 카드로 만들고 스킬 합계를 비교합니다.
 *
 * 데이터: build-data.js(BUILD, 장비·무기), build-styles.js(BD_SP/BD_STYLES),
 *         smelt-data.js(SMELT, 표류석 색상별 스킬 풀).
 * 장비 등급은 항상 최대(10 Lv5) 기준입니다.
 *
 * app.js 와 파일을 나눈 이유: 빌드 화면이 크고 독립적이라 서로의 편집이 얽히지 않게
 * 하려는 것입니다. app.js 의 showTab() 이 drawBuild() 를 부릅니다.
 */

const BD_KEY = 'mhnkr.builds';
const BD_MAX = 100;               // 카드 상한. 실수로 무한 복제되는 것만 막는 안전핀입니다.
const BD_PARTS = () => BUILD.parts;

/* 표류석: 색상별 스킬 풀을 표류연성 데이터에서 그대로 가져옵니다.
   같은 정보를 두 곳에 두면 게임 업데이트 때 한쪽만 낡습니다. */
const bdStones = () => (typeof SMELT === 'undefined' ? [] : SMELT.groups);

/* 표류석으로만 붙는 스킬은 build-data.js 의 maxLv 와 skill-desc.js 양쪽에서 빠져 있습니다 —
   생성기가 «빌드에 실제로 쓰이는 스킬» 을 장비와 무기에서만 추리기 때문입니다(12종).
   그런 스킬도 레벨별 설명은 표류연성 데이터에 이미 있으므로 여기서 빌려 씁니다.
   레벨 칸은 표류연성 쪽이 문자열이라 숫자로 맞춥니다 — SKILLDESC 와 같은 모양이어야
   찾는 쪽(bdSkillDesc)이 한 벌로 돕니다. */
const bdStoneLevels = name => {
  for (const g of bdStones()) for (const s of g.skills) {
    if (s.name === name && s.levels) return s.levels.map(([lv, d]) => [Number(lv), d]);
  }
  return null;
};

const bdNewBuild = () => ({
  n: '', w: null, wt: 'shield-sword', st: 0,
  helm: null, mail: null, gloves: null, belt: null, greaves: null,
  ds: { helm: [], mail: [], gloves: [], belt: [], greaves: [] },
  /* 켜 둔 조건부 스킬 이름. 기본은 전부 꺼짐입니다. */
  cond: {}, bowEfficiency: false, style20: false, params: [null, null, null], shellMode: null, shellDetailsOpen: false,
});

let bdState = { builds: [bdNewBuild()], detail: false };
let bdWeaponFilter = ''; // 화면만 거른다. 카드 이벤트는 원래 빌드 첨자를 사용한다.
const bdVisibleBuilds = () => bdState.builds.map((b, bi) => ({ b, bi })).filter(({ b }) => !bdWeaponFilter || b.wt === bdWeaponFilter);

let bdSetIndex, bdSetSource, bdSetCount;
const bdSet = key => {
  if (!key) return undefined;
  if (bdSetSource!==BUILD.sets || bdSetCount!==BUILD.sets.length) {
    bdSetSource=BUILD.sets; bdSetCount=BUILD.sets.length; bdSetIndex=new Map();
    BUILD.sets.forEach((s,i)=>{if(!bdSetIndex.has(s.key)) bdSetIndex.set(s.key,{s,i});});
  }
  const hit=bdSetIndex.get(key);
  return hit && BUILD.sets[hit.i]===hit.s && hit.s.key===key ? hit.s : BUILD.sets.find(s=>s.key===key);
};
/* 자동빌드 계산이 쓰는 고정 순서(공식 방어구 순번). 동점 후보의 순서가 바뀌지 않게 화면 정렬과 나눈다. */
const bdOrderedSets = () => [...BUILD.sets].sort((a, b) =>
  (a.o ?? 999) - (b.o ?? 999) || a.g - b.g || a.u - b.u || a.id - b.id);
/* 화면 목록 순서: 몬스터 → 이벤트 → 기본 소재, 각각 가나다순 (2026-12-23 사용자). 아종·희소종은 이름이 이어져 원종 뒤에 붙는다. */
const bdListSets = wt => [...BUILD.sets].sort((a, b) => a.g - b.g || bdKoCompare(bdSetLabel(a, wt), bdSetLabel(b, wt)));
/* 목록·카드의 큰 이름. 고유 이름이 있는 이벤트 무기는 이벤트 이름 대신 무기 이름(동계 축제26 → 스노우툴, 2026-12-23 사용자). */
const bdSetLabel = (s, wt) => {
  const w = s.g === 1 && wt && s.weapons.find(x => x.t === wt);
  return w && w.name !== `${s.name} ${w.tn}` ? w.name : s.name;
};
const bdWeaponOf = b => {
  const s = bdSet(b.w);
  return s ? s.weapons.find(w => w.t === b.wt) || null : null;
};
/* 무기 스킬은 소재 공통이지만 종류마다 다른 소재가 있습니다(바젤기우스·이블조 등).
   그런 무기는 자기 스킬을 sk 로 들고 오므로 그것을 먼저 봅니다. */
const bdWSkills = (s, w) => (w && w.sk) || (s ? s.weaponSkills : []);
const bdStylesOf = wt => (typeof BD_STYLES !== 'undefined' && BD_STYLES[wt]) || [];
const bdSpOf = wt => (typeof BD_SP !== 'undefined' && BD_SP[wt]) || null;

const BD_PARAM_LEVELS = [10, 15, 20];
/* 스타일 강화 최대 레벨. 대부분 20이고, 카니발26처럼 5까지만 열리는 무기는 프로필에 maxLevel 을 둔다 (2026-11-18 사용자).
   그 레벨을 넘는 파라미터 칸은 선택지가 없어 꺼진다. */
const bdStyleMax = info => info?.profile?.maxLevel || 20;
const bdStyleLabel = info => `스타일강화 Lv${bdStyleMax(info)} 적용`;
const bdParamOpen = (info, i) => !!info.active && !!info.profile.parameters[BD_PARAM_LEVELS[i]]?.length;
const BD_PARAM_NAMES = { atk: '공격력', crit: '회심률', ele: '속성' };
function bdStyleInfo(b) {
  const record = typeof BD_STYLE_DATA !== 'undefined' && BD_STYLE_DATA.weapons[b.w + ':' + b.wt];
  const profile = record?.status === 'supported' ? BD_STYLE_DATA.profiles[record.profile] : null;
  const params = BD_PARAM_LEVELS.map((lv, i) => profile?.parameters[lv]?.find(p => p.stat === b.params?.[i]) || null);
  const selectable = bdWeaponOf(b)?.styleSelectable ?? !!profile, active = !!profile && !!b.style20;
  /* Lv20 적용을 먼저 켜고 스타일·파라미터를 고른다. 기본 스타일로도 Lv20 적용 가능 (2026-10-19 사용자).
     강화 수치가 미확인인 무기는 Lv20 적용이 없으므로 스타일만 고른다. */
  const stylePick = selectable && (active || !profile);
  return { record, profile, params, selectable, stylePick, available: !!profile, active };
}

function bdWeaponBase(b) {
  const w = bdWeaponOf(b), info = bdStyleInfo(b);
  const base = { atk: w?.atk || 0, ele: w?.ele || 0, crit: w?.crit || 0 };
  if (!info.active) return base;
  for (const stat of ['atk', 'ele', 'crit']) base[stat] = info.record.base[stat] + info.profile.bonus20[stat]
    + info.params.reduce((sum, p) => sum + (p?.stat === stat ? p.value : 0), 0);
  return base;
}

function bdBuildWSkills(b) {
  const skills = bdWSkills(bdSet(b.w), bdWeaponOf(b));
  const info = bdStyleInfo(b);
  const extra = info.active ? (BD_STYLE_UNLOCKS[b.w] || []).filter(x => x.level <= bdStyleMax(info) && (!x.t || x.t.includes(b.wt))) : [];
  return [...skills, ...extra.map(({ s, lv }) => ({ s, lv }))];
}

function bdNormalizeParams(b) {
  // 스타일을 골랐다면 Lv20 기준: 예전 빌드·공유 링크의 '스타일만 선택'은 Lv20 적용으로 옮긴다 (2026-10-19 사용자).
  if (b.st && !b.style20 && bdStyleInfo(b).profile) b.style20 = true;
  const info = bdStyleInfo(b);
  b.params = info.params.map(p => p?.stat || null);
  if (!info.stylePick) b.st = 0;
}

function bdParamSlots(b, bi) {
  const info = bdStyleInfo(b);
  return `<span class="bd-params">${info.params.map((p, i) => {
    const label = `Lv${BD_PARAM_LEVELS[i]} 파라미터: ${p ? BD_PARAM_NAMES[p.stat] + ' +' + p.value + (p.stat === 'crit' ? '%' : '') : '미선택'}`;
    return `<button class="bd-gem ${p?.stat || 'empty'}" data-param="${bi}:${i}" title="${esc(label)}" aria-label="${esc(label)}"${bdParamOpen(info, i) ? '' : ' disabled'}>${p ? { atk: '+', crit: '✦', ele: '◆' }[p.stat] : ''}</button>`;
  }).join('')}</span>`;
}

function bdStyleControl(b, bi) {
  if (!bdWeaponOf(b)) return '';
  const info = bdStyleInfo(b);
  const reason = !info.profile ? info.record?.status === 'unsupported' ? '강화 미지원' : '강화 정보 미확인' : '';
  return `<span class="bd-style-controls"><label><input type="checkbox" data-style20="${bi}"${info.active ? ' checked' : ''}${info.available ? '' : ' disabled'}>${bdStyleLabel(info)}</label>
    ${reason ? `<small>${reason}</small>` : ''}</span>`;
}

function bdSave() {
  /* 저장이 막힌 브라우저(사파리 «모든 쿠키 차단», 쿼터 초과)에서도 화면까지 죽이지
     않습니다 — 이번 방문 동안은 메모리로 동작하고 저장만 안 됩니다. */
  try { localStorage.setItem(BD_KEY, JSON.stringify(bdState)); } catch (e) { /* 무시 */ }
}

/* 부위가 가진 표류 슬롯 수. 슬롯보다 많이 끼워진 표류석은 무시합니다. */
function bdSlotCount(b, part) {
  const s = bdSet(b[part]);
  return s && s.pieces[part] ? s.pieces[part].slot : 0;
}

/* 한 빌드의 스킬 합계 — 장비 + 무기 + 표류석 */
/* 스킬 설명에 «공격력이 50 상승한다» 처럼 수치가 그대로 적혀 있어 그 문장을 읽습니다.
   조건이 붙은 스킬(«약점을 공격하면 …», «체력이 최대일 때 …»)은 상시 수치가 아니라
   빼고, 조건어가 효과 앞에 오는지로 가릅니다. */
const BD_COND = /때|하면|되면|중에는|동안|이하|뒤|그룹 사냥|사용 시|공격 시|명중|가드|부활|포효|모으기|상태 중/;
const BD_DAMAGE_SCOPE = {
  '비연': '공중 공격 기준', '추격': '몬스터 부위 파괴 후', '불퇴전': '회피 없이 10초 경과',
  '특수 스킬 위력 상승': 'SP 특수 스킬 공격 기준', '적정 거리 위력 UP': '적정 거리의 탄·화살 기준',
  '차지 스톡': '모으기 공격 기준', '멸진룡의 갈망': 'SP 대신 대미지를 고를 때 (공격으로 특수 게이지가 안 참)',
  '과감': '저스트 회피 대신 가드·카운터로 버틸 때',
  '통상탄·속성 통상탄 강화': '지정된 통상탄·속성탄 기준',
  '참렬탄/속성 참렬탄 강화': '지정된 참렬탄·속성 참렬탄 기준',
};
/* 탄 강화는 보우건의 실제 보유 탄종에만 적용한다. 관통/산탄/철갑을 통상탄으로 보지 않는다. */
const BD_AMMO_BOOST = {
  '통상탄·속성 통상탄 강화': /^(통상탄|화염탄|수냉탄|전격탄|빙결탄|멸룡탄)$/,
  '참렬탄/속성 참렬탄 강화': /^참렬(화염|수냉|전격|빙결|멸룡)?탄$/,
};
/* 동작 전용 스킬의 무기 제한. 장비 스킬 목록은 유지하고 계산 효과만 제한한다. */
const BD_SKILL_WEAPONS = { '변형 공격 강화': ['switch-axe', 'charge-blade'], '체인지 부스트': ['dual-blades', 'switch-axe', 'charge-blade'] };
const BD_STATUS_BOOST = { '추가 공격【독】': '독', '추가 공격【마비】': '마비', '추가 공격【폭파】': '폭파' };
const bdHasStatus = (w, status) => w?.e === status || (w?.t === 'switch-axe' && (w.x || []).includes(status + '병'));
const bdStatusBoostApplies = (name, w) => bdHasStatus(w, BD_STATUS_BOOST[name]);
/* 조건부 스킬 발동률(%): 켜진 조건부 효과는 효과 × 발동률의 기대값으로 계산한다 (docs/SKILLS.md '발동률', 2026-10-20 사용자).
   출처는 나우칼 빌드 편집기 기본값. w=무기별 값. 표에 없는 조건부 스킬(탄 강화·SP 공격 등)은 켜지면 100%.
   추가 공격 독·마비는 상태 유지율, 폭파는 발동 1회당 10% (2026-10-19). 독 지속 피해는 미반영. */
const BD_RATE = {
  '완전 충전': 100, '연격': 90, '약점 특효': 85, '앙심': 85, '저스트 교격【지속】': 85,
  '진가 발휘': 80, '무심': 80, '공격적인 방어': 80, '견수공세': 80, '겁혈 망토': 80, '체인지 부스트': 80, '저스트 모으기 해방': 80,
  '적정 거리 위력 UP': 80, '차지 마스터': 80, '비연': { d: 80, w: { 'dual-blades': 20, hammer: 20, 'switch-axe': 20 } },
  '기습': 75, '돌파구': 75, '매진': 70, '추격': 60, '힘의 해방': 55, '투기 활성': 53,
  '용맹': 50, '불퇴전': 50, '귀화 망토': 50, '속성 공격 증강【SP】': 50, '차지 스톡': 50, '전화위복': 50,
  '유타·향음 강화': 20, '저스트 교격': 10, '변형 공격 강화': 10,
  '추가 공격【독】': 27, '추가 공격【마비】': 20, '추가 공격【폭파】': 10,
};
/* 힘 모으기【마비】 발동률(%, Lv1~3): 최대 누적(레벨 공격력 × 최대 횟수) 대비 전투 평균. 한 판 마비 횟수별 (2026-12-28 사용자: 10성 기준 2회,
   수렵피리 향타 3회 = 운용 규칙 행 paralysis). 내성이 마비마다 2배라 n번째 마비는 첫 마비 시점의 1·3·7배에 걸린다고 보고 구간 평균을 5% 단위로 맞췄다. */
const BD_PARALYSIS_SURGE = { 2: [75, 50, 35], 3: [90, 80, 60] };
/* 다른 스킬을 켜면 바뀌는 발동률 (2026-10-31 사용자): 멸진룡의 갈망을 쓰면 전투 시작 때 채운 SP를 위험할 때 회피기로
   중간쯤 한 번 쓰고 다시 차지 않아, 그 뒤에만 무심이 발동한다(50~60%). 멸진룡이 없으면 SP를 초반에 써서 무심을 오래 받는다. */
const BD_RATE_WITH = { '무심': { with: '멸진룡의 갈망', rate: 55 } };
const bdRate = (name, w) => { const r = BD_RATE[name]; return r == null ? 100 : typeof r === 'number' ? r : r.w[w?.t] ?? r.d; };
/* 공격 묶음: 특정 공격에서만 터지는 스킬은 그 공격의 비중으로 따로 계산한다.
   점수 = 비중 × (묶음 스킬 100% 적용) + (1 − 비중) × (묶음 스킬 없음). 효과를 평균내면 두 효과가 곱해지는 몫과 회심 100% 상한이 틀어진다.
   - 차지 묶음: 운용 규칙 행의 charge {rate, skills, label} (예: 해머 수면 치기의 유타·향음 강화 + 차지 마스터, 2026-10-22 사용자,
     수렵피리 기본의 향음 묶음 = 향음 공격 비중, 2026-10-30 사용자, 중순격의 방패 묶음 = 방패 타격 비중, 2026-12-28 사용자).
   - 변형 공격: 변형 공격 강화를 쓰는 무기는 변형 공격 타격만 발동률 비중으로 따로 계산한다. 그 타격의 회심은 100%에서 멈추고
     나머지 공격은 남은 회심으로 계산한다. 변형 공격 강화가 붙는 타격에는 체인지 부스트가 항상 붙는다(also) (2026-10-25 사용자).
     운용 규칙 행의 morphWith 스킬은 그 타격에만 붙어 묶음에 함께 넣는다 (예: 차지액스 검 강화 비연 = 엑스호퍼 타격만, 2026-10-25 사용자). */
const bdRuleCache = new Map();
function bdStyleRule(b) {
  if (typeof abStyleRow !== 'function') return null;
  const key = [b.w, b.wt, b.st, b.snsMode].join('|');
  if (!bdRuleCache.has(key)) { if (bdRuleCache.size >= 512) bdRuleCache.clear(); bdRuleCache.set(key, abStyleRow(b) || null); }
  return bdRuleCache.get(key);
}
function bdBranch(b, w = bdWeaponOf(b)) {
  const charge = bdStyleRule(b)?.charge;
  if (charge) return { label: charge.label || '차지 묶음', rate: charge.rate, skills: charge.skills, also: [] };
  if (BD_SKILL_WEAPONS['변형 공격 강화'].includes(b.wt))
    return { label: '변형 공격', rate: bdRateFor(b, '변형 공격 강화', w), skills: ['변형 공격 강화', ...(bdStyleRule(b)?.morphWith || [])], also: ['체인지 부스트'] };
  return null;
}
/* 스타일별 발동률: 운용 규칙 행의 rates가 BD_RATE를 덮어쓴다 (예: 해머 임팩트 크레이터 비연 60%, 2026-10-22 사용자). */
const bdRateFor = (b, name, w) => bdStyleRule(b)?.rates?.[name] ?? bdRate(name, w);
/* 축적 확률 = (100 + 가산) ÷ 3, 최대 100% (나우칼 '상태 이상 발동률', 정면 기준). 기습【상태 이상】은 후방 조건이라 넣지 않는다. */
const BD_BUILDUP_BONUS = { '하룡의 독 안개': ['독', [35, 70, 100]], '염왕룡의 폭발가루': ['폭파', [35, 70, 100]], '추가 공격【폭파】': ['폭파', [20, 40, 60, 80, 100]] };
const bdBuildupChance = (lvOf, w) => Math.min(100, (100 + [...lvOf].reduce((n, [s, lv]) => {
  const [status, add] = BD_BUILDUP_BONUS[s] || [];
  return n + (status && lv > 0 && bdHasStatus(w, status) ? add[Math.min(lv, add.length) - 1] : 0);
}, 0)) / 3);
const bdBuildupApplies = w => ['독', '마비', '수면', '폭파'].includes(w?.e)
  || (w?.t === 'switch-axe' && (w.x || []).some(x => /^(독|마비|수면|폭파)병$/.test(x)));
const bdAmmoBoostApplies = (name, w) => ['light-gun', 'heavy-gun'].includes(w?.t)
  && (w.x || []).some(x => BD_AMMO_BOOST[name].test(x.trim().split(/\s+/)[0]));
/* 비교 탄 기준. 계열만 판단하며 탄별 모션/피해/사격 비중은 만들지 않는다. */
const bdAmmoFamily = x => {
  const name = String(x || '').trim().split(/\s+/)[0];
  return ['철갑', '용격', '확산', '참렬', '관통', '산탄'].find(k => name.includes(k))
    || (/^(통상탄|화염탄|수냉탄|전격탄|빙결탄|멸룡탄)$/.test(name) ? '통상' : null);
};
const bdCompareAmmo = b => ['light-gun', 'heavy-gun'].includes(b.wt)
  && Number.isInteger(b.ammoSlot) ? bdWeaponOf(b)?.x?.[b.ammoSlot] : null;
const bdScoreWeapon = b => {
  const w = bdWeaponOf(b), ammo = bdCompareAmmo(b);
  return { ...w, ...(ammo ? { x: [ammo] } : {}),
    fallbash: b.wt === 'shield-sword' && !b.st && b.snsMode === 'fallbash', paralysis: bdStyleRule(b)?.paralysis || 2,
    shield: !!bdStyleRule(b)?.charge?.skills.includes('중순격') };
};

/* 경지 설명의 순서 차이를 흡수한다. 데이터에 설명이 추가되면 원래 스킬에 연결된다. */
function bdSkillGate(desc) {
  let m = /Lv(\d+) 이상의 '(.+?)' 스킬이 발동 중일 때/.exec(desc);
  if (m) return { s: m[2], lv: +m[1], end: m.index + m[0].length };
  m = /(?:스킬 '(.+?)'|(.+?)) Lv(\d+) 이상이 (?:발동 중일 때|활성화되어 있을 때)/.exec(desc);
  return m ? { s: m[1] || m[2], lv: +m[3], end: m.index + m[0].length } : null;
}

function bdCombineEffects(effects) {
  const list = [], fields = ['k', 'el', 'hpx'];
  for (const e of effects) {
    const same = list.find(x => fields.every(k => x[k] === e[k])
      && ['pct', 'onCrit', 'perBaseCrit'].every(k => !!x[k] === !!e[k])
      && Number.isFinite(x.v) && Number.isFinite(e.v));
    if (same) same.v += e.v; else list.push({ ...e });
  }
  return list;
}

const BD_PENDING_SKILLS = new Set(['표적이 될 각오', '강갑신']);
function bdEffects(desc, name = '', weapon = null) {
  // 'LvN의 효과와 더불어'는 LvN 효과를 물려받는다 (예: 견인불발 3 = Lv2 회심 +50% + 자체 열상).
  const inherit = name && /^Lv(\d)의 효과와 더불어\s*/.exec(desc);
  if (inherit) return [...bdEffects(bdSkillDesc(name, +inherit[1]) || '', name, weapon), ...bdEffects(desc.slice(inherit[0].length), name, weapon)];
  const gun = ['light-gun', 'heavy-gun'].includes(weapon?.t);
  const families = gun ? (weapon.x || []).map(bdAmmoFamily) : [];
  // 차지액스 포술은 병 공격에만 들어가고 다른 빌드를 넘지 못해 점수에서 뺀다 (2026-10-19 사용자, weapons/charge-blade.md).
  if (['포술','포술·경지'].includes(name) && !['light-gun','heavy-gun','gunlance'].includes(weapon?.t)) return [];
  if (gun && name === '적정 거리 위력 UP' && !families.some(x => ['통상','산탄','관통'].includes(x))) return [];
  if (gun && ['포술','포술·경지'].includes(name) && !families.some(x => ['철갑','용격'].includes(x))) return [];
  if (['저스트 교격', '저스트 교격【지속】'].includes(name) && weapon?.fallbash) {
    const m = /대미지가 (\d+)% 증가/.exec(desc);
    const scope = name === '저스트 교격' ? '폴배시 · 저스트 회피 후 다음 공격' : '폴배시 · 저스트 회피 후 15초';
    return m ? [{k:'dmg',pct:1,v:+m[1],cond:true,scope}] : [];
  }
  if (name === '상태 이상 축적 시 위력 UP' && !bdBuildupApplies(weapon)) return [];
  if (BD_STATUS_BOOST[name] && !bdStatusBoostApplies(name, weapon)) return [];
  if (BD_SKILL_WEAPONS[name] && !BD_SKILL_WEAPONS[name].includes(weapon?.t)) return [];
  if (BD_AMMO_BOOST[name] && !bdAmmoBoostApplies(name, weapon)) return [];
  if (weapon?.t === 'gunlance' && ['포술', '포술·경지'].includes(name)) return [];
  /* 부위 파괴 축적은 HP 대미지가 아니다. 동작 한정 효과도 일반 대미지와 구분한다. */
  /* 2026-12-09 업데이트 신규 스킬은 점수에 넣지 않는다. 공식 공개 후 실제로 시험해 보고 넣는다 (2026-12-13 사용자).
     견수공세는 나우칼 발동률 80%로 반영 (2026-12-28 사용자). */
  if (BD_PENDING_SKILLS.has(name)) return [];
  if (name.startsWith('파괴왕') || ['라스트 샷', '후발 주자', '각성의 일격', '사냥꾼의 결속', '저스트 교격', '저스트 교격【지속】'].includes(name)) return [];
  if (BD_DAMAGE_SCOPE[name]) {
    const m = /대미지가 (\d+)% (?:상승|증가)/.exec(desc);
    return m ? [{ k: 'dmg', pct: 1, v: +m[1], cond: true, scope: BD_DAMAGE_SCOPE[name] }] : [];
  }
  /* 상태이상 스킬은 조건 체크 없이 발동률을 곱한 기대값. k:'status'는 대미지 가산(F)과 따로 곱하는 상태 이상 보정(S, 나우칼 ⑪). */
  if (['추가 공격【독】', '추가 공격【마비】'].includes(name)) {
    const m = /(독|마비) 상태인 몬스터에게 주는 대미지가 (\d+)%/.exec(desc);
    return m ? [{ k: 'status', v: +m[2], rate: bdRate(name, weapon), scope: `몬스터 ${m[1]} 상태 유지율` }] : [];
  }
  if (name === '추가 공격【폭파】') {
    const m = /공격력이 (\d+) 상승/.exec(desc);
    return m ? [{ k: 'atk', v: +m[1] * bdRate(name, weapon) / 100, raw: +m[1], rate: bdRate(name, weapon), scope: '폭파 1회 발동분' }] : [];
  }
  // 중순격: 방패 묶음이 있는 스타일(운용 규칙 charge)의 방패 타격에만 공격력 %로 붙는다 (2026-12-28 사용자).
  if (name === '중순격') {
    const m = /위력이 (\d+)% 상승/.exec(desc);
    return m && weapon?.shield ? [{ k: 'atk', pct: 1, v: +m[1], cond: true, scope: '방패 타격 기준' }] : [];
  }
  if (name === '힘 모으기【마비】') {
    const m = /공격력이 (\d+).*최대 (\d+)회/.exec(desc), hits = weapon?.paralysis || 2;
    if (!m || !bdHasStatus(weapon, '마비')) return [];
    const rate = BD_PARALYSIS_SURGE[hits][m[2] - 1], raw = m[1] * m[2];
    return [{ k: 'atk', v: raw * rate / 100, raw, rate, scope: `한 판 마비 ${hits}회 평균` }];
  }
  if (name === '상태 이상 축적 시 위력 UP') {
    const m = /대미지가 (\d+)% 증가/.exec(desc);
    return m ? [{ k: 'status', v: +m[1], buildup: true, scope: '축적 확률' }] : [];
  }
  if (name === '힘의 해방') {
    const m = /회심률이 \+?(\d+)%/.exec(desc);
    return m ? [{ k: 'crit', v: +m[1], cond: true, scope: '발동 조건 충족' }] : [];
  }
  if (name === '공격 증강【회심】') {
    const m = /무기 회심률 1%당 공격력이 (\d+)/.exec(desc);
    return m ? [{ k: 'atk', v: +m[1], perBaseCrit: true }] : [];
  }
  if (name === '용맹') {
    const m = /공격력이 (\d+)/.exec(desc);
    return m ? [{ k: 'atk', v: +m[1], cond: true, scope: '첫 포효 이후' }] : [];
  }
  if (name === '저스트 모으기 해방') {
    const m=/공격력이 (\d+)% 상승/.exec(desc);
    return m ? [{k:'atk',pct:1,v:+m[1],cond:true,scope:'적절한 타이밍의 모으기 공격 기준'}] : [];
  }
  if (name === '차지 마스터') {
    const m = /무기의 속성 공격력이 (\d+)%/.exec(desc);
    return m && ['불', '물', '번개', '얼음', '용'].includes(weapon?.e)
      ? [{ k: 'ele', pct: 1, v: +m[1], cond: true, scope: '모으기 공격 기준' }] : [];
  }
  if (name === '유타·향음 강화') {
    const m = /대미지가 (\d+)% (?:상승|증가)/.exec(desc);
    return m && ['hammer', 'hunting-horn'].includes(weapon?.t)
      ? [{ k: 'dmg', pct: 1, v: +m[1], cond: true,
        scope: weapon.t === 'hammer' ? '모으기 공격 기준' : '향음 공격 기준' }] : [];
  }
  // 보우건의 포술 계열은 별도 작업까지 기존 처리를 유지한다.
  const gate = name === '포술·경지' && !gun ? null : bdSkillGate(desc);
  const need = gate ? { s: gate.s, lv: gate.lv } : null;
  /* 완전 충전도 전투 조건이므로 만피를 가정해 자동으로 켜지 않는다.
     하이 차지용 체력 계산의 만피 가정과 조건부 스킬 체크는 별개다. */
  /* «회심 공격 시» 는 조건이 아니라 회심 그 자체입니다. 점수는 이미 회심 확률로
     기대값을 내므로 전부 켜거나 끄는 게 아니라 확률만큼 섞여야 합니다.
     문구를 떼어내고 onCrit 로 표시해 뒤에서 확률을 곱합니다. */
  const onCrit = /회심 공격 시/.test(desc);
  const body = (gate ? desc.slice(gate.end) : desc)
    .replace(/회심 공격 시\s*/g, '');
  const out = [];
  const scan = (src, fn) => {
    const r = new RegExp(src, 'g'); let m;
    while ((m = r.exec(body))) fn(m, BD_COND.test(body.slice(0, m.index)));
  };
  /* «얼음속성 공격력이 15% 증가» 가 공격력으로도 세지지 않도록 앞의 «속성 » 을 뺍니다.
     «수치가» 와 «공격력이» 는 조사가 달라 둘 다 받습니다. */
  scan('(?<!속성 )공격력이 (\\d+)% (?:상승|증가)', (m, c) => out.push({ onCrit, k: 'atk', pct: 1, v: +m[1], need, cond: c }));
  scan('(?<!속성 )공격력이 (\\d+) (?:상승|증가)', (m, c) => out.push({ onCrit, k: 'atk', v: +m[1], need, cond: c }));
  scan('회심률이 (\\d+)% (?:상승|증가)', (m, c) => out.push({ onCrit, k: 'crit', v: +m[1], need, cond: c }));
  scan('회심률이 (\\d+)% 감소', (m, c) => out.push({ onCrit, k: 'crit', v: -m[1], need, cond: c }));
  scan('(\\S+?)속성 (?:수치|공격력)[이가] (\\d+)% 증가', (m, c) => out.push({ onCrit, k: 'ele', pct: 1, v: +m[2], el: m[1], need, cond: c }));
  // 용속성 강화만 공식 문구가 «무기의 용속성이 500 증가한다» (수치 없음) 형태다.
  scan('(\\S+?)속성(?: 수치| 공격력)?[이가] (\\d+) (?:증가|상승)', (m, c) => out.push({ onCrit, k: 'ele', v: +m[2], el: m[1], need, cond: c }));
  scan('무기의 속성 공격력이 (\\d+)% 증가', (m, c) => out.push({ onCrit, k: 'ele', pct: 1, v: +m[1], need, cond: c }));
  /* F = 대미지 % 증가(가산). G 쪽의 회심 배율은 «대미지 배율이 130%로 강화» 로 적힙니다. */
  scan('(?:주는 )?대미지가 (\\d+)% 증가', (m, c) => out.push({ onCrit, k: 'dmg', pct: 1, v: +m[1], need, cond: c }));
  scan('대미지 배율이 (\\d+)%로 강화', (m, c) => out.push({ onCrit, k: 'critx', v: +m[1], need, cond: c }));
  /* 체력 증강 등. 체력 자체는 대미지가 아니지만 하이 차지가 이 값을 씁니다. */
  scan('체력이 (\\d+) 증가', (m, c) => out.push({ onCrit, k: 'hp', v: +m[1], need, cond: c }));
  /* 하이 차지 — «남은 체력 게이지의 2배만큼 얼음속성 공격력이 증가한다».
     속성 정액(D)이지만 값이 체력에 달려 있어 배수만 담아 둡니다. */
  scan('남은 체력 게이지의 (\\d+)배만큼 (\\S+?)속성 공격력이 증가',
    (m, c) => out.push({ onCrit, k: 'ele', hpx: +m[1], el: m[2], need, cond: c }));
  // 흉회심은 체크 조건이 아니라 역회심 발생 확률에 포함되는 상시 기대값이다.
  return name === '흉회심' ? out.map(e => ({ ...e, k: e.k === 'critx' ? 'negcritx' : e.k, cond: false })) : out;
}

/* 고룡 5종만 고정 증가분까지 포함하는 승산(E). 나머지 속성 %는 가산(C). */
const BD_ELE_MUL = new Set(['강룡의 얼음바람', '명룡의 파뢰', '환수의 벼락', '은작룡의 홍혈', '빙룡의 얼음 갑옷']);
/* 회심은 1.25배, 마이너스 회심은 0.75배. 슈퍼회심이 있으면 1.25 자리가 올라갑니다. */
const BD_CRIT_UP = 1.25, BD_CRIT_DOWN = 0.75;
const BD_BRUTAL_RATE = 0.3; // 역회심 발생 중 흉회심으로 바뀌는 확률
/* 기본 체력. 하이 차지가 «남은 체력 게이지» 를 쓰므로 만피 기준으로 잡습니다.
   기본 100 + 친구 하트 10(하루 10명, 1개당 +1)을 통념상 시작 체력으로 봅니다. */
const BD_BASE_HP = 110;
/* 반복 탐색은 같은 설명을 재해석하지 않는다. 설명·무기 적용 조건이 바뀌면 다른 키 사용. */
const bdEffectCache = new Map();
function bdCachedEffects(desc, name, weapon) {
  const key=`${name}\u0001${desc}\u0001${weapon?.t}\u0001${weapon?.e}\u0001${weapon?.x?.join('\u0002')}\u0001${!!weapon?.fallbash}\u0001${weapon?.paralysis}\u0001${!!weapon?.shield}`;
  if (!bdEffectCache.has(key)) {
    if (bdEffectCache.size>=4096) bdEffectCache.clear();
    bdEffectCache.set(key,bdEffects(desc,name,weapon));
  }
  return bdEffectCache.get(key);
}

/* 활 3차지 보정: 3차지 사격은 대미지 ×1.25 (나우칼 bowReference charge_adjust, 강사 포함·전 스타일, 2026-10-25 사용자).
   화살 Lv가 아니라 차지 단계 기준이다 (크샬다오라 활 2차지 확산 Lv4는 ×1, 3차지 관통 Lv4만 ×1.25). 점수는 3차지 사격을 기준으로 한다. */
const BD_BOW_CHARGE3 = 1.25;
/* 첫 칸은 0차지. 일반은 과거 60fps 실측, 강연사는 사용자 실측 3차지 9초.
   스타일별 집중0·3차지가 비교 기준이며, 공격 동작은 각각 1초로 가정한다. */
function bdBowCycle(b, lvOf) {
  const w = bdWeaponOf(b);
  if (w?.t !== 'bow') return null;
  const style = b.st ? bdStylesOf('bow')[b.st - 1] : '일반';
  if (!['일반', '강연사'].includes(style)) return { reason: '이 스타일은 모으기 시간 보정을 지원하지 않습니다.' };
  const arrows = w.x?.slice(0, 4);
  const charge = arrows?.findIndex(x => /^Lv4\s+(연사|관통|확산)$/.test(x)) ?? -1;
  if (charge < 0) return { reason: '첫 Lv4 화살 정보를 확인할 수 없습니다.' };
  // 집중은 패치로 최대 3, Lv마다 10/20/30% 단축 (2026-12-09 사용자. 예전 Lv5 30%가 지금 Lv3).
  const focus = Math.max(0, Math.min(3, lvOf.get('집중') || 0));
  const reduction = [0, .1, .2, .3][focus];
  const step = style === '강연사' ? 3 : 70 / 60, actions = style === '강연사' ? 3 : 2;
  const chargeTime = step * charge, current = chargeTime * (1 - reduction) + actions;
  const reference = step * 3 + actions;
  // 기준(3차지)보다 앞 차지에서 쏘면 3차지 보정이 빠진다.
  const bonus = charge < 3 ? 1 / BD_BOW_CHARGE3 : 1;
  return { style, charge, arrow: arrows[charge].replace(/^Lv4\s+/, '') + ' Lv4', focus,
    reduction, chargeTime, actions, current, reference, bonus, multiplier: reference / current * bonus };
}

/* 스킬 설명은 레벨별로 값이 달라, 합산된 레벨의 문장을 씁니다.
   상한을 넘겨 찍혔으면 표에 있는 마지막 레벨로 자릅니다. */
/* 한 스킬의 레벨별 설명 전부. 공식 스킬 페이지(SKILLDESC)가 원본이고, 거기 없으면
   표류연성 데이터에서 빌려 옵니다(위 bdStoneLevels 주석). 한 줄만 필요한 곳과
   표로 다 보여 주는 곳이 같은 것을 봐야 해서 여기 한 벌만 둡니다. */
function bdSkillLevels(name) {
  if (name === '특수 스킬 위력 상승·경지') name = '특수 스킬 위력 UP·경지';
  const rows = (typeof SKILLDESC_MANUAL !== 'undefined' && SKILLDESC_MANUAL[name])
    || (typeof SKILLDESC !== 'undefined' && SKILLDESC[name]) || bdStoneLevels(name);
  return rows && rows.length ? rows : null;
}

function bdSkillDesc(name, lv) {
  const rows = bdSkillLevels(name);
  if (!rows) return null;
  const cap = Math.min(lv, rows[rows.length - 1][0]);
  const hit = rows.find(r => r[0] === cap);
  return hit ? hit[1] : null;
}

/* 조건부 스킬 이름: bdStats의 conds와 같은 목록을 점수 계산 없이 낸다. 목록은 발동 여부(b.cond)와 무관하다. */
function bdCondNames(b) {
  const w = bdScoreWeapon(b), lvOf = new Map(bdTotals(b));
  const eligible = e => !e.need || (lvOf.get(e.need.s) || 0) >= e.need.lv;
  return [...lvOf].filter(([name, lv]) => !b.ignore?.includes(name)
    && bdCachedEffects(bdSkillDesc(name, lv) || '', name, w).some(e => e.cond && eligible(e))).map(([name]) => name);
}

/* 나우칼 간이 계산식 https://mhnowcalc.com/calc/damage_calc.php?lang=ko
   공격 파라미터는 일반 공격 배율 뒤에 더하고, 공격 활성은 고정 증가분까지 곱한다.
   회심격은 회심 분기에만 C로 가산. 일반/회심 대미지를 구한 후 확률로 평균한다.
   모션치·육질은 1. 상태이상 스킬은 나우칼 기본 발동률로 기대값을 내고 S(⑪ 상태 이상 보정)에 곱한다. */
function bdStats(b, group = null) {
  // group: 공격 묶음 계산의 'on'(묶음 스킬 100%) / 'off'(묶음 스킬 제외). 바깥 호출은 두 경우를 묶음 비중으로 섞는다.
  const w = bdScoreWeapon(b), branch = bdBranch(b, w);
  if (branch && !group && branch.skills.some(s => b.cond?.[s] && !b.ignore?.includes(s) && bdTotals(b).some(([n, lv]) => n === s && lv > 0))) {
    const withB = bdStats(b, 'on'), without = bdStats(b, 'off'), p = branch.rate / 100;
    const mix = k => Math.round(withB[k] * p + without[k] * (1 - p));
    // 표시 수치(공격력·회심 등)는 비중이 큰 쪽을 보여 준다 (변형 공격은 나머지 공격 쪽).
    return { ...(p > 0.5 ? withB : without), score: mix('score'), baseScore: mix('baseScore'),
      branch: { label: branch.label, rate: branch.rate, skills: branch.skills, also: branch.also, on: withB.score, off: without.score, onCrit: withB.now.crit, offCrit: without.now.crit } };
  }
  const groupSkills = new Set(group ? branch.skills : []), alsoOn = new Set(group === 'on' ? branch.also : []);
  const base = bdWeaponBase(b);
  const info = bdStyleInfo(b), P = info.active ? info.params.reduce((n, x) => n + (x?.stat === 'atk' ? x.value : 0), 0) : 0;
  let A = 0, B = 1, C = 1, D = 0, E = 1, F = 1, S = 1, T = 1, R = 0, critX = BD_CRIT_UP, negCritX = null, crit = base.crit;
  const lvOf = new Map(bdTotals(b));
  const buildup = bdBuildupChance(new Map([...lvOf].filter(([name]) => !b.ignore?.includes(name))), w);
  const on = b.cond || {};

  /* 효과를 먼저 다 모읍니다. 조건부는 켜 둔 것만 씁니다.
     조건부 목록은 화면에서 켜고 끌 수 있도록 그대로 돌려줍니다. */
  const eff = [];
  // ignore: 자동빌드 '겸용 허용' 제외 스킬. 장착은 하되 효과는 점수에 넣지 않는다.
  const entries = [...lvOf].filter(([name]) => !b.ignore?.includes(name)).map(([name, lv]) => ({ name, lv, list: bdCachedEffects(bdSkillDesc(name, lv) || '', name, w) }));
  const eligible = e => !e.need || (lvOf.get(e.need.s) || 0) >= e.need.lv;
  const conditional = new Map();
  const rateOf = name => { const x = BD_RATE_WITH[name];
    return x && on[x.with] && lvOf.get(x.with) > 0 && !b.ignore?.includes(x.with) ? x.rate : bdRateFor(b, name, w); };
  for (const { name, lv, list } of entries) {
    const active = list.filter(e => e.cond && eligible(e));
    if (active.length) conditional.set(name, { sk: name, rate: branch?.skills.includes(name) ? branch.rate : rateOf(name),
      lv: Math.min(lv, bdSkillLevels(name)?.at(-1)[0] ?? lv), list: active, applied: [] });
  }
  for (const { name, list } of entries) {
    for (const e of list) {
      if (!eligible(e)) continue;
      const parent = e.need && conditional.get(e.need.s);
      if (parent) {
        parent.list.push(e);
        if (!parent.applied.includes(name)) parent.applied.push(name);
      }
      if ((parent || e.cond) && !on[parent ? parent.sk : name]) continue;
      // 켜진 조건부 효과는 발동률 기대값 (BD_RATE). 선행 스킬에 묶인 효과(경지 등)는 선행 스킬의 발동률, 체력은 그대로.
      const owner = parent ? parent.sk : name;
      if (group === 'off' && groupSkills.has(owner)) continue;
      const rate = (parent || e.cond) && e.k !== 'hp' && !groupSkills.has(owner) && !alsoOn.has(owner) ? rateOf(owner) : 100;
      eff.push({ ...e, sk: name, ...(rate !== 100 ? { v: e.v * rate / 100, rate } : {}) });
    }
  }
  const conds = [...conditional.values()].map(c => ({ ...c, list: bdCombineEffects(c.list) }));

  /* 순서가 있습니다. 하이 차지가 체력을 쓰고, «회심 공격 시» 효과가 회심률을 씁니다. */
  const hp = BD_BASE_HP + eff.reduce((n, e) => n + (e.k === 'hp' ? e.v : 0), 0);
  for (const e of eff) if (e.k === 'crit') crit += e.v;
  const ammo = bdCompareAmmo(b), family = bdAmmoFamily(ammo);
  const critApplies = !ammo || ['통상','산탄','관통','참렬'].includes(family);
  const p = critApplies ? Math.max(0, Math.min(100, crit)) / 100 : 0;

  for (const e of eff) {
    if (e.k === 'atk') {
      // 스타일강화 연결 시 base.crit에 스타일 회심도 포함한다. 스킬 회심(crit)은 제외.
      if (e.pct && e.sk === '공격 활성') T += e.v / 100;
      else if (e.pct) B += e.v / 100; else A += e.v * (e.perBaseCrit ? Math.max(base.crit, 0) : 1);
      continue;
    }
    /* 양수 회심과 흉회심의 배율을 따로 보관한다. */
    if (e.k === 'critx') { if (e.onCrit) critX = Math.max(critX, e.v / 100); continue; }
    if (e.k === 'negcritx') { negCritX = e.v / 100; continue; }
    if (e.k === 'dmg') { F += e.v / 100; continue; }
    if (e.k === 'status') { S *= 1 + e.v / 100 * (e.buildup ? buildup : e.rate) / 100; continue; }
    if (e.k === 'ele') {
      /* 속성 강화는 무기 속성이 같을 때만 붙습니다. 속성 표기가 없으면 어떤 속성이든 붙습니다. */
      if (!w || !w.e) continue;
      if (e.el && w.e !== e.el) continue;
      if (e.hpx) { D += hp * e.hpx; continue; }                       // 하이 차지
      if (!e.pct) { D += e.v; continue; }
      /* 회심격 증가분은 회심 분기에만 합산한다. 평균값끼리 곱하지 않는다. */
      if (e.onCrit) { R += e.v / 100; continue; }
      const v = e.v / 100;
      if (BD_ELE_MUL.has(e.sk)) E *= 1 + v; else C += v;
    }
  }
  // 슬래시액스 병: 병이 터지는 공격에 강격병 공격 +15%·강속성병 속성 +25%. 나우칼처럼 무기 공격·속성의 % 합산에 넣고, 병 비중(운용 규칙 phialShare)만큼 기대값으로 더한다.
  const phialShare = w?.t === 'switch-axe' ? bdStyleRule(b)?.phialShare || 0 : 0;
  const phial = phialShare && (w.x || []).find(x => x === '강격병' || x === '강속성병');
  if (phial === '강격병') B += 0.15 * phialShare / 100;
  if (phial === '강속성병') C += 0.25 * phialShare / 100;
  const attack = ((base.atk - P) * B + A + P) * T;
  const normalEle = base.ele ? (base.ele * C + D) * E : 0;
  const criticalEle = base.ele ? (base.ele * (C + R) + D) * E : 0;
  const now = {
    atk: Math.round(attack),
    ele: Math.round(normalEle * (1 - p) + criticalEle * p),
    crit: Math.round(crit),
  };
  /* 회심 기대 배율. 양수면 회심이, 음수면 역회심이 그 확률만큼 섞입니다. */
  const q = Math.max(-100, Math.min(100, now.crit)) / 100;
  const r = Math.max(0, -q);
  const G = !critApplies ? 1 : q >= 0 ? 1 + q * (critX - 1) : negCritX == null ? 1 + r * (BD_CRIT_DOWN - 1)
    : r * BD_BRUTAL_RATE * negCritX + r * (1 - BD_BRUTAL_RATE) * BD_CRIT_DOWN + (1 - r);
  const statusWeapon=['독','마비','수면','폭파'].includes(w?.e);
  const K = w?.t === 'bow' ? BD_BOW_CHARGE3 : 1; // 활 3차지 보정
  const normal = (attack + (statusWeapon ? 0 : normalEle)) * F * S * K, critical = (attack + (statusWeapon ? 0 : criticalEle)) * F * S * K * critX;
  const meleeScore = R && p > 0 ? normal * (1 - p) + critical * p : normal * G;
  /* 건랜스 포격 묶음 (2026-11-04 사용자): 포격 비중(운용 규칙 shellShare)만큼은 공격력·속성·회심이 아니라 포술·포술·경지·대미지 버프만 받는다.
     포격 쪽은 스킬 없는 기본 참격 점수를 기준으로 포격 배율을 곱해 같은 눈금에 둔다(무기 간 포격 고정 대미지 비교는 아님). */
  const shellShare = w?.t === 'gunlance' ? bdStyleRule(b)?.shellShare || 0 : 0;
  const shell = shellShare ? bdShellBonus(b, lvOf, eff.filter(e => e.k === 'dmg')) : null;
  const shellBase = shell ? (base.atk + (statusWeapon || !base.ele ? 0 : base.ele)) * (critApplies ? bdCritExpect(base.crit) : 1) * K : 0;
  const baseScore = Math.round(shell ? meleeScore * (1 - shellShare / 100) + shellBase * shell.scoreMultiplier * shellShare / 100 : meleeScore);
  const bowCycle = bdBowCycle(b, lvOf);
  const score = b.bowEfficiency && bowCycle?.multiplier ? Math.round(baseScore * bowCycle.multiplier) : baseScore;
  /* 계수를 그대로 넘겨 상세 보기에서 계산 과정을 그릴 수 있게 합니다. */
  return { base, now, score, baseScore, bowCycle, hp, conds, ammo, critApplies, statusWeapon, buildup, branches: { normal, critical, p, normalEle, criticalEle },
    phial: phial ? { name: phial, share: phialShare } : null,
    shell: shell ? { ...shell, share: shellShare, melee: Math.round(meleeScore), base: Math.round(shellBase) } : null,
    effects: eff, damageEffects: eff.filter(e => e.k === 'dmg'), el: w ? w.e : null,
    co: { A, B, C, D, E, F, G, K, P, S, T, R, critX, negCritX } };
}

const bdKoCompare = new Intl.Collator('ko').compare; // localeCompare(…, 'ko')와 같은 순서, 매번 콜레이터를 만들지 않는다
function bdTotals(b) {
  const total = new Map();
  const add = (name, lv) => total.set(name, (total.get(name) || 0) + lv);
  bdBuildWSkills(b).forEach(x => add(x.s, x.lv));
  for (const { k } of BD_PARTS()) {
    const s = bdSet(b[k]);
    if (s && s.pieces[k]) s.pieces[k].skills.forEach(x => add(x.s, x.lv));
    /* 표류석은 스킬 레벨 1을 줍니다. 예전 저장값에 lv 2·3 이 남아 있어도 1로 셉니다. */
    (b.ds[k] || []).slice(0, bdSlotCount(b, k)).forEach(d => { if (d && d.s) add(d.s, 1); });
  }
  return [...total.entries()].sort((a, b2) => b2[1] - a[1] || bdKoCompare(a[0], b2[0]));
}

/* 조건부 스킬. 조건의 성격이 제각각이라(약점 공격은 사실상 상시, 부활은 사고)
   하나의 기본값이 없어 켜고 끄게 둡니다. 기본은 전부 꺼짐입니다. */
const BD_KIND = { atk: '공격력', crit: '회심률', ele: '속성', dmg: '대미지', critx: '회심 배율', hp: '체력' };
/* mhn.quest 모션 자료: G10 고정 기준 1596, 계수 적용 후 발당 올림.
   https://mhn.quest/ — 메인 점수의 활성 효과 중 포격에 해당하는 대미지 증가만 공유한다. */
const BD_SHELL_TYPES = {
  '일반형 포격': { name: '일반형', normal: 42, charged: 68, burst: 55, ammo: 5, default: 'burst' },
  '방사형 포격': { name: '방사형', normal: 66, charged: 158, burst: 66, ammo: 3, default: 'charged' },
  '확산형 포격': { name: '확산형', normal: 82, charged: 114, burst: 72, ammo: 2, default: 'normal' },
};
const BD_SHELL_MODES = { normal: '일반 포격', charged: '모으기 포격', burst: '풀버스트' };
/* 회심 기대 배율 (스킬 없이 무기 회심만). 포격 묶음의 기본 참격 점수에 쓴다. */
const bdCritExpect = crit => { const q = Math.max(-100, Math.min(100, crit)) / 100;
  return q >= 0 ? 1 + q * (BD_CRIT_UP - 1) : 1 + -q * (BD_CRIT_DOWN - 1); };
/* 포격 배율: 포술·포술·경지·대미지 % 버프(회심·SP·공중·탄 전용 제외, 차지 스톡은 모으기 포격만). 빌드 탭 패널과 자동빌드 점수가 함께 쓴다.
   scoreMultiplier는 풀버스트의 포술 Lv3 장탄 +1까지 반영한 포술 0 대비 배율. */
function bdShellBonus(b, lvOf, dmgEffects) {
  const w = bdWeaponOf(b), type = (w?.x || []).map(x => BD_SHELL_TYPES[x]).find(Boolean);
  if (!type) return null;
  const mode = Object.hasOwn(BD_SHELL_MODES, b.shellMode) ? b.shellMode : type.default;
  const lv = b.ignore?.includes('포술') ? 0 : Math.max(0, Math.min(5, lvOf.get('포술') || 0));
  const mastery = lv === 5 && !b.ignore?.includes('포술·경지') ? Math.max(0, Math.min(2, lvOf.get('포술·경지') || 0)) : 0;
  const artilleryBonus = [0, 10, 15, 20, 30, 40][lv], masteryBonus = mastery * 15;
  const damageEffects = dmgEffects.filter(e => {
    const scope = e.scope || BD_DAMAGE_SCOPE[e.need?.s || e.sk] || '';
    return !e.onCrit && !/SP|공중|탄·화살|지정된/.test(scope)
      && (e.sk !== '차지 스톡' || mode === 'charged');
  });
  const damageBonus = damageEffects.reduce((sum, e) => sum + e.v, 0);
  const multiplier = 1 + (artilleryBonus + masteryBonus + damageBonus) / 100;
  const ammo = mode === 'burst' ? type.ammo + (lv >= 3 ? 1 : 0) : 1;
  return { type: type.name, mode, lv, mastery, artilleryBonus, masteryBonus, damageEffects, damageBonus, multiplier, ammo,
    scoreMultiplier: multiplier * (mode === 'burst' ? ammo / type.ammo : 1), coefficient: type[mode] };
}
function bdShellStats(b) {
  if (b.wt !== 'gunlance') return null;
  const shell = bdShellBonus(b, new Map(bdTotals(b)), bdStats(b).damageEffects);
  if (!shell) return null;
  const shot = Math.ceil(1596 * shell.coefficient / 100 * shell.multiplier);
  return { ...shell, shot, damage: shot * shell.ammo };
}
function bdShellUI(b) {
  const shell = bdShellStats(b);
  if (!shell) return '';
  const bi = bdState.builds.indexOf(b), { type, mode, lv, mastery, artilleryBonus, masteryBonus, damageEffects, damageBonus, multiplier, ammo, coefficient, shot, damage } = shell;
  return `<section class="bd-shell" aria-label="포격 대미지">
    <div class="bd-shell-head"><b>포격 대미지</b><span>G10 · ${type}</span></div>
    <div class="bd-shell-tabs" role="group" aria-label="포격 공격 방식">${Object.entries(BD_SHELL_MODES).map(([key, label]) =>
      `<button data-shell="${bi}:${key}" aria-pressed="${mode === key}"${bi < 0 ? ' disabled' : ''}>${label}</button>`).join('')}</div>
    <div class="bd-shell-result"><b>${damage.toLocaleString('ko-KR')}</b></div>
    <details data-shell-details="${bi}"${b.shellDetailsOpen ? ' open' : ''}><summary>계산 근거</summary>
      <p>공격 방식: ${type} · ${BD_SHELL_MODES[mode]}</p>
      <p>${mode === 'burst' ? `전탄 ${ammo}발 기준` : '1발 기준'} · 기존 점수와 별도 계산</p>
      <p>G10 고정 기준: 1596 · 공격 계수: ${coefficient}%</p>
      <p>포술 Lv${lv}: +${artilleryBonus}%${mode === 'burst' && lv >= 3 ? ' · 장탄수 +1' : ''}</p>
      ${mastery ? `<p>포술·경지 Lv${mastery}: +${masteryBonus}% (포술 Lv5 충족)</p>` : ''}
      ${damageEffects.length ? `<p class="bd-shell-buffs" title="${esc(damageEffects.map(e => `${e.sk} +${e.v}%`).join(' · '))}">대미지 버프 합계: +${damageBonus}%${damageEffects.some(e => e.cond) ? ' (상단 체크 반영)' : ''}</p>` : ''}
      <p>적용 배율: 1 + ${artilleryBonus / 100}${mastery ? ` + ${masteryBonus / 100}` : ''}${damageBonus ? ` + ${damageBonus / 100}` : ''} = ×${Math.round(multiplier * 1000) / 1000}</p>
      <p>발당 올림(1596 × ${coefficient / 100} × ${multiplier}) = ${shot}${ammo > 1 ? ` · ${ammo}발 합계 = ${damage}` : ''}</p>
      <p class="bd-shell-note">공격력·속성·회심 및 SP·공중·탄 전용 효과는 제외합니다. 조건부 대미지 효과는 상단 체크를 공유합니다. 스타일별 강화와 각성의 일격은 미반영입니다. 풀버스트는 포격 부분만 계산하며 내려치기 등은 제외합니다.</p>
      <a href="https://mhn.quest/?motions" target="_blank" rel="noopener noreferrer">출처: mhn.quest 모션 자료</a>
    </details>
  </section>`;
}
function bdCondList(b) {
  const bi = bdState.builds.indexOf(b);
  /* 미리보기처럼 내 빌드 목록에 없는 것은 켜고 끌 수 없습니다(저장할 곳이 없습니다). */
  if (bi < 0) return '';
  const { conds } = bdStats(b);
  if (!conds.length) return '';
  const on = b.cond || {};
  const n = conds.filter(c => on[c.sk]).length;
  return `<div class="bd-cond">
    <p class="bd-cdh">조건부 스킬 <b>${n}/${conds.length}</b> <i>켠 것은 발동률만큼 점수에 들어갑니다</i></p>
    ${conds.map(c => {
      const what = c.list.map(e => `${e.scope ? e.scope + ' · ' : ''}${BD_KIND[e.k] || e.k} ${e.v > 0 ? '+' : ''}${e.v}${e.pct || e.k === 'crit' || e.k === 'critx' ? '%' : ''}`).join(' · ');
      return `<label class="bd-cl${on[c.sk] ? ' on' : ''}">
        <input type="checkbox" data-cond="${bi}:${esc(c.sk)}"${on[c.sk] ? ' checked' : ''}>
        <span>${esc(c.sk)} <b>${c.lv}</b>${c.applied.length ? ` <small>(${esc(c.applied.map(s => ['특수 스킬 위력 UP·경지', '특수 스킬 위력 상승·경지'].includes(s) ? '특위UP 경지' : s).join(' · '))} 적용)</small>` : ''}${c.rate !== 100 ? ` <small>발동률 ${c.rate}%</small>` : ''}</span>
        <i>${esc(what)}</i>
      </label>`;
    }).join('')}
  </div>`;
}

function bdBowEfficiency(b, stats) {
  const c = stats.bowCycle;
  if (!c) return '';
  const bi = bdState.builds.indexOf(b), enabled = !c.reason, on = enabled && b.bowEfficiency;
  const f = n => String(Math.round(n * 1000) / 1000);
  return `<div class="bd-bow-eff">
    <label class="bd-bow-check"><input type="checkbox" data-bow-eff="${bi}"${on ? ' checked' : ''}${!enabled || bi < 0 ? ' disabled' : ''}>
      집중·차지 효율 보정${on ? ` <b>×${f(c.multiplier)}</b>` : ''}</label>
    ${!enabled ? `<small>${esc(c.reason)}</small>` : !on ? '' : `
    <details><summary><span class="bd-bow-result">${c.charge}차지 Lv4 · 집중${c.focus} · <b>${stats.baseScore} → ${stats.score}점</b></span><span>계산 근거</span></summary>
      <p><strong>스타일:</strong> ${esc(c.style)}</p>
      <p><strong>주 사용 화살:</strong> ${c.charge}차지 · ${esc(c.arrow)}</p>
      <p>집중 Lv${c.focus}: 모으기 시간 ${f(c.reduction * 100)}% 단축</p>
      <p>모으기: ${f(c.chargeTime)}초 × ${f(1 - c.reduction)} = ${f(c.chargeTime * (1 - c.reduction))}초</p>
      <p>공격 동작: 발사 1초＋강사 1초${c.style === '강연사' ? '＋강연사 1초' : ''} = ${c.actions}초</p>
      <p>현재 사이클: ${f(c.current)}초 / 기준: 같은 스타일의 집중 0 · 3차지 ${f(c.reference)}초</p>
      <p>보정배율: ${f(c.reference)} ÷ ${f(c.current)}${c.bonus !== 1 ? ` ÷ ${f(BD_BOW_CHARGE3)} (${c.charge}차지라 3차지 보정 없음)` : ''} = <b>×${f(c.multiplier)}</b></p>
      <p>기존 점수 ${stats.baseScore} × 보정배율 = <b>${stats.score}점</b></p>
      <p class="bd-bow-note">첫 번째 Lv4 화살을 사용하고 공격을 끊임없이 한다는 가정입니다.<br>
        공격 동작은 각각 1초로 가정합니다.<br>
        비교는 일반적인 1/2/3/4랩의 동일 스타일의 활과 비교한 값입니다.</p>
    </details>`}
  </div>`;
}

/* ── 방어구 일괄선택 ───────────────────────────────────────────── */
/* 부위마다 따로 모달을 여닫으면 다섯 번을 반복해야 합니다. 한 화면에서 부위를 찍고
   합산 스킬을 보며 고른 뒤 한 번에 적용합니다. bdBulk 에 고르는 중인 값을 담습니다. */
let bdBulk = null;
let bdBulkFold = false;   // 합산 스킬 접힘 여부

/* 걸어 둔 스킬 뱃지 [{ s: 이름, c: 색 }]. 색은 뱃지 · 부위 칸 숫자 · 합산 칩이
   같은 것을 씁니다 — 어느 스킬 때문에 걸린 칸인지 색만 보고 알게 하려는 것입니다.
   빼도 남은 뱃지의 색이 흔들리지 않도록 «안 쓰는 색» 중에서 고릅니다. */
const BD_SKC = ['#E9A13B', '#4BC49A', '#5FA8E6', '#E4705E', '#B98BE0', '#C9D24B'];
let bdBulkSk = [];

function bdBulkAddSk(name) {
  if (!bdBulkSk.some(x => x.s === name)) {
    const c = BD_SKC.find(v => !bdBulkSk.some(x => x.c === v)) || BD_SKC[bdBulkSk.length % BD_SKC.length];
    bdBulkSk.push({ s: name, c });
  }
  /* 자동완성이 넣어 준 이름은 지웁니다 — 뱃지가 대신 걸렸고, 검색칸은 다음 스킬
     (또는 몬스터 이름)을 받을 자리로 비어 있어야 합니다. */
  $('#bd-q').value = '';
  $('#bd-q').focus();
  bdFillBulk('');
}

function bdOpenBulk(bi) {
  const b = bdState.builds[bi];
  bdPick = { kind: 'bulk', bi };
  bdBulk = {};
  bdBulkSk = [];
  for (const { k } of BD_PARTS()) bdBulk[k] = b[k] || null;
  bdOpen('방어구 일괄선택', '', true, { placeholder: '몬스터 · 방어구 · 스킬 검색' });
  bdFillBulk('');
}

function bdBulkSets() {
  return bdListSets().filter(s => Object.keys(s.pieces).length);
}

/* 검색은 세트가 아니라 부위 단위로 겁니다. 세트만 걸러 다섯 칸을 다 보여 주면
   어느 부위가 걸린 건지 눌러 봐야 압니다. 몬스터·방어구 이름은 부분 일치지만
   스킬명은 전체가 같아야 합니다(«공격» 에 «불속성 공격 강화» 가 끼지 않도록).
   대신 스킬 전체 이름은 검색칸 자동완성으로 채웁니다. */
/* 뱃지가 여러 개면 «전부 가진 부위» 로 좁히지 않습니다 — 스킬은 부위마다 나뉘어
   붙어서 그렇게 하면 거의 항상 빈 목록이 됩니다. 하나라도 가지면 남기되(OR),
   겹친 개수를 세어 많이 겹친 세트를 위로 올리고 칸에는 색깔 숫자를 답니다.
   그래서 «둘 다 가진 부위» 는 좁히지 않아도 맨 위에서 두 색으로 눈에 띕니다. */
function bdBulkRows(q) {
  const norm = t => String(t).toLowerCase().replace(/[\s　]+/g, '');
  const needle = norm(q);
  const sk = bdBulkSk || [];
  return bdBulkSets().map(s => {
    const m = {};                       // 부위 → [{ c: 색, lv: 그 부위가 주는 레벨 }]
    const hit = BD_PARTS().filter(p => {
      const pc = s.pieces[p.k];
      if (!pc) return false;
      if (needle && !(norm(s.name + pc.name).includes(needle)
        || pc.skills.some(x => norm(x.s) === needle))) return false;
      if (!sk.length) return true;
      m[p.k] = sk.map(x => ({ c: x.c, lv: (pc.skills.find(y => y.s === x.s) || {}).lv }))
        .filter(x => x.lv != null);
      return m[p.k].length > 0;
    }).map(p => p.k);
    /* 세트가 덮는 스킬 가짓수. 부위가 나뉘어 있어도 «이 세트로 둘 다 된다» 가 보입니다. */
    const n = new Set(hit.flatMap(k => (m[k] || []).map(x => x.c))).size;
    return { s, hit, m, n };
  }).filter(r => r.hit.length).sort((a, b) => b.n - a.n);
}

/* 자동완성에 띄울 방어구 스킬 이름. 목록은 바뀌지 않으니 한 번만 모읍니다. */
let bdSkNames = null;
function bdArmorSkills() {
  if (!bdSkNames) {
    const all = new Set();
    for (const s of BUILD.sets) for (const k in s.pieces) s.pieces[k].skills.forEach(x => all.add(x.s));
    bdSkNames = [...all].sort((a, b) => a.localeCompare(b, 'ko'));
  }
  return bdSkNames;
}

function bdFillBulk(q) {
  const parts = BD_PARTS();
  const rows = bdBulkRows(q);
  const nsk = bdBulkSk.length;

  /* 뱃지 줄은 목록과 같이 흐르되 위에 붙어 있습니다 — 스크롤을 내려도 지금 무슨
     색이 무슨 스킬인지 보여야 아래 칸의 숫자를 읽을 수 있습니다. */
  const badges = nsk ? `<div class="bd-bsk">${bdBulkSk.map((x, i) =>
    `<button class="bd-skb" style="--c:${x.c}" data-bulk-sk="${i}" title="빼기">${esc(x.s)}<i aria-hidden="true">×</i></button>`).join('')
    }${nsk > 1 ? '<button class="bd-skb clr" data-bulk-sk="all">스킬 전부 빼기</button>' : ''}</div>` : '';

  $('#bd-modal-body').innerHTML = badges + (rows.length ? `<ul class="bd-blist">${rows.map(({ s, hit, m, n }) => `
    <li class="bd-brow">
      ${bdMon(s.key)}
      <span class="bd-bn">${esc(s.name)}</span>
      ${nsk > 1 ? `<span class="bd-bc${n === nsk ? ' full' : ''}" title="이 세트가 덮는 스킬 ${n}종">${n}/${nsk}</span>` : ''}
      <span class="bd-bp bd-p5">${parts.map(p => {
        const pc = s.pieces[p.k];
        if (!pc || !hit.includes(p.k)) return '<i class="bd-bx"></i>';
        const on = bdBulk[p.k] === s.key;
        const lv = m[p.k] || [];
        return `<button class="bd-bb${on ? ' on' : ''}${lv.length ? ' lv' : ''}${lv.length > 1 ? ' multi' : ''}" data-bulk-pick="${esc(s.key)}:${p.k}"
          title="${esc(pc.name)} · ${pc.skills.map(x => x.s + ' ' + x.lv).join(', ')}${pc.slot ? ' · 표류석 ' + pc.slot + '칸' : ''}">
          <img src="assets/part/${p.k}.png" width="18" height="18" alt="${esc(p.n)}">
          ${lv.length ? `<i class="bd-bl">${lv.map(x => `<em style="--c:${x.c}">${x.lv}</em>`).join('')}</i>` : ''}
        </button>`;
      }).join('')}</span>
    </li>`).join('')}</ul>` : `<p class="bd-empty">${nsk ? '고른 스킬이 붙은 방어구가 없습니다.' : '일치하는 방어구가 없습니다.'}</p>`);
  $('#bd-modal-count').textContent = `${rows.length}세트`;
  bdBulkFoot();
}

/* 고른 부위의 스킬 합계와 적용 버튼. 고르는 도중에도 결과가 보여야 합니다. */
function bdBulkFoot() {
  const total = new Map();
  let n = 0;
  for (const { k, n: kn } of BD_PARTS()) {
    const s = bdSet(bdBulk[k]);
    const pc = s && s.pieces[k];
    if (!pc) continue;
    n++;
    pc.skills.forEach(x => total.set(x.s, (total.get(x.s) || 0) + x.lv));
  }
  const list = [...total.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ko'));
  /* 스킬이 많으면 목록을 다 가려서, 접을 수 있게 합니다. 버튼 줄은 항상 보입니다. */
  $('#bd-bulk-foot').innerHTML = `
    <button class="bd-bt${bdBulkFold ? ' fold' : ''}" data-bulk-toggle="1" aria-expanded="${bdBulkFold ? 'false' : 'true'}">
      <span>합산 스킬 <b>${list.length}</b></span>
      <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
    </button>
    <div class="bd-bsum"${bdBulkFold ? ' hidden' : ''}>${list.length
      ? list.map(([nm, lv]) => {
        /* 걸어 둔 스킬은 합산에서도 뱃지와 같은 색으로 찍습니다 — 지금 고른 부위가
           찾던 스킬을 몇 레벨까지 채웠는지 한눈에 보라고 둔 것입니다. */
        const c = bdBulkSk.find(x => x.s === nm);
        return `<span class="chip${c ? ' sel' : ''}"${c ? ` style="--c:${c.c}"` : ''}>${esc(nm)}<b>${lv}</b></span>`;
      }).join('')
      : '<span class="bd-empty">부위를 고르면 스킬이 합산됩니다.</span>'}</div>
    <div class="bd-bact">
      <button class="btn ghost" data-bulk-clear="1">전부 비우기</button>
      <button class="btn primary" data-bulk-apply="1">${n}부위 적용</button>
    </div>`;
  $('#bd-bulk-foot').hidden = false;
}

/* ── 공유 ──────────────────────────────────────────────────────── */
/* 링크 복사와 카카오톡 공유가 같은 URL 을 씁니다. 내 빌드도 추천빌드도 넘기므로
   목록의 번호가 아니라 빌드 객체를 받습니다.
   표류석은 `ds=부위|칸|색상|스킬;…` 로 담습니다. 구분자는 기존 형식이 쓰는
   ',' 와 '=' 를 피해 ';' 와 '|' 를 골랐습니다. 일반 표류석은 이름을 쓰고,
   smelt-data.js 에 짧은 고정 code 를 둔 신규 표류석만 code 를 써 링크를 줄입니다.

   한글은 %EC%88%98 처럼 세 배로 불어나므로 encodeURIComponent 로 통째로 감싸지 않고
   쿼리에서 실제로 뜻이 달라지는 글자만 뺍니다(공백·% # & + ?). 장비 키·스킬명에는
   이 글자들이 없어서(구분자도 마찬가지) 날것으로 두어도 되돌릴 수 있습니다.
   길이가 1/3 로 줄어드는 게 중요한 이유는 bdKakao 주석에 적어 두었습니다.
   옛 링크는 전부 인코딩되어 있어도 bdParse 의 decodeURIComponent 가 그대로 풉니다. */
const bdEscape = p => p.replace(/[%#&+?\s]/g, encodeURIComponent);

function bdShareParam(b) {
  const ds = [];
  for (const { k } of BD_PARTS()) {
    (b.ds[k] || []).slice(0, bdSlotCount(b, k)).forEach((d, i) => {
      if (!d || !d.s) return;
      const g = bdStones().find(x => x.group === d.c), skill = g && g.skills.find(x => x.name === d.s);
      ds.push(`${k}|${i}|${g && g.code && skill && skill.code ? g.code : d.c}|${g && g.code && skill && skill.code ? skill.code : d.s}`);
    });
  }
  const cond = Object.keys(b.cond || {}).filter(k => b.cond[k]);
  const p = [`w=${b.w || ''}`, `wt=${b.wt}`, b.st ? `st=${b.st}` : '', ds.length ? `ds=${ds.join(';')}` : '',
    cond.length ? `c=${cond.join(';')}` : '']
    .concat(BD_PARTS().map(({ k }) => `${k}=${b[k] || ''}`)).filter(Boolean).join(',');
  return bdEscape(p + (b.bowEfficiency ? ',bf=1' : '') + (b.style20 ? ',se=1' : '')
    + (b.params?.some(Boolean) ? ',sp=' + b.params.map(p => p || '').join(';') : '')
    + (bdCompareAmmo(b) ? ',as=' + b.ammoSlot : '')
    + (b.wt === 'shield-sword' && !b.st && b.snsMode === 'fallbash' ? ',sns=fallbash' : '')
    + (Object.hasOwn(BD_SHELL_MODES, b.shellMode) ? ',gm=' + b.shellMode : ''));
}
/* 링크 복사는 지금 보고 있는 주소를 씁니다(로컬에서 붙여넣어 확인할 수 있게).
   카카오·공유 시트로 나가는 링크는 받는 사람이 열 수 있어야 하므로 배포 절대 주소를 씁니다.
   배포 환경에서는 둘이 같은 값입니다. */
const bdShareURL = b => `${location.origin}${location.pathname}?build=${bdShareParam(b)}#build`;

const bdCopyLink = (url, msg = '링크를 복사했습니다') => navigator.clipboard.writeText(url)
  .then(() => toast(msg)).catch(() => toast('복사 실패'));

/* 카카오톡 카드에 넣을 제목·설명. 정적 사이트라 og 태그는 빌드마다 바꿀 수 없어서
   카드 내용을 공유할 때 넘겨줍니다. */
function bdShareText(b) {
  const w = bdWeaponOf(b);
  const wt = BUILD.weaponTypes.find(t => t.k === b.wt);
  const top = bdTotals(b).slice(0, 5).map(([n, lv]) => `${n} ${lv}`).join(' · ');
  return {
    title: (b.n || '').trim() || `${wt ? wt.n : '무기'} 빌드`,
    desc: [w ? w.name : '', top].filter(Boolean).join('\n') || '장비를 골라 빌드를 만들어 보세요',
  };
}

/* 카카오 JS SDK 는 JavaScript 키가 있어야 씁니다. 키는 index.html 의
   KAKAO_JS_KEY 에 넣습니다. 키가 없거나 SDK 를 못 받아오면
   기기 공유 시트(카카오톡 포함) → 링크 복사 순으로 내려갑니다. */
function bdKakaoReady() {
  const key = window.KAKAO_JS_KEY;
  if (!key) return Promise.resolve(false);
  if (window.Kakao && window.Kakao.isInitialized && window.Kakao.isInitialized()) return Promise.resolve(true);
  const init = () => { try { window.Kakao.init(key); return true; } catch (e) { return false; } };
  if (window.Kakao) return Promise.resolve(init());
  return new Promise(res => {
    const el = document.createElement('script');
    el.src = 'https://t1.kakaocdn.net/kakao_js_sdk/2.7.5/kakao.min.js';
    el.crossOrigin = 'anonymous';
    el.onload = () => res(init());
    el.onerror = () => res(false);
    document.head.appendChild(el);
  });
}

const BD_OG = (document.querySelector('meta[property="og:image"]') || {}).content || '';
/* 카카오 서버가 이미지를 직접 받아 가므로 localhost 가 아닌 배포 주소여야 합니다.
   og:url 을 기준으로 잡으면 로컬에서 눌러도 카드 이미지가 제대로 나옵니다. */
const BD_BASE = (((document.querySelector('meta[property="og:url"]') || {}).content) || '/').replace(/\/?$/, '/');
const bdMonURL = key => BD_BASE + bdIcon(key);
const bdShareAbs = b => `${BD_BASE}?build=${bdShareParam(b)}#build`;
/* 카카오 카드는 한 줄에 들어가는 글자 수가 빡빡해서 공백을 전부 뺍니다.
   스킬명 안의 공백과 레벨 앞 공백까지 포함합니다(마비 내성 3 → 마비내성3).
   URL·이미지 인자에는 쓰지 않습니다. */
const bdTight = v => String(v).replace(/[\s\u3000]+/g, '');

/* 콘솔에 등록한 리스트형 사용자 템플릿에 넘길 인자. 방어구 5부위를 한 줄씩 씁니다.
   줄마다 그 부위의 스킬과 표류석 스킬만 적고, 이미지는 그 방어구의 재료 몬스터입니다.
   SDK 기본 템플릿은 아이템이 3개까지라 5줄이 안 되므로 이 경로만 5줄을 낼 수 있습니다. */
function bdKakaoArgs(b) {
  const w = bdWeaponOf(b);
  const args = {
    /* 빌드명을 직접 지었으면 그 이름만 씁니다. 이름이 없어 «대검 빌드» 같은
       기본 제목이 될 때만 무기명을 덧붙입니다. */
    HEADER: bdTight((b.n || '').trim() || [bdShareText(b).title, w ? w.name : ''].filter(Boolean).join('·')),
    /* 링크 칸에 쓰는 두 형태를 모두 보냅니다. 어느 쪽을 템플릿에 넣었든 맞습니다.
         ${URL}                                    → 전체 주소 (단독으로 넣을 때)
         https://mhn-kor.github.io/?build=${BUILD}#build  → 쿼리 값 자리에 넣을 때
       location 이 아니라 배포 절대 주소로 만듭니다. 로컬에서 눌러도 남이 열 수 있어야 합니다. */
    URL: bdShareAbs(b),
    BUILD: bdShareParam(b),
  };
  BD_PARTS().forEach(({ k, n }, i) => {
    const set = bdSet(b[k]);
    const piece = set && set.pieces[k];
    const stones = bdStoneList(b, k);
    const j = i + 1;
    args['P' + j] = bdTight(`${n}·${piece ? set.name : '없음'}`);
    /* 방어구 스킬과 표류석 스킬은 | 로 가릅니다('표류석'이라 적을 자리가 없습니다). */
    args['D' + j] = bdTight(piece
      ? [piece.skills.map(x => `${x.s}${x.lv}`).join('·'), stones.map(d => d.s).join('·')]
          .filter(Boolean).join('|')
      : '비어 있음');
    /* 재료 몬스터 아이콘. 빈 칸은 부위 실루엣, 아이콘 없는 이벤트 장비는 bdIcon 이 대신 고릅니다.
       콘솔 이미지 칸은 값이 ${...} 로 시작해야 하므로 인자가 URL 전체를 담습니다. */
    args['I' + j] = BD_BASE + (piece ? bdIcon(set.key) : `assets/part/${k}.png`);
  });
  return args;
}

/* 템플릿 ID 를 아직 안 넣었을 때만 쓰는 예비 카드. 코드에서 만들 수 있는 리스트형은
   아이템이 2~3개까지라 무기 / 방어구 / 표류석 세 줄로 묶습니다. 2줄도 안 되면 null → 피드형. 공식 SDK 가 아이템을
   2~3개로 제한하므로 방어구를 한 부위씩 넣을 수 없어, 무기 / 방어구 / 표류석
   세 줄로 묶고 방어구 줄에 5부위를 모두 적습니다. 2줄도 안 되면 null → 피드형. */
function bdKakaoList(b) {
  const url = bdShareAbs(b);
  const link = { mobileWebUrl: url, webUrl: url };
  const wt = BUILD.weaponTypes.find(t => t.k === b.wt);
  const rows = [];

  const w = bdWeaponOf(b);
  if (w) {
    const style = bdStylesOf(b.wt)[b.st - 1];
    rows.push({
      title: bdTight(w.name),
      description: bdTight([wt && wt.n, w.atk ? `공격${w.atk}` : '', w.e ? `${w.e}${w.ele ?? ''}` : '무속성',
        w.crit != null ? `회심${w.crit > 0 ? '+' : ''}${w.crit}%` : '',
        style ? `스타일${style}` : ''].filter(Boolean).join('·')),
      imageUrl: bdMonURL(bdSet(b.w).key), link,
    });
  }

  const worn = BD_PARTS().map(p => ({ p, s: bdSet(b[p.k]) })).filter(x => x.s && x.s.pieces[x.p.k]);
  if (worn.length) {
    rows.push({
      title: bdTight(`방어구${worn.length}부위`),
      description: bdTight(worn.map(x => `${x.p.n}·${x.s.name}`).join('/')),
      imageUrl: bdMonURL(worn[0].s.key), link,
    });
  }

  const stones = bdStoneList(b);
  if (stones.length) {
    const g = bdStones().find(x => x.group === stones[0].c);
    rows.push({
      title: bdTight(`표류석${stones.length}개`),
      description: bdTight(stones.map(d => `${d.c}·${d.s}`).join('/')),
      imageUrl: g ? `${BD_BASE}assets/stone/${g.icon}.png` : BD_OG, link,
    });
  } else {
    const top = bdTotals(b).slice(0, 5).map(([n, lv]) => `${n} ${lv}`).join(' · ');
    if (top) rows.push({ title: '스킬', description: bdTight(top), imageUrl: BD_OG, link });
  }

  if (rows.length < 2) return null;
  return {
    objectType: 'list',
    headerTitle: bdTight(bdShareText(b).title),
    headerLink: link,
    contents: rows.slice(0, 3),
    buttons: [{ title: '빌드 보기', link }],
  };
}

/* 카카오 SDK 는 카톡 앱으로 바로 보낼 때(모바일·카톡 인앱 브라우저) 완성된 메시지가
   1만 자를 넘으면 던지는데, 그 오류는 우리 try 밖에서 페이지를 통째로 카카오 오류
   화면으로 옮겨 버립니다. 카드가 링크를 열아홉 번 되풀이해 담으므로 최종 크기는
   링크 길이의 스무 배쯤이고, 그래서 «링크가 얼마나 짧은가» 가 곧 성패입니다.
   여섯 부위를 다 갖춘 빌드(추천빌드에서 가져온 것이 늘 그렇습니다)는 옛 인코딩으로
   700~850자였고 그대로 한도를 넘었습니다. bdEscape 로 200~300자가 되어 들어오지만,
   표류석을 끝까지 채운 빌드는 아직 넘길 수 있어 여기서 한 번 더 막습니다.
   ponytail: 스무 배는 콘솔 템플릿(KAKAO_TEMPLATE_ID)이 링크를 몇 줄에 다는지에 달렸습니다.
   템플릿을 바꿔 줄이 늘면 이 값을 같이 내려야 합니다. */
const BD_KAKAO_URL_MAX = 340;

/* ── 빌드 카드 이미지 저장 (2026-11-25 사용자) ──────────────────────
   카드 하나를 스크롤과 상관없이 한 장의 PNG로 만든다(vendor/modern-screenshot.js, 누를 때만 불러옴).
   이미지에서는 머리의 버튼·장비 개수·방어구 일괄선택을 빼고, 맨 아래에 사이트 주소 줄을 붙인다.
   공유용이라 스킬 합계까지만 담는다 — 공격력·속성·회심 줄, 점수, 계산 과정, 포격 칸은 뺀다 (2026-11-25 사용자).
   상세 수치를 켜 두었으면 스킬 설명은 그대로 담긴다.
   PC는 바로 내려받고, 휴대폰은 미리보기 창에서 공유(사진에 저장)하거나 길게 눌러 저장한다 —
   만드는 동안 시간이 걸려 공유 창을 바로 띄우면 사파리가 막을 수 있어, 창의 버튼으로 다시 누르게 한다.
   아이폰·안드로이드·PC 실기기 확인 후 모두에게 공개 (2026-11-25 사용자). */
let bdShotLib = null, bdShotURL = null;
const bdShotLoad = () => bdShotLib ||= new Promise((ok, fail) => {
  const s = document.createElement('script');
  s.src = 'vendor/modern-screenshot.js?v=4.7.0';
  s.onload = () => ok(window.modernScreenshot);
  s.onerror = () => { bdShotLib = null; fail(new Error('이미지 도구를 불러오지 못했습니다')); };
  document.head.appendChild(s);
});

/* 화면 밖에 카드 복사본을 두고 뺄 부분을 실제로 지운 뒤 찍는다. 원본에서 걸러 내면 이미지 틀이 원래 카드 높이로 잡혀
   아래가 빈칸으로 남는다. 복사본은 진짜 DOM 이라 주소 줄도 보통 CSS(.bd-shot-foot)를 받는다. 입력칸 값·체크 상태는 복제로 따라온다. */
const BD_SHOT_DROP = '.bd-ic, .bd-cnt, .bd-bulk, .bd-stats, .bd-score, .bd-calc, .bd-shell';
async function bdShotBlob(card) {
  const lib = await bdShotLoad();
  const stage = Object.assign(document.createElement('div'), { className: 'bd-shot-stage' });
  stage.style.width = card.offsetWidth + 'px';
  const copy = card.cloneNode(true);
  copy.querySelectorAll(BD_SHOT_DROP).forEach(el => el.remove());
  copy.querySelectorAll('img[loading="lazy"]').forEach(img => { img.loading = 'eager'; });   // 화면 밖이라 늦춰 읽기를 풀어 둔다
  copy.insertAdjacentHTML('beforeend', '<footer class="bd-shot-foot"><b>몬스터헌터 나우 한국지부</b><span>mhn-kor.github.io</span></footer>');
  stage.appendChild(copy);
  document.body.appendChild(stage);
  try {
    /* 웹 글꼴(Pretendard)은 이미지에 넣지 않는다(font: false). 아이폰 사파리는 이미지 안에서 웹 글꼴을 못 읽어
       더 넓은 기본 글꼴로 그리는데, 칸 너비는 웹 글꼴 기준이라 글자가 줄바꿈·잘림으로 깨졌다 (2026-11-25 사용자 화면).
       복사본을 처음부터 기기 기본 글꼴로 배치하면(.bd-shot-stage) 배치와 그림이 같은 글꼴이라 맞는다. */
    return await lib.domToBlob(copy, { scale: 2, type: 'image/png', font: false, backgroundColor: getComputedStyle(document.body).backgroundColor });
  } finally { stage.remove(); }
}

async function bdShot(bi, btn) {
  const card = document.querySelector(`#bd-cards .bd-card[data-build-index="${bi}"]`), b = bdState.builds[bi];
  if (!card || !b || btn.disabled) return;
  btn.disabled = true;
  toast('이미지를 만드는 중입니다…');
  try {
    const blob = await bdShotBlob(card);
    /* 파일 이름은 영문+시각. 크롬이 한글 download 이름을 «download»로 바꾸는 경우가 있다 (2026-11-25 확인). */
    const t = new Date(), p2 = n => String(n).padStart(2, '0');
    const name = `mhn-build-${t.getFullYear()}${p2(t.getMonth() + 1)}${p2(t.getDate())}-${p2(t.getHours())}${p2(t.getMinutes())}.png`;
    if (bdShotURL) URL.revokeObjectURL(bdShotURL);
    bdShotURL = URL.createObjectURL(blob);
    if (matchMedia('(pointer: coarse)').matches) return bdShotPreview(new File([blob], name, { type: 'image/png' }), b.n || `빌드 ${bi + 1}`);
    const a = Object.assign(document.createElement('a'), { href: bdShotURL, download: name });
    document.body.appendChild(a); a.click(); a.remove();
    toast('이미지를 저장했습니다');
  } catch (e) {
    console.error(e);
    toast('이미지를 만들지 못했습니다');
  } finally { btn.disabled = false; }
}

/* 휴대폰: 만든 이미지를 보여 주고, 버튼으로 공유 창(사진에 저장·카톡 전송)을 띄운다.
   공유를 못 쓰는 곳(카카오톡 안 브라우저 등)은 이미지를 길게 눌러 저장한다. */
let bdShotFile = null, bdShotTitle = '';
function bdShotPreview(file, title) {
  bdShotFile = file; bdShotTitle = title;
  bdPick = { kind: 'shot' };
  const canShare = !!navigator.canShare?.({ files: [file] });
  bdOpen('빌드 이미지', `<img class="bd-shot-img" src="${bdShotURL}" alt="빌드 카드 이미지">
    ${canShare ? '<button type="button" class="btn primary bd-shot-save" data-shot-share>사진에 저장 · 공유</button>' : ''}
    <p class="bd-shot-tip">${canShare ? '버튼이 안 되면 ' : ''}이미지를 길게 눌러 저장할 수 있습니다.</p>`, false, { view: 'shot' });
}

async function bdKakao(b) {
  const url = bdShareAbs(b);
  const { title, desc } = bdShareText(b);
  const link = { mobileWebUrl: url, webUrl: url };
  if (url.length <= BD_KAKAO_URL_MAX && await bdKakaoReady()) {
    try {
      const tid = parseInt(window.KAKAO_TEMPLATE_ID, 10);
      if (tid) window.Kakao.Share.sendCustom({ templateId: tid, templateArgs: bdKakaoArgs(b) });
      else window.Kakao.Share.sendDefault(bdKakaoList(b) || {
        objectType: 'feed',
        content: { title, description: desc, imageUrl: BD_OG, link },
        buttons: [{ title: '빌드 보기', link }],
      });
      return;
    } catch (e) { toast('카카오톡 공유에 실패했습니다'); }
  }
  if (navigator.share) {
    try { await navigator.share({ title, text: desc, url }); return; }
    catch (e) { if (e.name === 'AbortError') return; }   // 사용자가 취소한 건 실패가 아닙니다
  }
  /* 카카오 키도 공유 시트도 없는 환경(대개 PC). 링크를 붙여넣으면 카톡이
     og 태그로 카드를 만들어 주므로 그 방법을 알려 줍니다. */
  bdCopyLink(bdShareURL(b), '링크 복사됨 · 카카오톡에 붙여넣으세요');
}

/* ── 렌더 ──────────────────────────────────────────────────────── */
/* ⧉ 🔗 같은 문자는 기기 글꼴에 없으면 빈칸으로 나옵니다. SVG 로 그립니다. */
const BD_I = {
  copy: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
  link: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/></svg>',
  del: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  star: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="m12 3 2.6 5.6 6 .8-4.4 4.2 1.1 6L12 16.8 6.7 19.6l1.1-6L3.4 9.4l6-.8z"/></svg>',
  up: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 14.5 7-7 7 7"/></svg>',
  down: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 9.5 7 7 7-7"/></svg>',
  kakao: '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M12 3C6.9 3 2.8 6.2 2.8 10.2c0 2.5 1.6 4.8 4.2 6.1l-.9 3.3c-.1.3.2.5.5.4l3.9-2.4q.7.1 1.5.1c5.1 0 9.2-3.2 9.2-7.5S17.1 3 12 3z"/></svg>',
  shot: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m21 16-5-5-8 9"/></svg>',
};
/* 이 이벤트 장비 5종은 몬스터 소재가 아니라서 참조 사이트에도 아이콘이 없습니다(404).
   404 를 띄우지 않고 이벤트 표류석 아이콘으로 대신합니다.
   brachy·a-somna 아이콘은 참조 사이트에 오르기 전까지 몬스터헌터 위키의 타 시리즈
   아이콘(MHWI·MHRS)을 임시로 담아 두었습니다 — 오르면 fetch-icons 로 교체합니다. */
// 아이콘이 없는 세트는 이벤트 표류석 아이콘으로 대신한다. 이벤트 장비 아이콘은 mhn.quest에서 받는다 (tools/fetch-icons.js, 2026-10-23).
const BD_NOICON = new Set();   // 아이콘이 아직 없는 세트 키: 생기면 뺀다
const bdIcon = key => (BD_NOICON.has(key) ? 'assets/stone/event.png' : `assets/monster/${key}.png`);
const bdMon = key => `<img class="bd-mi" src="${esc(bdIcon(key))}" width="26" height="26" alt="" loading="lazy">`;
const bdChips = list => list.map(x => `<span class="chip">${esc(x.s)}<b>${x.lv}</b></span>`).join('');

/* 표류석 육각형. 비어 있으면 점선으로 두어 끼울 자리임을 보여줍니다. */
function bdStoneDots(b, part, bi) {
  const n = bdSlotCount(b, part);
  if (!n) return '';
  const list = b.ds[part] || [];
  return `<span class="bd-ds">${Array.from({ length: n }, (_, i) => {
    const d = list[i];
    const g = d && bdStones().find(x => x.group === d.c);
    return `<button class="bd-dot${d ? ' on' : ''}" data-ds="${bi}:${part}:${i}"
      style="${g ? `--c:${g.color}` : ''}"
      title="${d ? esc('표류석【' + d.c + '】 · ' + d.s) : '표류석 선택'}"></button>`;
  }).join('')}</span>`;
}

function bdCard(b, bi) {
  const w = bdWeaponOf(b);
  const ws = bdSet(b.w);
  const styles = bdStylesOf(b.wt);
  const sp = bdSpOf(b.wt);
  const wsk = ws ? bdBuildWSkills(b) : [];
  const styleInfo = w ? bdStyleInfo(b) : null, styleSupported = !!styleInfo?.stylePick;
  const styleName = styleSupported && b.st && styles[b.st - 1] ? styles[b.st - 1] : null;
  const styleBlocked = !styleInfo?.selectable ? '선택한 무기의 스타일 강화가 지원되지 않거나 확인되지 않았습니다.' : `${bdStyleLabel(styleInfo)}을 먼저 켜세요.`;
  const weaponBase = bdWeaponBase(b);
  const type = BUILD.weaponTypes.find(t => t.k === b.wt);
  const D = bdState.detail;

  /* 무기 줄 — 이름 줄과 스킬 줄을 나눕니다. 스킬을 오른쪽에 붙이면 칩이 많을 때
     좁은 칼럼으로 접혀 읽기 어렵습니다. */
  const wx = w && w.x ? w.x : null;
  let rows = `
    <div class="bd-row">
      <button class="bd-ti" data-wt="${bi}" title="무기 종류 변경 (${esc(type.n)})">
        <img src="assets/part/${esc(b.wt)}.png" width="24" height="24" alt="${esc(type.n)}">
      </button>
      <span class="bd-body">
        <span class="bd-line bd-weapon-line">
          <button class="bd-pick" data-pick="${bi}:weapon">
            ${ws ? bdMon(ws.key) + `<span class="bd-nm">${esc(bdSetLabel(ws, b.wt))}</span>`
                 : '<span class="bd-nm empty">무기 선택</span>'}
          </button>
          ${w ? bdParamSlots(b, bi) : ''}
          ${styles.length ? `<button class="bd-style${styleName ? ' on' : ''}" data-style="${bi}"${styleSupported ? '' : ` disabled title="${styleBlocked}"`}>${esc(styleName || '기본 스타일')}</button>` : ''}
        </span>
        ${bdStyleControl(b, bi)}
        ${wsk.length ? `<span class="bd-inline">${bdChips(wsk)}</span>` : ''}
      </span>
    </div>
    ${D && w ? `<div class="bd-stat">
        <b class="wn">${esc(w.name)}</b>
        ${w.atk ? `<span>${BD_SI.atk}<b>${weaponBase.atk}</b></span>` : ''}
        ${w.e && BD_EI[w.e]
          ? `<span class="el" title="${esc(w.e)}속성">${bdIco(`assets/element/${BD_EI[w.e]}.png`)}${w.ele != null ? `<b>${weaponBase.ele}</b>` : ''}</span>`
          : '<span class="el">무속성</span>'}
        ${w.crit != null || weaponBase.crit !== 0 ? `<span class="cr${weaponBase.crit < 0 ? ' minus' : ''}">${BD_SI.crit}<b>${weaponBase.crit > 0 ? '+' : ''}${weaponBase.crit}%</b></span>` : ''}
        ${sp ? `<span class="sp">SP ${esc(styleName || sp)}</span>` : ''}
        ${wx ? wx.map(t => `<span class="wx">${esc(t)}</span>`).join('') : ''}
      </div>` : ''}`;

  /* 방어구 5줄 */
  for (const { k, n } of BD_PARTS()) {
    const s = bdSet(b[k]);
    const piece = s && s.pieces[k];
    /* 방어구 스킬 뒤에 그 부위에 낀 표류석을 같이 답니다. 육각형만으로는 무엇이
       끼워졌는지 눌러 보기 전에는 알 수 없습니다(모바일에는 title 도 안 뜹니다). */
    const chips = (piece ? bdChips(piece.skills) : '') + bdStoneList(b, k).map(bdStoneChip).join('');
    rows += `
      <div class="bd-row">
        <span class="bd-ti static"><img src="assets/part/${esc(k)}.png" width="24" height="24" alt="${esc(n)}"></span>
        <span class="bd-body">
          <span class="bd-line">
            <button class="bd-pick" data-pick="${bi}:${k}">
              ${s ? bdMon(s.key) + `<span class="bd-nm">${esc(s.name)}</span>`
                  : `<span class="bd-nm empty">${esc(n)} 선택</span>`}
              ${D && piece ? `<span class="bd-sub">${esc(piece.name)}</span>` : ''}
            </button>
            ${bdStoneDots(b, k, bi)}
          </span>
          ${chips ? `<span class="bd-inline">${chips}</span>` : ''}
        </span>
      </div>`;
  }

  /* 합계 */
  const rowsT = bdTotals(b);
  const picked = (b.w ? 1 : 0) + BD_PARTS().filter(({ k }) => b[k]).length;

  return `
    <article class="bd-card" data-build-index="${bi}" tabindex="-1">
      <header class="bd-ch">
        <input class="bd-title" data-name="${bi}" value="${esc(b.n)}" placeholder="빌드 ${bi + 1}" maxlength="24" aria-label="빌드 이름">
        <span class="bd-cnt">${picked}/6</span>
        <button class="bd-ic" data-rec="${bi}" title="추천 빌드로 등록" aria-label="추천 빌드로 등록">${BD_I.star}</button>
        <button class="bd-ic" data-copy="${bi}" title="복제" aria-label="복제">${BD_I.copy}</button>
        <button class="bd-ic" data-link="${bi}" title="링크 복사" aria-label="링크 복사">${BD_I.link}</button>
        <button class="bd-ic kakao" data-kakao="${bi}" title="카카오톡 공유" aria-label="카카오톡 공유">${BD_I.kakao}</button>
        <button class="bd-ic" data-shot="${bi}" title="이미지로 저장" aria-label="이미지로 저장">${BD_I.shot}</button>
        <button class="bd-ic danger" data-del="${bi}" title="빌드 삭제" aria-label="빌드 삭제">${BD_I.del}</button>
      </header>
      <div class="bd-rows">${rows}</div>
      <button class="bd-bulk" data-bulk="${bi}">방어구 일괄선택</button>
      <div class="bd-sum">
        ${rowsT.length ? rowsT.map(([n, lv]) => bdTotalRow(n, lv)).join('')
          : '<p class="bd-empty">장비를 고르면 스킬이 합산됩니다.</p>'}
        ${bdStatBar(b)}
      </div>
    </article>`;
}

/* 무기 기본값 ▸ 스킬 합산값. 한 줄에 붙입니다.
   속성 아이콘은 속성마다 다르고, 무속성 무기는 속성 칸 자체를 만들지 않습니다. */
/* 공격력·회심률 아이콘도 공식 것을 씁니다(assets/icons/stat_*.png).
   속성은 종류마다 그림이 달라 아래 BD_EI 로 고릅니다. */
const bdIco = (src, cls = '') => `<img class="bd-ii${cls ? ' ' + cls : ''}" src="${src}" width="13" height="13" alt="" loading="lazy">`;
const BD_SI = {
  atk: bdIco('assets/stat/attack.png'),
  crit: bdIco('assets/stat/affinity.png'),
};

/* 속성 아이콘은 공식 사이트의 것을 씁니다(monsterhunternow.com/assets/icons/element_*.png).
   색까지 들어 있는 그림이라 따로 칠하지 않습니다. */
const BD_EI = {
  '불': 'fire', '물': 'water', '번개': 'thunder', '얼음': 'ice', '용': 'dragon',
  '독': 'poison', '마비': 'paralysis', '수면': 'sleep', '폭파': 'blast',
};

function bdStatBar(b) {
  const w = bdWeaponOf(b);
  if (!w) return '';
  const { base, now, score } = bdStats(b);
  const cell = (icon, a, c, sx = '', style = '') =>
    `<span class="bd-sc${c > a ? ' up' : c < a ? ' down' : ''}"${style}>${icon}${a}${sx}<em>▸</em><b>${c}${sx}</b></span>`;

  const ei = BD_EI[w.e];
  const out = [cell(BD_SI.atk, base.atk, now.atk)];
  /* 무속성 무기는 속성 칸을 만들지 않습니다(0 ▸ 0 은 읽을 값이 없습니다). */
  if (ei) out.push(cell(bdIco(`assets/element/${ei}.png`), base.ele, now.ele, '', ` title="${esc(w.e)}속성"`));
  out.push(cell(BD_SI.crit, base.crit, now.crit, '%'));

  return `<div class="bd-stats">${out.join('')}</div>
    <p class="bd-score"><span>점수</span><b>${score}</b>${(() => {
      const n = Object.values(b.cond || {}).filter(Boolean).length;
      return n ? `<em class="bd-cb" title="조건부 스킬 ${n}개 반영">조건 ${n}</em>` : '';
    })()}</p>
    ${bdState.detail ? bdCalc(b) : ''}
    ${bdShellUI(b)}`;
}

/* 점수가 어떻게 나왔는지 한 줄씩 보여 줍니다(상세 수치 ON).
   B·C·F 는 가산(1+합), E·G 는 승산(곱)이라 곱해지는 자리가 다릅니다. */
const bdCalcNumber = n => (Math.round(n * 1000) / 1000).toString();
function bdScoreFormula(stats) {
  const { now, co, branches: x, baseScore } = stats, f = bdCalcNumber;
  return co.R && x.p > 0
    ? `${f(x.normal)} × ${f(1 - x.p)} + ${f(x.critical)} × ${f(x.p)} ≈ ${baseScore}`
    : `(${now.atk}${stats.base.ele && !stats.statusWeapon ? ` + ${now.ele}` : ''}) × ${f(co.F)}${co.S !== 1 ? ` × ${f(co.S)}` : ''}${co.K !== 1 ? ` × ${f(co.K)} (3차지)` : ''} × ${f(co.G)} ≈ ${baseScore}`;
}
function bdCalc(b) {
  const w = bdWeaponOf(b);
  if (!w) return '';
  const stats = bdStats(b);
  const { base, now, hp, co } = stats;
  const f = bdCalcNumber;
  const rows = [];

  /* 하이 차지가 체력을 쓰므로, 체력이 기본값과 다르면 어디서 왔는지 보여 줍니다. */
  if (hp !== BD_BASE_HP) rows.push(`<span>체력</span><i>${BD_BASE_HP} + ${hp - BD_BASE_HP} = <b>${hp}</b></i>`);
  const attack = `${base.atk - co.P} × ${f(co.B)}${co.A ? ` + ${co.A}` : ''}${co.P ? ` + ${co.P} (파라미터)` : ''}`;
  rows.push(`<span>공격력</span><i>${co.T !== 1 ? `(${attack}) × ${f(co.T)} (공격 활성)` : attack} ≈ <b>${now.atk}</b></i>`);
  if (base.ele) {
    const element = c => `(${base.ele} × ${f(c)}${co.D ? ` + ${co.D}` : ''})${co.E !== 1 ? ` × ${f(co.E)}` : ''}`;
    if (co.R && stats.branches.p > 0) {
      rows.push(`<span>속성·일반</span><i>${element(co.C)} = ${f(stats.branches.normalEle)}</i>`);
      rows.push(`<span>속성·회심</span><i>${element(co.C + co.R)} = ${f(stats.branches.criticalEle)}</i>`);
      rows.push(`<span>속성 평균</span><i>회심률 ${f(stats.branches.p * 100)}% 반영 ≈ <b>${now.ele}</b></i>`);
    } else rows.push(`<span>속성</span><i>${element(co.C)} ≈ <b>${now.ele}</b></i>`);
  }
  const brutal = stats.critApplies && now.crit < 0 && co.negCritX != null;
  rows.push(`<span>회심</span><i>${now.crit}% → 기대배율 <b>${f(co.G)}</b>${!stats.critApplies ? ' (기준 탄에 회심·흉회심 미적용)' : now.crit >= 0 ? ` (회심 ×${f(co.critX)})` : brutal ? ' (역회심 중 30% 확률로 흉회심)' : ' (역회심 ×0.75)'}</i>`);
  if (brutal) {
    const r = Math.min(100, -now.crit) / 100;
    rows.push(`<span>흉회심</span><i>${f(r)} × ${BD_BRUTAL_RATE} × ${f(co.negCritX)} + ${f(r)} × ${f(1 - BD_BRUTAL_RATE)} × ${BD_CRIT_DOWN} + ${f(1 - r)} = <b>${f(co.G)}</b></i>`);
  }
  if (co.F !== 1) rows.push(`<span>대미지</span><i>× <b>${f(co.F)}</b></i>`);
  if (co.S !== 1) rows.push(`<span>상태 이상 보정</span><i>${stats.effects.filter(e => e.k === 'status')
    .map(e => `${e.sk} +${e.v}% × ${e.buildup ? `축적 확률 ${f(stats.buildup)}` : `발동률 ${e.rate}`}%`).join(' · ')} → × <b>${f(co.S)}</b></i>`);
  if (co.R && stats.branches.p > 0) {
    rows.push(`<span>일반 공격</span><i>대미지 배율 반영 = ${f(stats.branches.normal)}</i>`);
    rows.push(`<span>회심 공격</span><i>대미지 배율 · 회심 ×${f(co.critX)} 반영 = ${f(stats.branches.critical)}</i>`);
  }
  rows.push(`<span>점수</span><i>${bdScoreFormula(stats)}</i>`);
  if (stats.phial) rows.push(`<span>슬래시액스 병</span><i>${esc(stats.phial.name)} ${stats.phial.name === '강격병' ? '공격 +15%' : '속성 +25%'} × 병 비중 ${stats.phial.share}% (무기 ${stats.phial.name === '강격병' ? '공격' : '속성'} % 합산)</i>`);
  if (stats.shell) { const x = stats.shell;
    rows.push(`<span>포격 묶음</span><i>참격 ${x.melee} × ${100 - x.share}% + 포격(기본 ${x.base} × 포술·대미지 버프 ×${Math.round(x.scoreMultiplier * 1000) / 1000}) × ${x.share}% ≈ <b>${stats.score}</b></i>`); }
  if (stats.branch) { const x = stats.branch, on = [...x.skills, ...x.also].map(esc).join(' · ');
    rows.push(`<span>${esc(x.label)}</span><i>${x.label === '변형 공격' ? `변형 공격 타격(${on} 적용, 회심 ${Math.min(100, x.onCrit)}%) ${x.on} × ${x.rate}% + 나머지 공격(회심 ${x.offCrit}%) ${x.off}`
      : `${on} 함께 적용 ${x.on} × ${x.rate}% + 미적용 ${x.off}`} × ${100 - x.rate}% ≈ <b>${stats.score}</b></i>`); }

  return `<div class="bd-calc">
    ${bdScoreContextUI(b)}
    ${rows.map(r => `<p>${r}</p>`).join('')}
    ${bdCondList(b)}
    ${bdBowEfficiency(b, stats)}
    <p class="bd-note">하이 차지용 체력은 만피(${BD_BASE_HP} = 기본 100 + 친구 하트 10, + 체력 스킬) 기준입니다. 조건부 스킬은 체크한 경우에만 반영합니다. 회심격은 일반·회심 공격을 나눠 기대값을 계산합니다. 표시 수치는 반올림하며 점수는 반올림 전 값으로 계산합니다. 모션치·육질은 1로 둡니다 — 빌드 비교용 상대값입니다.</p>
  </div>`;
}
function bdScoreContextUI(b) {
  const bi=bdState.builds.indexOf(b), w=bdWeaponOf(b), disabled=bi<0 ? ' disabled' : '';
  if (['light-gun','heavy-gun'].includes(b.wt)) return `<label>비교 기준 탄 <select data-score-ammo="${bi}"${disabled}><option value="">무기 전체 기준(탄별 보정 없음)</option>${(w.x || []).map((x,i)=>`<option value="${i}"${b.ammoSlot===i ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select></label><p class="bd-note">선택 탄에 적용되는 버프·회심만 비교합니다. 철갑은 폭발 기준이며 실제 탄별 피해·전체 순환 DPS는 계산하지 않습니다.</p>`;
  if (b.wt==='shield-sword'&&!b.st) return `<label>기본 운용 <select data-score-sns="${bi}"${disabled}><option value="guard"${b.snsMode!=='fallbash' ? ' selected' : ''}>가드 · 방패 연계</option><option value="fallbash"${b.snsMode==='fallbash' ? ' selected' : ''}>폴배시 · 저스트 교격 조건부 적용</option></select></label>`;
  return '';
}

/* 스킬마다 상한이 달라(대개 3 또는 5) 막대를 그 수만큼 칸으로 나눕니다.
   상한을 넘으면 초과분은 낭비이므로 빨갛게 표시합니다. 상한을 모르는 스킬
   (이벤트 스킬 등)은 칸을 나누지 않고 현재 값만 채웁니다. */
function bdTotalRow(name, lv) {
  const rows = bdSkillLevels(name);
  const max = (BUILD.maxLv || {})[name] || (rows || []).length;
  const over = max > 0 && lv > max;
  const cells = max > 0 ? max : lv;
  const seg = Array.from({ length: cells }, (_, i) =>
    `<i class="${i < Math.min(lv, cells) ? 'on' : ''}"></i>`).join('');
  /* 상세 수치를 켜면 그 레벨에서 실제로 무슨 일이 일어나는지 한 줄 붙입니다. */
  const desc = bdState.detail ? bdSkillDesc(name, lv) : null;
  /* 설명이 있는 스킬만 누를 수 있습니다 — 없는 것을 눌러 봐야 빈 창입니다.
     이름을 진짜 button 으로 두면 키보드 이동과 포커스 표시가 저절로 따라옵니다. */
  return `<div class="bd-tr${over ? ' over' : ''}">
    ${rows
      ? `<button type="button" class="bd-skn" data-sk="${esc(name)}" data-sklv="${lv}"
                 title="레벨별 설명 보기">${esc(name)}</button>`
      : `<span>${esc(name)}</span>`}
    <b>${lv}${over ? `<em>/${max}</em>` : ''}</b>
    <span class="bd-bar" style="--n:${cells}">${seg}</span>
    ${desc ? `<p class="bd-td">${esc(desc)}</p>` : ''}
  </div>`;
}

function bdRender() {
  if (bdWeaponFilter && !bdState.builds.some(b => b.wt === bdWeaponFilter)) bdWeaponFilter = '';
  const visible = bdVisibleBuilds();
  $('#bd-cards').innerHTML = visible.map(({ b, bi }) => bdCard(b, bi)).join('');
  $('#bd-weapon-filter').innerHTML = `<button data-build-filter="" aria-pressed="${!bdWeaponFilter}">전체</button>`
    + BUILD.weaponTypes.map(t => {
      const count = bdState.builds.filter(b => b.wt === t.k).length;
      return `<button data-build-filter="${t.k}" aria-pressed="${bdWeaponFilter === t.k}" title="${esc(t.n)} ${count}개" aria-label="${esc(t.n)} ${count}개"${count ? '' : ' disabled'}><img src="assets/part/${t.k}.png" width="26" height="26" alt=""><small>${count}</small></button>`;
    }).join('');
  $('#bd-detail').setAttribute('aria-pressed', String(bdState.detail));
  $('#bd-add').disabled = bdState.builds.length >= BD_MAX;
  $('#bd-count').textContent = bdWeaponFilter ? `${BUILD.weaponTypes.find(t => t.k === bdWeaponFilter).n} ${visible.length}개 / 전체 ${bdState.builds.length}개` : `빌드 ${bdState.builds.length}개`;
}

function bdFocusBuild(bi) {
  const b = bdState.builds[bi];
  if (!b) return;
  if (bdWeaponFilter && bdWeaponFilter !== b.wt) bdWeaponFilter = b.wt;
  bdDlg().close(); bdRender();
  const card = $(`[data-build-index="${bi}"]`);
  card.focus({ preventScroll: true }); card.scrollIntoView({ block: 'start' });
}

$('#bd-weapon-filter').addEventListener('click', e => {
  const button = e.target.closest('[data-build-filter]');
  if (!button || button.disabled) return;
  bdWeaponFilter = bdWeaponFilter === button.dataset.buildFilter ? '' : button.dataset.buildFilter;
  bdRender();
});

/* ── 선택 모달 ─────────────────────────────────────────────────── */
let bdPick = null;             // { bi, target } 또는 { bi, part, slot } 등

const bdDlg = () => $('#bd-modal');

/* 이 모달은 리더보드 탭(record.js)도 같이 씁니다. 연 쪽을 dataset.owner 에 적어 두고
   각자의 클릭·검색 처리기가 남의 차례에는 손을 떼게 합니다. record.js 는 bdOpen() 을
   부른 뒤 owner 를 'record' 로 덮어씁니다. */
function bdOpen(title, bodyHtml, withSearch, opt = {}) {
  bdDlg().dataset.owner = 'build';
  /* 창의 «성격». 목록을 고르는 창과 읽기만 하는 창은 크기가 달라야 합니다(style.css). */
  bdDlg().dataset.view = opt.view || '';
  $('#bd-modal-title').innerHTML = title;
  $('#bd-modal-body').innerHTML = bodyHtml;
  $('#bd-srow').hidden = !withSearch;
  $('#bd-clear').hidden = !opt.clear;
  $('#bd-gsk').hidden = !opt.sk;      // 스킬 표시는 장비 선택에서만 씁니다
  $('#bd-wf').hidden = true;          // 상세 필터 칩은 무기 선택(bdOpenGear)이 다시 켭니다
  $('#bd-bulk-foot').hidden = true;
  $('#bd-bulk-foot').innerHTML = '';
  if (withSearch) {
    $('#bd-q').value = '';
    $('#bd-q').placeholder = opt.placeholder || '몬스터 · 장비 · 스킬 검색';
  }
  bdDlg().showModal();
  if (withSearch) focusIn($('#bd-q'));
}

/* 합계에서 스킬 이름을 누르면 레벨별 설명을 통째로 보여 줍니다.
   표류연성 탭의 표와 같은 것이되(.lv 를 그대로 씁니다), 굵게 서는 줄이 «MAX» 가 아니라
   «지금 이 빌드의 레벨» 입니다 — 다음 한 칸이 얼마나 오르는지 보러 탭을 건너가지 않아도 됩니다.
   상한을 넘겨 낀 경우(over)에는 표에 없는 레벨이라 마지막 줄을 짚습니다. */
function bdOpenSkill(name, lv) {
  const rows = bdSkillLevels(name);
  if (!rows) return;
  bdPick = { kind: 'skill' };          // 모달 본문 핸들러가 옛 선택을 붙들지 않게 비웁니다
  const max = rows[rows.length - 1][0];
  bdOpen(`${esc(name)}<i class="bd-lvnow">Lv${lv}${lv > max ? ` <em>/${max}</em>` : ''}</i>`,
    bdSkillBody(name, Math.min(lv, max)), false, { view: 'skill' });
}

/* 레벨표 + 얻는 곳. cur 가 있으면 그 줄을 세우고(합계), 없으면 표류연성 탭처럼 MAX 줄이 섭니다(스킬 사전). */
function bdSkillBody(name, cur = null) {
  const rows = bdSkillLevels(name);
  const table = rows.length === 1
    ? `<p class="one">${esc(rows[0][1])}</p>`
    : `<table><thead><tr><th>Lv</th><th>효과</th></tr></thead><tbody>${rows.map(([n, d]) =>
        /* 레벨은 bdSkillLevels 가 숫자로 맞춰 줍니다 — esc 는 문자열만 받습니다. */
        `<tr${n === cur ? ' class="on"' : ''}><td>${n}</td><td>${esc(d)}</td></tr>`).join('')}</tbody></table>`;
  const { armor, weapon, stones } = bdSkillSources(name);
  const chips = list => list.map(x => `<em${x.s === name ? ' class="hit"' : ''}>${esc(x.s)}<b>${x.lv}</b></em>`).join('');
  const row = (s, head, sub, list, slot = 0) => `<div class="bd-lr gear bd-src">${bdMon(s.key)}
      <span class="bd-lt"><b>${head}</b><i>${sub}</i><span class="bd-ls">${chips(list)}</span></span>
      ${slot ? `<span class="bd-rs" title="표류석 슬롯 ${slot}칸">${'<i></i>'.repeat(slot)}</span>` : ''}</div>`;
  /* 얻는 곳은 보기만 합니다 — 사전에서는 어느 빌드에 넣을지 정할 수 없습니다 (2026-11-14 사용자). */
  return `<div class="lv${cur ? ' bd-lvcur' : ''}">${table}</div>
    ${armor.length ? `<p class="bd-gh">방어구 ${armor.length}</p>${armor.map(({ s, part, pc }) =>
      row(s, `${esc(s.name)} <span class="bd-srp">${esc(part.n)}</span>`, esc(pc.name), pc.skills, pc.slot)).join('')}` : ''}
    ${weapon.length ? `<p class="bd-gh">무기 ${weapon.length}</p>${weapon.map(({ s, ws, lv }) =>
      row(s, esc(ws.length === 1 ? bdSetLabel(s, ws[0].t) : s.name), ws.length === s.weapons.length && ws.length > 1 ? `무기 전체 (${ws.length}종)` : ws.map(w => esc(w.tn)).join(' · '),
        [{ s: name, lv }])).join('')}` : ''}
    ${stones.length ? `<p class="bd-gh">표류석</p><div class="bd-srs">${stones.map(({ g, sk }) =>
      `<span style="--c:${g.color}">표류석【${esc(g.group)}】<i>${esc(sk.rate)}</i></span>`).join('')}</div>` : ''}
    ${armor.length || weapon.length || stones.length ? '' : '<p class="bd-empty">이 스킬이 붙은 장비가 없습니다.</p>'}`;
}

/* 이 스킬이 붙은 방어구(레벨 높은 순)·무기(소재·레벨별로 묶음)·표류석. */
function bdSkillSources(name) {
  const armor = [], weapon = [];
  for (const s of bdListSets()) {
    for (const part of BD_PARTS()) {
      const pc = s.pieces[part.k], hit = pc && pc.skills.find(x => x.s === name);
      if (hit) armor.push({ s, part, pc, lv: hit.lv });
    }
    const byLv = new Map();
    for (const w of s.weapons) {
      const hit = bdWSkills(s, w).find(x => x.s === name);
      if (hit) byLv.set(hit.lv, [...(byLv.get(hit.lv) || []), w]);
    }
    for (const [lv, ws] of byLv) weapon.push({ s, ws, lv });
  }
  const stones = bdStones().map(g => ({ g, sk: g.skills.find(k => k.name === name) })).filter(x => x.sk);
  const byLvDesc = (a, b) => b.lv - a.lv;   // sort 는 안정 정렬이라 같은 레벨은 세트 순서를 지킵니다
  return { armor: armor.sort(byLvDesc), weapon: weapon.sort(byLvDesc), stones };
}

/* ── 스킬 사전 (2026-11-14 사용자) ──────────────────────────────────
   새 탭 없이 빌드 탭 도구줄 버튼으로 엽니다. 설명이 있는 스킬(장비·무기·표류석)을 초성별로 늘어놓고,
   이름과 설명 둘 다로 찾습니다(«회심» → 간파·약점 특효…). 상세는 합계 창과 같은 bdSkillBody 입니다. */
const BD_CHO = 'ㄱㄱㄴㄷㄷㄹㅁㅂㅂㅅㅅㅇㅈㅈㅊㅋㅌㅍㅎ';   // 된소리는 예사소리 칸에 넣습니다
const bdCho = n => { const c = n.charCodeAt(0) - 0xAC00; return c >= 0 && c < 11172 ? BD_CHO[Math.floor(c / 588)] : '기타'; };
const bdDictNorm = s => String(s).toLowerCase().replace(/[\s　]+/g, '');
let bdDictBack = null;         // 상세의 ‹ 가 돌아갈 창 { kind: 'dict' | 'gear', bi, target, q }

function bdDictNames() {
  const names = new Set(bdStones().flatMap(g => g.skills.map(k => k.name)));
  for (const s of BUILD.sets) {
    for (const p of Object.values(s.pieces)) for (const x of p.skills) names.add(x.s);
    for (const w of s.weapons) for (const x of bdWSkills(s, w)) names.add(x.s);
  }
  return [...names].filter(bdSkillLevels).sort((a, b) => a.localeCompare(b, 'ko'));
}

/* 이름에 든 것과 설명에만 든 것을 나눕니다. 빈 검색어면 전부 이름 쪽. */
function bdDictFind(q) {
  const needle = bdDictNorm(q), all = bdDictNames();
  const name = all.filter(n => bdDictNorm(n).includes(needle));
  const desc = needle ? all.filter(n => !name.includes(n) && bdSkillLevels(n).some(([, d]) => bdDictNorm(d).includes(needle))) : [];
  return { name, desc };
}

function bdOpenDict() {
  bdPick = { kind: 'dict' };
  bdOpen('스킬 사전', '', true, { placeholder: '스킬 이름 · 효과 검색 (예: 회심)' });
  bdFillDict('');
}

function bdFillDict(q) {
  const { name, desc } = bdDictFind(q);
  const chip = n => `<button class="bd-sk" data-sd="${esc(n)}"><span>${esc(n)} <i class="bd-skmax">Lv${bdSkillLevels(n).at(-1)[0]}</i></span></button>`;
  const group = (head, list) => `<p class="bd-sgl">${head} <i>${list.length}</i></p><div class="bd-skgrid">${list.map(chip).join('')}</div>`;
  const byCho = {};
  if (!q) for (const n of name) (byCho[bdCho(n)] = byCho[bdCho(n)] || []).push(n);
  const html = q
    ? (name.length ? group(`이름에 «${esc(q)}»`, name) : '') + (desc.length ? group(`설명에 «${esc(q)}»`, desc) : '')
    : Object.entries(byCho).map(([c, list]) => group(c, list)).join('');
  $('#bd-modal-body').innerHTML = html || '<p class="bd-empty">일치하는 스킬이 없습니다.</p>';
  $('#bd-modal-count').textContent = `${name.length + desc.length}종`;
}

/* 사전 목록이나 장비 고르기에서 왔으면 ‹ 로 그 창(검색어 포함)으로 돌아갑니다. */
function bdOpenDictSkill(name) {
  bdDictBack = ['dict', 'gear'].includes(bdPick?.kind) ? { ...bdPick, q: $('#bd-q').value } : null;
  bdPick = { kind: 'skill' };
  bdOpen(`${bdDictBack ? '<button type="button" class="bd-back" data-sd-back aria-label="이전 창으로" title="이전 창으로">‹</button>' : ''}`
    + `${esc(name)}<i class="bd-lvnow">MAX Lv${bdSkillLevels(name).at(-1)[0]}</i>`, bdSkillBody(name), false, { view: 'skill' });
  $('#bd-modal-body').scrollTop = 0;   // 긴 목록에서 넘어오면 스크롤이 남습니다
}

function bdDictGoBack() {
  const back = bdDictBack;
  if (!back) return;
  if (back.kind === 'gear') bdOpenGear(back.bi, back.target); else bdOpenDict();
  $('#bd-q').value = back.q;
  (back.kind === 'gear' ? bdFillGear : bdFillDict)(back.q.trim());
}

/* 무기 종류 — 아이콘 격자 */
function bdTypeAllowed(b, type) {
  const set = bdSet(b.w);
  return BUILD.weaponTypes.some(t => t.k === type) && (!set || set.weapons.some(w => w.t === type));
}

function bdOpenType(bi) {
  bdPick = { kind: 'wt', bi };
  const b = bdState.builds[bi], set = bdSet(b.w);
  bdOpen('무기 종류 변경',
    `${set ? `<p class="bd-type-note">${esc(set.name)} 소재에 없는 무기군은 선택할 수 없습니다. 다른 무기군을 선택하려면 무기 소재 선택을 해제해주세요.</p>` : ''}
    <div class="bd-grid">${BUILD.weaponTypes.map(t => `
      <button class="bd-gi${t.k === b.wt ? ' on' : ''}" data-v="${t.k}"${bdTypeAllowed(b, t.k) ? '' : ' disabled title="선택한 소재에 없는 무기군"'}>
        <img src="assets/part/${esc(t.k)}.png" width="40" height="40" alt="">
        <span>${esc(t.n)}</span>
      </button>`).join('')}</div>`, false);
}

/* 빌드 목록 — 이름 줄 아래 장비 여섯 칸(bdIconRow)을 깔고, ▲▼로 순서를 바꿉니다.
   카드가 길어 화면에 하나씩만 보이므로, 순서는 여기서 한눈에 만집니다.
   여섯 칸에 부위 제목은 달지 않습니다 — 칸 순서가 카드와 같고 title 로 충분합니다. */
function bdFillList() {
  $('#bd-modal-body').innerHTML = `<ul class="bd-blist">${bdState.builds.map((b, i) => {
    const styleName = b.st ? bdStylesOf(b.wt)[b.st - 1] : null;
    return `
    <li class="bd-brow">
      <button class="bd-lb" data-build-go="${i}" aria-label="${esc((b.n || '').trim() || `빌드 ${i + 1}`)}로 이동">
        <span class="bd-bn"><img src="assets/part/${esc(b.wt)}.png" width="18" height="18" alt="">
          ${esc((b.n || '').trim() || `빌드 ${i + 1}`)}
          ${styleName ? `<i class="bd-lst">${esc(styleName)}</i>` : ''}</span>
        ${bdIconRow(b)}
      </button>
      <span class="bd-bp">
        <button class="bd-ic" data-move="${i}:-1" title="위로" aria-label="위로"${i === 0 ? ' disabled' : ''}>${BD_I.up}</button>
        <button class="bd-ic" data-move="${i}:1" title="아래로" aria-label="아래로"${i === bdState.builds.length - 1 ? ' disabled' : ''}>${BD_I.down}</button>
      </span>
    </li>`;
  }).join('')}</ul>`;
}

function bdOpenList() {
  bdPick = { kind: 'list' };
  bdOpen('빌드 목록', '', false, { view: 'skill' });   // 읽기 창과 같은 «내용만큼» 높이
  bdFillList();
}

/* 스타일 강화 */
function bdOpenStyle(bi) {
  const b = bdState.builds[bi];
  if (!b || !bdWeaponOf(b) || !bdStyleInfo(b).stylePick) return;
  bdPick = { kind: 'st', bi };
  const styles = bdStylesOf(b.wt);
  bdOpen('스타일 선택',
    `<ul class="bd-list">
      <li><button class="bd-lr${b.st === 0 ? ' on' : ''}" data-v="0">기본 스타일</button></li>
      ${styles.map((s, i) => `<li><button class="bd-lr${b.st === i + 1 ? ' on' : ''}" data-v="${i + 1}">${esc(s)}</button></li>`).join('')}
    </ul>`, false);
}

function bdOpenParam(bi, slot) {
  const b = bdState.builds[bi], info = bdStyleInfo(b);
  if (!bdParamOpen(info, slot)) return;
  bdPick = { kind: 'param', bi, slot };
  const lv = BD_PARAM_LEVELS[slot];
  bdOpen(`Lv${lv} 파라미터 선택`, `<ul class="bd-list">
    ${info.profile.parameters[lv].map(p => `<li><button class="bd-lr${b.params?.[slot] === p.stat ? ' on' : ''}" data-param-choice="${p.stat}"><span class="bd-param-dot ${p.stat}"></span>${BD_PARAM_NAMES[p.stat]} +${p.value}${p.stat === 'crit' ? '%' : ''}</button></li>`).join('')}
    <li><button class="bd-lr" data-param-choice="">선택 해제</button></li></ul>`, false);
}

/* 장비 (무기 소재 / 방어구 세트) */
/* 스킬을 켜면 지금까지처럼 한 줄에 한 세트씩, 끄면 몬스터 아이콘만 격자로 깝니다.
   85줄을 손가락으로 넘기는 것보다 아이콘을 훑는 편이 빨라 모바일은 끈 채로 시작합니다.
   자리가 넉넉한 PC 는 켠 채로 시작하고, 버튼은 양쪽 모두에 있습니다. */
let bdGearSk = !globalThis.matchMedia?.('(max-width: 640px)').matches;
function bdSkBtn() {
  const el = $('#bd-gsk');
  el.classList.toggle('on', bdGearSk);
  el.setAttribute('aria-pressed', String(bdGearSk));
}

/* 무기 종류별 상세 필터 — 검색창 위에 칩으로 깝니다. 칩은 하나만 걸리고 다시 누르면
   풀립니다. 항목은 [이름, 대조 정규식?] 이고, 정규식이 없으면 부가정보(x) 항목과
   «같거나 그 낱말로 시작» 하면 맞은 것으로 봅니다(«일반형» ↔ «일반형 포격»).
   수렵피리는 연주가 36곡이라 곡명 대신 계열(공격력UP 대·소 묶음 등)로 깝니다.
   정령왕의 가호·회피거리UP 처럼 계열이 없는 한두 곡은 검색창이 맡습니다. */
const BD_WF_AMMO = [
  ['통상탄', /^통상탄/], ['관통탄', /^관통/],
  /* «산탄» 은 화염산탄처럼 앞에 속성이 붙지만, 확산탄과 수냉확산탄의 «…산탄» 과는
     갈라야 합니다 — 앞 글자가 '확' 이면 확산탄 계열입니다. */
  ['산탄', /(^|[^확])산탄/], ['철갑유탄', /철갑유탄/], ['확산탄', /확산탄/],
  ['참렬탄', /^참렬/], ['속성탄', /^(화염|수냉|전격|빙결|멸룡)탄/], ['상태이상탄', /^(독|마비|수면)탄/],
];
const BD_WFILTER = {
  'insect-glaive': [['비상형'], ['공투형'], ['가루형'], ['절단'], ['타격']],
  'light-gun': BD_WF_AMMO,
  'heavy-gun': [...BD_WF_AMMO, ['용격탄', /용격탄/]],
  bow: [['Lv4 연사'], ['Lv4 관통'], ['Lv4 확산'], ['독병'], ['마비병'], ['수면병'], ['폭파병']],
  gunlance: [['일반형'], ['방사형'], ['확산형']],
  'switch-axe': [['강격병'], ['멸기병'], ['강속성병'], ['독병'], ['마비병'], ['멸룡병']],
  'charge-blade': [['유탄병'], ['강속성병']],
  'hunting-horn': [
    /* ^ 앵커가 없으면 «불속성 공격력UP» 이 공격력UP 으로도 걸립니다. */
    ['공격력UP', /^공격력UP/], ['회심률UP', /^회심률UP/], ['속성치UP', /^속성치UP/],
    ['속성 공격력UP', /^(불|물|번개|얼음|용)속성 공격력UP/], ['SP게이지 가속', /^SP게이지 가속/],
    ['고주파 충격파', /^고주파 충격파/], ['방어력UP'], ['청각 보호', /^청각 보호/],
    ['무효·내성', /무효|내성/],
  ],
};
let bdGearWf = null;   // 걸려 있는 칩([이름, 정규식?] 그대로). 창을 열 때마다 풉니다.
const bdWfTest = ([n, re], e) => (re ? re.test(e) : e === n || e.startsWith(n + ' '));

function bdWfChips() {
  const el = $('#bd-wf');
  const list = (bdPick && bdPick.kind === 'gear' && bdPick.target === 'weapon'
    && BD_WFILTER[bdState.builds[bdPick.bi].wt]) || [];
  el.hidden = !list.length;
  el.innerHTML = list.map(([n]) => {
    const on = bdGearWf && bdGearWf[0] === n;
    return `<button type="button" class="bd-wfc${on ? ' on' : ''}" data-wf="${esc(n)}" aria-pressed="${on}">${esc(n)}</button>`;
  }).join('');
}

function bdOpenGear(bi, target) {
  bdPick = { kind: 'gear', bi, target };
  const b = bdState.builds[bi];
  const isW = target === 'weapon';
  const type = BUILD.weaponTypes.find(t => t.k === b.wt);
  const head = isW
    ? `<img src="assets/part/${esc(b.wt)}.png" width="24" height="24" alt="">무기 · ${esc(type.n)}`
    : `<img src="assets/part/${esc(target)}.png" width="24" height="24" alt="">${esc(BD_PARTS().find(p => p.k === target).n)}`;
  bdOpen(head, '', true, { sk: true });
  bdGearWf = null;
  bdWfChips();
  bdSkBtn();
  bdFillGear('');
}

function bdFillGear(q) {
  const { bi, target } = bdPick;
  const b = bdState.builds[bi];
  const isW = target === 'weapon';
  const norm = s => String(s).toLowerCase().replace(/\s+/g, '');
  const needle = norm(q);
  const chosen = isW ? b.w : b[target];

  const list = bdListSets(isW && b.wt).filter(s => (isW ? s.weapons.some(w => w.t === b.wt) : s.pieces[target]));
  const rows = list.filter(s => {
    const item = isW ? s.weapons.find(w => w.t === b.wt) : s.pieces[target];
    /* 상세 필터 칩(벌레 타입·탄 종류 등)이 걸려 있으면 부가정보가 맞는 무기만 남깁니다. */
    if (isW && bdGearWf && !(item.x || []).some(e => bdWfTest(bdGearWf, e))) return false;
    if (!needle) return true;
    const sk = (isW ? bdWSkills(s, item) : item.skills).map(x => x.s).join('');
    /* 무기는 부가정보(벌레·탄·화살·병·포격·연주)로도 좁힐 수 있습니다 —
       «절단» «관통» 처럼 종류로 찾는 일이 잦습니다. */
    const extra = isW && item.x ? item.x.join('') : '';
    return norm(s.name + item.name + sk + extra).includes(needle);
  });

  /* 그룹이 바뀌는 자리에 머리글을 끼웁니다. 목록이 85줄이라 어디서 이벤트·기타
     소재가 시작되는지 보이지 않으면 찾기 어렵습니다.
     아이콘 격자에는 넣지 않습니다 — 머리글이 줄을 끊으면 한 화면에 들어가는 수가
     줄어, 아이콘만 훑겠다는 목적과 어긋납니다. */
  const GNAME = ['몬스터 소재', '이벤트 소재', '기본 소재'];
  let lastG = -1;

  /* 검색어가 스킬 이름이면 맨 위에 스킬 사전으로 가는 줄(같은 이름 먼저, 둘까지). */
  const dict = needle ? bdDictNames().filter(n => bdDictNorm(n).includes(needle))
    .sort((x, y) => (bdDictNorm(y) === needle) - (bdDictNorm(x) === needle) || x.length - y.length).slice(0, 2) : [];
  $('#bd-modal-body').innerHTML = dict.map(n => `<button type="button" class="bd-dict-go" data-sd="${esc(n)}">
      <b>스킬 사전</b><span>${esc(n)}</span><i>레벨별 설명 · 얻는 곳 보기 ›</i></button>`).join('') +
    `<div class="bd-list${bdGearSk ? '' : ' grid'}">
      <button class="bd-lr clear" data-v="">선택 해제</button>
      ${rows.map(s => {
        const head = bdGearSk && s.g !== lastG ? `<p class="bd-gh">${esc(GNAME[s.g] || '기타')}</p>` : '';
        lastG = s.g;
        return head + (bdGearSk ? bdGearRow : bdGearCell)(s, b, target, isW, chosen);
      }).join('')}
    </div>`;
  $('#bd-modal-count').textContent = `${rows.length}종`;
}

/* 스킬 끔 — 몬스터 아이콘만 깔고 나머지는 title 로 미룹니다. 한 줄에 몇 개가
   들어갈지는 CSS 가 화면 너비를 보고 정합니다(auto-fill). */
function bdGearCell(s, b, target, isW, chosen) {
  const item = isW ? s.weapons.find(w => w.t === b.wt) : s.pieces[target];
  const sk = (isW ? bdWSkills(s, item) : item.skills).map(x => `${x.s} ${x.lv}`).join(', ');
  const tip = [s.name, item.name, sk, isW && item.x ? item.x.join(' · ') : '',
    !isW && item.slot ? `표류석 ${item.slot}칸` : ''].filter(Boolean).join(' · ');
  return `<button class="bd-lr cell${s.key === chosen ? ' on' : ''}" data-v="${esc(s.key)}"
    title="${esc(tip)}" aria-label="${esc(isW ? bdSetLabel(s, b.wt) : s.name)}">${bdMon(s.key)}</button>`;
}

function bdGearRow(s, b, target, isW, chosen) {
  return ((() => {
        const item = isW ? s.weapons.find(w => w.t === b.wt) : s.pieces[target];
        const sk = isW ? bdWSkills(s, item) : item.skills;
        const label = isW ? bdSetLabel(s, b.wt) : s.name;
        /* 목록 요약줄도 카드와 같은 공식 아이콘을 씁니다. «공격 1463 · 불 1420» 처럼
           글자로 적으면 줄이 길어져 무기 이름이 잘립니다. */
        const meta = isW
          ? [item.atk ? BD_SI.atk + item.atk : '',
             item.e && BD_EI[item.e] ? bdIco(`assets/element/${BD_EI[item.e]}.png`) + (item.ele ?? '') : '',
             item.crit != null ? BD_SI.crit + (item.crit > 0 ? '+' : '') + item.crit + '%' : '',
            ].filter(Boolean).join(' ')
          : '';
        /* 방어구는 표류석 슬롯을 줄 오른쪽 끝에 육각형으로 보여 줍니다.
           «◇ 2» 를 설명줄에 섞어 두면 슬롯 수가 몇 갠지 훑어보기 어렵습니다. */
        const slots = !isW && item.slot
          ? `<span class="bd-rs" title="표류석 슬롯 ${item.slot}칸">${'<i></i>'.repeat(item.slot)}</span>`
          : '';
        return `<button class="bd-lr gear${s.key === chosen ? ' on' : ''}" data-v="${esc(s.key)}">
          ${bdMon(s.key)}
          <span class="bd-lt">
            <b>${esc(label)}</b>
            <i>${esc(label === s.name ? item.name : s.name)}${meta ? ' <span class="bd-lm">' + meta + '</span>' : ''}</i>
            <span class="bd-ls">${sk.map(x => `<em>${esc(x.s)}<b>${x.lv}</b></em>`).join('')}</span>
            ${isW && item.x ? `<span class="bd-lx">${item.x.map(t => `<i>${esc(t)}</i>`).join('')}</span>` : ''}
          </span>
          ${slots}
        </button>`;
  })());
}

/* 표류석 — 색상이 아니라 스킬을 직접 고릅니다. 표류석 하나가 주는 스킬 레벨은
   항상 1이라 레벨 선택이 없습니다. 색상은 고른 스킬이 속한 그룹으로 정해집니다. */
function bdOpenStone(bi, part, slot) {
  const cur = (bdState.builds[bi].ds[part] || [])[slot] || null;
  bdPick = { kind: 'ds', bi, part, slot };
  const partName = BD_PARTS().find(p => p.k === part).n;
  bdOpen(`<img src="assets/part/${esc(part)}.png" width="24" height="24" alt="">${esc(partName)} 표류석 ${slot + 1}번`,
    '', true, { clear: !!cur, placeholder: '스킬 검색' });
  bdFillStone('');
}

function bdFillStone(q) {
  const { bi, part, slot } = bdPick;
  const cur = (bdState.builds[bi].ds[part] || [])[slot] || null;
  const norm = s => String(s).toLowerCase().replace(/[\s　]+/g, '');
  const needle = norm(q);

  let n = 0;
  const html = bdStones().map(g => {
    const hits = g.skills.filter(sk => !needle || norm(sk.name).includes(needle));
    if (!hits.length) return '';
    n += hits.length;
    return `<p class="bd-sgl" style="--c:${g.color}">표류석【${esc(g.group)}】</p>
      <div class="bd-skgrid">${hits.map(sk => {
        const on = cur && cur.s === sk.name && cur.c === g.group;
        return `<button class="bd-sk${on ? ' on' : ''}" data-color="${esc(g.group)}" data-skill="${esc(sk.name)}"
          title="${esc(g.group)} · ${esc(sk.rate)}">${esc(sk.name)}</button>`;
      }).join('')}</div>`;
  }).join('');

  $('#bd-modal-body').innerHTML = html || '<p class="bd-empty">일치하는 스킬이 없습니다.</p>';
  $('#bd-modal-count').textContent = `${n}종`;
}

/* ── 이벤트 ────────────────────────────────────────────────────── */
$('#bd-cards').addEventListener('toggle', e => {
  const details = e.target;
  if (!details.isConnected || !details.matches('[data-shell-details]')) return;
  const b = bdState.builds[+details.dataset.shellDetails];
  if (b && b.shellDetailsOpen !== details.open) { b.shellDetailsOpen = details.open; bdSave(); }
}, true);
$('#bd-cards').addEventListener('click', e => {
  const t = e.target;
  const shell = t.closest('[data-shell]');
  if (shell) {
    const [bi, mode] = shell.dataset.shell.split(':'), b = bdState.builds[+bi];
    if (b && bdShellStats(b) && Object.hasOwn(BD_SHELL_MODES, mode)) {
      b.shellDetailsOpen = shell.closest('.bd-shell').querySelector('details').open;
      b.shellMode = mode; bdSave(); bdRender();
    }
    return;
  }
  const pick = t.closest('[data-pick]');
  if (pick) { const [bi, target] = pick.dataset.pick.split(':'); return bdOpenGear(+bi, target); }
  const wt = t.closest('[data-wt]');
  if (wt) return bdOpenType(+wt.dataset.wt);
  const st = t.closest('[data-style]');
  if (st) return bdOpenStyle(+st.dataset.style);
  const param = t.closest('[data-param]');
  if (param) { const [bi, slot] = param.dataset.param.split(':').map(Number); return bdOpenParam(bi, slot); }
  const ds = t.closest('[data-ds]');
  if (ds) { const [bi, part, slot] = ds.dataset.ds.split(':'); return bdOpenStone(+bi, part, +slot); }

  const del = t.closest('[data-del]');
  if (del) {
    if (bdState.builds.length === 1) bdState.builds = [bdNewBuild()];
    else bdState.builds.splice(+del.dataset.del, 1);
    bdSave(); bdRender(); return toast('빌드를 지웠습니다');
  }
  const cp = t.closest('[data-copy]');
  if (cp) {
    if (bdState.builds.length >= BD_MAX) return toast(`빌드는 ${BD_MAX}개까지입니다`);
    const src = bdState.builds[+cp.dataset.copy];
    bdState.builds.splice(+cp.dataset.copy + 1, 0, JSON.parse(JSON.stringify({ ...src, n: '' })));
    bdSave(); bdRender(); return toast('복제했습니다');
  }
  const rec = t.closest('[data-rec]');
  if (rec) return bdOpenRecommend(+rec.dataset.rec);
  const bulk = t.closest('[data-bulk]');
  if (bulk) return bdOpenBulk(+bulk.dataset.bulk);
  const lk = t.closest('[data-link]');
  if (lk) return bdCopyLink(bdShareURL(bdState.builds[+lk.dataset.link]));
  const kk = t.closest('[data-kakao]');
  if (kk) return bdKakao(bdState.builds[+kk.dataset.kakao]);
  const sh = t.closest('[data-shot]');
  if (sh) return bdShot(+sh.dataset.shot, sh);
  const sk = t.closest('[data-sk]');
  if (sk) return bdOpenSkill(sk.dataset.sk, +sk.dataset.sklv);
});

/* 추천빌드 미리보기도 같은 합계 줄(bdTotalRow)을 씁니다 — 그 안에서도 눌리게 합니다.
   미리보기는 제 dialog 안에 있어 스킬 창이 그 위에 겹쳐 열립니다. */
$('#rc-view-gear')?.addEventListener('click', e => {
  const sk = e.target.closest('[data-sk]');
  if (sk) bdOpenSkill(sk.dataset.sk, +sk.dataset.sklv);
});

$('#bd-cards').addEventListener('change', e => {
  for (const [field,prop] of [['scoreAmmo','ammoSlot'],['scoreSns','snsMode']]) if (e.target.dataset[field] !== undefined) {
    const b=bdState.builds[+e.target.dataset[field]];
    if (!b) return;
    if (prop==='ammoSlot') {
      if (/^\d+$/.test(e.target.value) && bdWeaponOf(b)?.x?.[+e.target.value]) b.ammoSlot=+e.target.value;
      else delete b.ammoSlot;
    } else b.snsMode=e.target.value==='fallbash' ? 'fallbash' : 'guard';
    bdSave(); bdRender(); return;
  }
  const style20 = e.target.closest('[data-style20]');
  if (style20) {
    const b = bdState.builds[+style20.dataset.style20];
    // Lv20 적용을 끄면 스타일도 기본으로 돌아간다 (스타일 선택은 Lv20 기준).
    if (b && bdStyleInfo(b).available) { b.style20 = style20.checked; if (!b.style20) b.st = 0; bdSave(); bdRender(); }
    return;
  }
  const bow = e.target.closest('[data-bow-eff]');
  if (bow) {
    const b = bdState.builds[+bow.dataset.bowEff];
    if (b) { b.bowEfficiency = bow.checked; bdSave(); bdRender(); }
    return;
  }
  const c = e.target.closest('[data-cond]');
  if (!c) return;
  const [bi, sk] = c.dataset.cond.split(/:(.+)/);
  const b = bdState.builds[+bi];
  b.cond = b.cond || {};
  if (c.checked) b.cond[sk] = true; else delete b.cond[sk];
  bdSave(); bdRender();
});

$('#bd-cards').addEventListener('input', e => {
  const el = e.target.closest('[data-name]');
  if (!el) return;
  bdState.builds[+el.dataset.name].n = el.value;
  bdSave();
});

/* 모달 내부 선택 */
$('#bd-modal-body').addEventListener('click', e => {
  if (bdDlg().dataset.owner !== 'build') return;      // 리더보드가 연 모달이면 record.js 담당
  /* 스킬 사전 칩·장비 고르기의 사전 줄. 칩이 표류석 칸과 같은 .bd-sk 라 그보다 먼저 받습니다. */
  const sd = e.target.closest('[data-sd]');
  if (sd) return bdOpenDictSkill(sd.dataset.sd);
  if (e.target.closest('[data-shot-share]') && bdShotFile)
    return navigator.share({ files: [bdShotFile], title: bdShotTitle }).catch(err => {
      if (err.name !== 'AbortError') toast('공유를 열지 못했습니다 — 이미지를 길게 눌러 저장하세요');
    });
  const b = bdState.builds[bdPick.bi];
  const go = e.target.closest('[data-build-go]');
  if (go && bdPick.kind === 'list') return bdFocusBuild(+go.dataset.buildGo);

  const param = e.target.closest('[data-param-choice]');
  if (param && bdPick.kind === 'param' && bdStyleInfo(b).active) {
    b.params = bdStyleInfo(b).params.map(p => p?.stat || null);
    const choices = bdStyleInfo(b).profile.parameters[BD_PARAM_LEVELS[bdPick.slot]];
    b.params[bdPick.slot] = choices.some(p => p.stat === param.dataset.paramChoice) ? param.dataset.paramChoice : null;
    bdSave(); bdRender(); return bdDlg().close();
  }

  /* 빌드 목록: ▲▼로 이웃과 자리를 바꿉니다. 창은 열어 둔 채 뒤의 카드도 같이 다시 그립니다. */
  const mv = e.target.closest('[data-move]');
  if (mv) {
    const [i, d] = mv.dataset.move.split(':').map(Number);
    const a = bdState.builds;
    [a[i], a[i + d]] = [a[i + d], a[i]];
    bdSave(); bdRender(); return bdFillList();
  }

  const gi = e.target.closest('.bd-gi');
  if (gi) {
    if (bdPick.kind !== 'wt' || !bdTypeAllowed(b, gi.dataset.v) || b.wt === gi.dataset.v) return;
    b.wt = gi.dataset.v; b.st = 0; delete b.ammoSlot; delete b.snsMode; bdNormalizeParams(b);
    bdSave(); bdRender(); return bdDlg().close();
  }
  /* 일괄선택: 스킬 뱃지 빼기. */
  const rm = e.target.closest('[data-bulk-sk]');
  if (rm) {
    const v = rm.dataset.bulkSk;
    bdBulkSk = v === 'all' ? [] : bdBulkSk.filter((_, i) => i !== +v);
    return bdFillBulk($('#bd-q').value.trim());
  }
  /* 일괄선택: 부위 칸을 누르면 그 세트로 바뀝니다(같은 걸 다시 누르면 해제). */
  const bp = e.target.closest('[data-bulk-pick]');
  if (bp) {
    const [key, part] = bp.dataset.bulkPick.split(':');
    bdBulk[part] = bdBulk[part] === key ? null : key;
    return bdFillBulk($('#bd-q').value.trim());
  }
  const skBtn = e.target.closest('.bd-sk');
  if (skBtn) {
    b.ds[bdPick.part] = b.ds[bdPick.part] || [];
    // 표류석이 주는 스킬 레벨은 항상 1입니다.
    b.ds[bdPick.part][bdPick.slot] = { c: skBtn.dataset.color, s: skBtn.dataset.skill };
    bdSave(); bdRender(); return bdDlg().close();
  }
  const lr = e.target.closest('.bd-lr');
  if (!lr) return;
  if (bdPick.kind === 'st') {
    if (!bdStyleInfo(b).stylePick) return;
    b.st = +lr.dataset.v; bdSave(); bdRender(); return bdDlg().close();
  }
  if (bdPick.kind === 'gear') {
    const v = lr.dataset.v || null;
    if (bdPick.target === 'weapon') { b.w = v; delete b.ammoSlot; bdNormalizeParams(b); }
    else { b[bdPick.target] = v; b.ds[bdPick.target] = []; }   // 세트가 바뀌면 슬롯 수도 바뀝니다
    bdSave(); bdRender(); return bdDlg().close();
  }
});

$('#bd-q').addEventListener('input', e => {
  if (bdDlg().dataset.owner !== 'build') return;
  const v = e.target.value.trim();
  if (bdPick?.kind === 'gear') bdFillGear(v);
  else if (bdPick?.kind === 'ds') bdFillStone(v);
  else if (bdPick?.kind === 'bulk') bdFillBulk(v);
  else if (bdPick?.kind === 'dict') bdFillDict(v);
});

/* 스킬 이름 자동완성. 검색은 전체 일치라 이름을 다 쳐야 하므로, 치는 동안 후보를 띄웁니다.
   후보는 부분 일치로 찾습니다(«공격» → 불속성 공격 강화…). 고르면 뱃지로 걸립니다.
   이미 건 스킬은 후보에서 빼서, 같은 걸 두 번 고르는 헛손질을 없앱니다.
   목록은 app.js 의 nickAuto 를 그대로 씁니다 — datalist 는 너비도 위치도 브라우저가
   정해 버려 입력칸과 어긋나고, 바로 뜨지도 않습니다(app.js 주석 참고).
   #bd-q 는 다른 모달과 리더보드도 같이 쓰므로 일괄선택일 때만 후보를 냅니다. */
nickAuto('#bd-q', '#bd-q-list', null, {
  list: q => {
    if (bdDlg().dataset.owner !== 'build' || bdPick?.kind !== 'bulk') return [];
    const norm = t => String(t).toLowerCase().replace(/[\s　]+/g, '');
    const needle = norm(q);
    return bdArmorSkills()
      .filter(s => norm(s).includes(needle) && !bdBulkSk.some(x => x.s === s))
      .slice(0, 12);
  },
  pick: v => bdBulkAddSk(v),
});
/* 합산·적용 줄은 #bd-modal-body 바깥의 footer 라 따로 받습니다. */
$('#bd-bulk-foot').addEventListener('click', e => {
  if (!bdBulk) return;
  if (e.target.closest('[data-bulk-toggle]')) {
    bdBulkFold = !bdBulkFold;
    return bdBulkFoot();
  }
  if (e.target.closest('[data-bulk-clear]')) {
    for (const { k } of BD_PARTS()) bdBulk[k] = null;
    return bdFillBulk($('#bd-q').value.trim());
  }
  if (e.target.closest('[data-bulk-apply]')) {
    const bb = bdState.builds[bdPick.bi];
    for (const { k } of BD_PARTS()) {
      if (bb[k] === bdBulk[k]) continue;
      bb[k] = bdBulk[k];
      /* 방어구가 바뀌면 표류석 칸 수도 바뀌므로 그 부위 표류석은 비웁니다. */
      bb.ds[k] = [];
    }
    bdSave(); bdRender(); bdDlg().close();
    toast('방어구를 적용했습니다');
  }
});

$('#bd-gsk').addEventListener('click', () => {
  bdGearSk = !bdGearSk;
  bdSkBtn();
  bdFillGear($('#bd-q').value.trim());
});

/* 무기 상세 필터 칩. 하나만 걸리고, 걸린 칩을 다시 누르면 풀립니다. */
$('#bd-wf').addEventListener('click', e => {
  const c = e.target.closest('[data-wf]');
  if (!c || !bdPick || bdPick.kind !== 'gear') return;
  const hit = (BD_WFILTER[bdState.builds[bdPick.bi].wt] || []).find(([n]) => n === c.dataset.wf);
  bdGearWf = bdGearWf === hit ? null : hit;
  bdWfChips();
  bdFillGear($('#bd-q').value.trim());
});

$('#bd-clear').addEventListener('click', () => {
  const b = bdState.builds[bdPick.bi];
  (b.ds[bdPick.part] = b.ds[bdPick.part] || [])[bdPick.slot] = null;
  bdSave(); bdRender(); bdDlg().close();
});
$('#bd-modal-close').addEventListener('click', () => bdDlg().close());
$('#bd-modal-title').addEventListener('click', e => {
  if (bdDlg().dataset.owner === 'build' && e.target.closest('[data-sd-back]')) bdDictGoBack();
});

$('#bd-add').addEventListener('click', () => {
  if (bdState.builds.length >= BD_MAX) return toast(`빌드는 ${BD_MAX}개까지입니다`);
  /* 새 빌드는 맨 앞에 — 만들자마자 만지는 것이 새 빌드라, 스크롤 없이 바로 보이게. */
  bdState.builds.unshift({ ...bdNewBuild(), wt: bdWeaponFilter || 'shield-sword' });
  bdWeaponFilter = '';
  bdSave(); bdRender();
});
$('#bd-detail').addEventListener('click', () => {
  bdState.detail = !bdState.detail;
  bdSave(); bdRender();
});
$('#bd-list').addEventListener('click', bdOpenList);
$('#bd-dict').addEventListener('click', bdOpenDict);

/* ── 추천 빌드 ─────────────────────────────────────────────────── */
/* 등록은 recommend.js 가 아니라 여기 있습니다. 올릴 대상이 «지금 보고 있는 빌드»라
   빌드 상태를 아는 쪽에서 여는 편이 단순합니다. */
/* 어휘는 recommend.js 의 RC_TIER / RC_SCENE / RC_PARTY 하나만 씁니다. 여기 사본을
   두면 상황을 하나 추가할 때 한쪽만 고쳐, 등록은 되는데 카드에 영문 키가 찍히고
   필터 칩은 안 생기는 상태가 됩니다. 읽는 시점이 창을 여는 때라 로드 순서와 무관합니다. */
let bdRecBi = null;

function bdOpenRecommend(bi) {
  const b = bdState.builds[bi];
  if (!bdWeaponOf(b)) return toast('무기를 고른 뒤에 등록할 수 있습니다');
  bdRecBi = bi;
  const wt = BUILD.weaponTypes.find(t => t.k === b.wt);
  const worn = BD_PARTS().filter(p => bdSet(b[p.k]) && bdSet(b[p.k]).pieces[p.k]).length;
  $('#rc-add-what').innerHTML =
    `<b>${esc((b.n || '').trim() || (wt ? wt.n : '') + ' 빌드')}</b> · ${esc(bdWeaponOf(b).name)}`
    + ` · 방어구 ${worn}부위 · 점수 ${bdStats(b).score}`;
  const pick = (id, opts, multi) => {
    $(id).innerHTML = opts.map(([k, n]) =>
      `<button type="button" class="rc-p" data-pick-val="${k}">${esc(n)}</button>`).join('');
    $(id).dataset.multi = multi ? '1' : '';
  };
  pick('#rc-tier', Object.entries(RC_TIER), false);
  pick('#rc-scene', Object.entries(RC_SCENE), true);
  pick('#rc-party', Object.entries(RC_PARTY), true);
  $('#rc-tier').querySelector('.rc-p').classList.add('on');   // 초보자를 기본으로
  $('#rc-easy').checked = false;
  $('#rc-nick').value = lastNick();
  $('#rc-pw').value = '';
  $('#rc-add-err').hidden = true;
  $('#rc-add').showModal();
}

/* 고른 항목 모으기. 하나만 고르는 칸은 눌린 걸 하나만 남깁니다. */
for (const id of ['#rc-tier', '#rc-scene', '#rc-party']) {
  $(id).addEventListener('click', e => {
    const p = e.target.closest('.rc-p');
    if (!p) return;
    if ($(id).dataset.multi) p.classList.toggle('on');
    else { for (const x of $(id).children) x.classList.toggle('on', x === p); }
  });
}
const bdRecPicked = (id) => [...$(id).querySelectorAll('.rc-p.on')].map(x => x.dataset.pickVal);

/* 닉네임 자동완성. 리더보드 등록창과 같은 것을 씁니다 — app.js 의 nickAuto(). */
nickAuto('#rc-nick', '#rc-nick-list', '#rc-nick-hint');

$('#rc-add-cancel').addEventListener('click', () => $('#rc-add').close());
$('#rc-add-form').addEventListener('submit', async e => {
  e.preventDefault();
  const err = $('#rc-add-err');
  err.hidden = true;
  const b = bdState.builds[bdRecBi];
  const tier = bdRecPicked('#rc-tier')[0];
  const scenes = bdRecPicked('#rc-scene');
  const party = bdRecPicked('#rc-party');
  /* 다른 등록 폼 셋과 같은 규칙으로 접습니다 — 한 사람이 탭마다 다른 이름으로
     보이지 않도록. */
  const nick = $('#rc-nick').value.trim().replace(/\s+/g, ' ');
  const pw = $('#rc-pw').value;
  const fail = !nick ? '닉네임을 입력해 주세요.'
    : !tier ? '초보자인지 숙련자인지 골라 주세요.'
    : !scenes.length ? '어디에서 쓰는 빌드인지 하나 이상 골라 주세요.'
    : !party.length ? '개인전인지 파티사냥인지 골라 주세요.'
    : pw.length < PW_MIN ? `비밀번호는 ${PW_MIN}자 이상이어야 합니다.` : null;
  if (fail) { err.textContent = fail; err.hidden = false; return; }

  const wt = BUILD.weaponTypes.find(t => t.k === b.wt);
  /* 나머지 등록·삭제 폼과 같이 잠급니다. 없으면 모바일에서 두 번 눌렸을 때
     똑같은 추천빌드가 두 개 생깁니다(서버에 unique 제약이 없습니다). */
  const submit = $('#rc-add-submit');
  submit.disabled = true;
  try {
    const r = await rest('rpc/add_recommended_build', {
      method: 'POST',
      body: JSON.stringify({
        p_nickname: nick, p_title: (b.n || '').trim() || null,
        p_build: bdShareParam(b), p_weapon: b.wt,
        p_tier: tier, p_scenes: scenes, p_party: party,
        p_easy_farm: $('#rc-easy').checked, p_password: pw,
      }),
    });
    /* 서버가 왜 거절했는지를 그대로 들고 옵니다. «잠시 뒤 다시» 로 뭉뚱그리면
       길이 제한처럼 다시 시도해도 소용없는 실패를 알아볼 길이 없습니다. */
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || `HTTP ${r.status}`);
    saveNick(nick);
    $('#rc-add').close();
    toast('추천 빌드로 등록했습니다');
    /* 다음에 추천빌드 탭을 열 때 새로 받도록 표시만 해 둡니다. */
    if (typeof rcLoaded !== 'undefined') rcLoaded = false;
  } catch (e2) {
    err.textContent = '등록하지 못했습니다 — ' + e2.message;
    err.hidden = false;
  } finally {
    submit.disabled = false;
  }
});

/* 추천빌드 탭에서 «가져오기» 를 누르면 부릅니다. 남의 빌드가 내 것을 덮으면 안 되므로
   덮어쓰지 않고 새 카드로 얹습니다. */
/* 공유 문자열을 빌드 객체로 풉니다. 상태를 건드리지 않아 추천빌드 카드의
   미리보기처럼 «읽기만» 하는 곳에서도 쓸 수 있습니다. 못 읽으면 null. */
function bdParse(param, title) {
  const kv = {};
  /* 퍼센트 인코딩이 깨진 문자열이면 decodeURIComponent 가 던집니다. DB 는 길이만 보고
     받아 주므로 그런 행이 하나만 있어도 추천빌드 목록이 통째로 안 그려지고, 카드가
     없으니 삭제 버튼에도 닿지 못합니다. «못 읽으면 null» 이 이 함수의 계약입니다. */
  let raw;
  try { raw = decodeURIComponent(param || ''); } catch { return null; }
  for (const part of raw.split(',')) {
    const i = part.indexOf('=');
    if (i > 0) kv[part.slice(0, i)] = part.slice(i + 1);
  }
  if (!kv.wt || !BUILD.weaponTypes.some(t => t.k === kv.wt)) return null;

  const b = bdNewBuild();
  b.n = String(title || '').slice(0, 24);
  b.wt = kv.wt;
  if (bdSet(kv.w)) b.w = kv.w;
  b.st = Math.max(0, Math.min(bdStylesOf(b.wt).length, parseInt(kv.st, 10) || 0));
  b.shellMode = Object.hasOwn(BD_SHELL_MODES, kv.gm) ? kv.gm : null;
  b.bowEfficiency = kv.bf === '1';
  b.style20 = kv.se === '1';
  b.params = String(kv.sp || '').split(';').slice(0, 3);
  bdNormalizeParams(b);
  if (['light-gun','heavy-gun'].includes(b.wt) && /^\d+$/.test(kv.as || '')
    && bdWeaponOf(b)?.x?.[+kv.as]) b.ammoSlot = +kv.as;
  if (b.wt === 'shield-sword' && !b.st && kv.sns === 'fallbash') b.snsMode = 'fallbash';
  for (const { k } of BUILD.parts) if (bdSet(kv[k]) && bdSet(kv[k]).pieces[k]) b[k] = kv[k];
  /* 방어구를 먼저 채운 뒤에 표류석을 끼웁니다. 칸 수가 방어구에 달려 있습니다. */
  for (const e of String(kv.ds || '').split(';')) {
    const [part, i, color, skill] = e.split('|');
    if (!Array.isArray(b.ds[part]) || !(+i >= 0)) continue;
    const g = bdStones().find(x => x.code === color) || bdStones().find(x => x.group === color);
    const pick = g && (g.skills.find(x => x.code === skill) || g.skills.find(x => x.name === skill));
    if (g && pick) b.ds[part][+i] = { c: g.group, s: pick.name };
  }
  for (const nm of String(kv.c || '').split(';')) if (nm) b.cond[nm] = true;
  return b;
}

/* 추천빌드 탭에서 «가져오기» 를 누르면 부릅니다. 남의 빌드가 내 것을 덮으면 안 되므로
   덮어쓰지 않고 새 카드로 얹습니다. */
function bdAdopt(param, title) {
  /* 빌드 탭을 이번에 한 번도 안 열었으면 bdState 는 아직 저장값을 읽지 않은
     «빈 빌드 하나» 입니다. 그 위에 얹고 저장하면 저장해 둔 내 빌드가 전부 지워집니다.
     drawBuild() 가 첫 호출에서 저장값을 읽으므로 먼저 부릅니다(두 번째부터는 그리기만). */
  drawBuild();
  const b = bdParse(param, title);
  /* 실패 이유는 여기서 다 알립니다. 호출부가 false 하나만 보고 «읽지 못했습니다» 로
     뭉뚱그리면, 개수가 꽉 찬 것뿐인데 빌드가 깨진 줄로 읽습니다. */
  if (!b) return toast('빌드를 읽지 못했습니다'), false;
  if (bdState.builds.length >= BD_MAX) return toast(`빌드는 ${BD_MAX}개까지입니다`), false;
  bdState.builds.unshift(b);
  bdWeaponFilter = '';
  bdSave(); bdRender();
  return true;
}

/* ── 미리보기 ───────────────────────────────────────────────────── */
/* 추천빌드 카드에 얹는 «장비 여섯 칸». 무기 + 방어구 5부위를 아이콘으로만 보여 줍니다.
   빈 칸도 자리를 남겨야 몇 부위를 갖췄는지 한눈에 보입니다. */
function bdIconRow(b) {
  const cells = [];
  const ws = bdSet(b.w);
  cells.push(ws
    ? `<span class="bd-ic6" title="${esc(bdWeaponOf(b) ? bdWeaponOf(b).name : ws.name)}">${bdMon(ws.key)}</span>`
    : '<span class="bd-ic6 empty"></span>');
  for (const { k, n } of BD_PARTS()) {
    const s = bdSet(b[k]);
    const piece = s && s.pieces[k];
    cells.push(piece
      ? `<span class="bd-ic6" title="${esc(n + ' · ' + piece.name)}">${bdMon(s.key)}</span>`
      : `<span class="bd-ic6 empty" title="${esc(n)} 없음"></span>`);
  }
  return `<div class="bd-row6">${cells.join('')}</div>`;
}

/* 합산 스킬 칩. 카드에서는 몇 개만 보여 주고 나머지는 «+N» 으로 접습니다. */
function bdChipRow(b, max = 8) {
  const all = bdTotals(b);
  if (!all.length) return '';
  const head = all.slice(0, max);
  const rest = all.length - head.length;
  return `<div class="bd-chips6">`
    + head.map(([n, lv]) => `<span class="chip">${esc(n)}<b>${lv}</b></span>`).join('')
    + (rest > 0 ? `<span class="chip rest" title="스킬 ${rest}종 더">+${rest}</span>` : '')
    + '</div>';
}

/* 빌드에 낀 표류석을 부위 순서대로 모읍니다. part 를 주면 그 부위만 봅니다.
   여러 곳에서 같은 규칙으로 훑어야 해서(카톡 카드·카드 줄·뱃지·미리보기) 한 곳에
   둡니다. 슬롯 수를 넘겨 남아 있는 옛 값은 버립니다. */
function bdStoneList(b, part) {
  const out = [];
  for (const { k, n } of BD_PARTS()) {
    if (part && k !== part) continue;
    (b.ds[k] || []).slice(0, bdSlotCount(b, k)).forEach(d => { if (d && d.s) out.push({ ...d, part: n }); });
  }
  return out;
}

/* 표류석 알약 하나. 육각형은 카드의 슬롯(.bd-dot)과 같은 모양이라 스킬 칩과
   섞여 있어도 «이건 표류석» 이 바로 읽힙니다. 색은 표류연성 탭과 같은 색을 씁니다
   — 같은 돌이 두 탭에서 다른 색이면 안 됩니다. */
function bdStoneChip(d) {
  const g = bdStones().find(x => x.group === d.c);
  const t = esc(`${d.part ? d.part + ' · ' : ''}표류석【${d.c}】`);
  return `<span class="chip stone"${g ? ` style="--c:${g.color}"` : ''} title="${t}">${esc(d.s)}</span>`;
}

/* 빌드 하나의 표류석을 모아 한 줄로. 합산 스킬 칩만 보면 그 레벨이 방어구에서
   왔는지 표류석에서 왔는지 알 수 없습니다. */
function bdStoneChips(b) {
  const list = bdStoneList(b);
  return list.length ? `<div class="bd-chips6 bd-stones">${list.map(bdStoneChip).join('')}</div>` : '';
}

/* 미리보기 모달 본문. 편집할 수 없는 읽기 전용이라 카드 렌더러를 재사용하지 않고
   따로 그립니다 — 카드 쪽은 인덱스와 이벤트가 얽혀 있습니다. */
function bdPreviewHtml(b) {
  const w = bdWeaponOf(b);
  const wt = BUILD.weaponTypes.find(t => t.k === b.wt);
  const style = bdStylesOf(b.wt)[b.st - 1];
  const line = (icon, name, sub, skills, dots) => `<li class="bd-pv">
      ${icon}
      <span class="bd-lt">
        <b>${esc(name)}</b>
        <i>${esc(sub)}</i>
        <span class="bd-ls">${(skills || []).map(x => `<em>${esc(x.s)}<b>${x.lv}</b></em>`).join('')}</span>
      </span>
      ${dots || ''}
    </li>`;

  const ws = bdSet(b.w);
  const rows = [ws
    ? line(bdMon(ws.key), w ? w.name : ws.name,
        [wt && wt.n, style ? `스타일 ${style}` : ''].filter(Boolean).join(' · '), bdBuildWSkills(b))
    : `<li class="bd-pv empty">무기 없음</li>`];

  for (const { k, n } of BD_PARTS()) {
    const s = bdSet(b[k]);
    const piece = s && s.pieces[k];
    if (!piece) { rows.push(`<li class="bd-pv empty">${esc(n)} 없음</li>`); continue; }
    const stones = bdStoneList(b, k);
    rows.push(line(bdMon(s.key), s.name, `${n} · ${piece.name}`, piece.skills,
      stones.length ? `<span class="bd-pvs">${stones.map(bdStoneChip).join('')}</span>` : ''));
  }
  return `<ul class="bd-pvl">${rows.join('')}</ul>
    <div class="bd-sum bd-pvsum">
      ${bdTotals(b).map(([n, lv]) => bdTotalRow(n, lv)).join('')}
      ${bdStatBar(b)}
    </div>`;
}

/* ── 시작 ──────────────────────────────────────────────────────── */
let bdDrawn = false;
function drawBuild() {
  if (typeof BUILD === 'undefined') return;
  if (!bdDrawn) {
    bdDrawn = true;
    let hasSaved = false;
    try {
      const saved = JSON.parse(localStorage.getItem(BD_KEY) || 'null');
      if (saved && Array.isArray(saved.builds) && saved.builds.length) {
        bdState = { detail: !!saved.detail, builds: saved.builds.map(x => ({ ...bdNewBuild(), ...x, ds: { ...bdNewBuild().ds, ...(x.ds || {}) }, cond: { ...(x.cond || {}) } })) };
        bdState.builds.forEach(bdNormalizeParams);
        hasSaved = true;
      }
    } catch (e) { /* 저장값이 깨졌으면 기본값으로 */ }

    /* 공유 링크는 저장해 둔 내 빌드 «맨 앞에» 새 카드로 얹습니다 — 링크를 연 목적이
       그 빌드를 보는 것이라, 저장 빌드가 많을 때 뒤에 얹으면 스크롤 밖이라 안 보입니다.
       예전에는 링크의 빌드 하나로 상태를 갈아끼웠는데, 그 뒤 아무 편집이든 저장되는
       순간 원래 빌드가 전부 지워졌습니다. 링크 카드는 여기서 저장하지 않습니다 — 리더보드의
       «빌드 보기» 처럼 구경만 하는 링크가 저장 목록에 쌓이면 안 되고, 편집을
       시작하면 그 편집의 bdSave 가 이 카드도 함께 저장합니다.
       링크 값은 한 번 쓰고 주소에서 지워, 그 자리에서 새로고침해도 같은 카드가
       거듭 늘지 않게 합니다.
       URLSearchParams 를 안 쓰는 이유: 그쪽 디코딩과 bdParse 의 디코딩이 겹치면
       두 번 풀립니다. 날 문자열을 그대로 넘겨 bdParse 한 곳에서만 풉니다.
       '+' 만 %20 으로 돌려놓습니다 — app.js 의 showTab() 이 searchParams 를 만지며
       쿼리를 폼 인코딩으로 다시 쓰기 때문에, 여기 도달한 '+' 는 언제나 공백입니다
       (진짜 '+' 는 bdEscape 가 %2B 로 내보내고 폼 인코딩도 그대로 둡니다). */
    const q = (/[?&]build=([^&]*)/.exec(location.search) || [])[1];
    if (q) {
      const b = bdParse(q.replace(/\+/g, '%20'));
      if (!b) toast('빌드를 읽지 못했습니다');
      else if (hasSaved && bdState.builds.length >= BD_MAX) toast(`빌드는 ${BD_MAX}개까지입니다`);
      else if (hasSaved) bdState.builds.unshift(b);
      /* 저장된 게 없으면 기본으로 깔린 빈 카드를 링크 카드로 갈음합니다. */
      else bdState = { builds: [b], detail: false };
      const url = new URL(location);
      url.searchParams.delete('build');
      history.replaceState(null, '', url);
    }
  }
  bdRender();
}

/* app.js 가 showTab() 을 이미 호출한 뒤에 이 파일이 로드되므로,
   첫 화면이 빌드 탭이면 여기서 한 번 그려줍니다. */
if (!$('#panel-build').hidden) drawBuild();
