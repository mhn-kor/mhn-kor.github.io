/* 빌드 탭 무기 스킬 회귀 테스트 — 의존성 없이 `node tools/build-test.js`.

   무기 스킬은 소재 공통(weaponSkills)이 원칙이지만, 종류마다 다른 소재가 있습니다
   (바젤기우스·이블조·라잔·티가렉스 아종·이스터25·동계 축제25). 그런 무기는 자기
   스킬을 weapons[].sk 로 들고 옵니다. 예전에는 공통 자리에 «무기 종류에 따라 다름»
   이라는 자리표시자가 들어가, 무기를 골라도 그 문구가 스킬 합계에 섞였습니다.
   build-data.js 를 다시 만들었거나 build.js 의 bdWSkills 를 손댔다면 돌려보세요. */
const fs = require('fs'), vm = require('vm'), path = require('path');
const assert = require('assert');

const root = path.join(__dirname, '..');

/* 화면이 없으므로 요소를 흉내만 냅니다. 선택자마다 «같은» 껍데기를 돌려줘야
   bdOpen 이 써 넣은 제목·본문을 되읽어 검사할 수 있습니다. */
const els = {};
const handlers = {};
const $stub = sel => (els[sel] = els[sel]
  || { hidden: true, dataset: {}, addEventListener(type, fn) { handlers[sel + ':' + type] = fn; }, showModal() {}, close() {} });

const ctx = {
  console,
  /* hidden 을 참으로 두면 build.js 가 스스로 그리지 않아 계산 함수만 꺼내 쓸 수 있습니다. */
  $: $stub,
  /* 공유 링크 길이를 배포 주소 기준으로 재야 해서 og:url 만 진짜 값을 돌려줍니다. */
  document: { querySelector: sel => (/og:url/.test(sel) ? { content: 'https://mhn-kor.github.io/' } : null) },
  /* app.js 것. 그리는 함수(bdTotalRow 등)를 부르려면 있어야 합니다 — 여기서는 표시가 아니라
     «무엇이 들어갔는가» 만 보므로 최소한만 바꿉니다. */
  esc: s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
  nickAuto() {},                    // record.js 것. 화면이 없으니 빈 껍데기면 됩니다.
  closeOnBackdrop() {},             // app.js 것. 위와 같은 이유로 껍데기입니다.
  localStorage: { getItem: () => null, setItem() {} },
};
vm.createContext(ctx);
/* 표류석은 smelt-data.js 에서 옵니다 — 공유 링크 길이의 대부분이 표류석입니다.
   skill-desc.js 도 실어야 브라우저와 같은 조건이 됩니다. 빼면 SKILLDESC 가 없어서
   bdSkillDesc 가 늘 표류연성 쪽으로 떨어지고, 진짜로 빠진 스킬이 무엇인지 가려집니다. */
for (const f of ['smelt-data.js', 'skill-desc.js', 'skill-desc-overrides.js', 'build-data.js', 'build-styles.js', 'build-style-data.js', 'build.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
}
/* const 선언은 컨텍스트 객체에 얹히지 않아 이름으로 꺼내야 합니다. */
const [SMELT, BUILD, bdWSkills, bdTotals, bdNewBuild, bdBulkRows, bdArmorSkills,
  bdShareParam, bdShareAbs, bdParse, bdStones, bdStoneLevels, bdSkillLevels, bdSkillDesc, bdTotalRow, bdOpenSkill, BD_KAKAO_URL_MAX] =
  ['SMELT', 'BUILD', 'bdWSkills', 'bdTotals', 'bdNewBuild', 'bdBulkRows', 'bdArmorSkills',
    'bdShareParam', 'bdShareAbs', 'bdParse', 'bdStones', 'bdStoneLevels', 'bdSkillLevels', 'bdSkillDesc', 'bdTotalRow', 'bdOpenSkill',
    'BD_KAKAO_URL_MAX'].map(n => vm.runInContext(n, ctx));

let fail = 0;
const check = (label, fn) => {
  try { fn(); } catch (e) { fail++; console.log('✗ ' + label + '\n  ' + e.message); }
};
/* 효과가 계산식의 어느 자리(A·B·C·F…)에 들어가는지 보는 검사는 발동률을 100%로 두고 돌린다.
   발동률 자체는 '조건부 스킬은 켜면 발동률만큼' 검사가 본다. */
const fullRate = fn => () => {
  const rate = vm.runInContext('BD_RATE', ctx), saved = { ...rate };
  for (const k of Object.keys(rate)) delete rate[k];
  vm.runInContext('bdEffectCache.clear()', ctx);
  try { fn(); } finally { Object.assign(rate, saved); vm.runInContext('bdEffectCache.clear()', ctx); }
};

/* 테스트 장비로 실제 스킬 합계·계산·조건 체크 표시를 함께 통과시킨다. */
function calcSkills(skills, weapon = {}, cond = {}) {
  const set = { key: 'calc-test', name: '계산 테스트', pieces: {},
    weaponSkills: skills.map(([s, lv]) => ({ s, lv })),
    weapons: [{ t: 'hammer', atk: 1000, ele: 500, crit: 0, e: '불', ...weapon }] };
  const state = vm.runInContext('bdState', ctx);
  const b = { ...bdNewBuild(), w: set.key, wt: set.weapons[0].t, cond };
  BUILD.sets.push(set); state.builds.push(b); ctx.calcTestBuild = b;
  try {
    return { stats: vm.runInContext('bdStats(calcTestBuild)', ctx),
      html: vm.runInContext('bdCalc(calcTestBuild)', ctx) };
  } finally {
    BUILD.sets.pop(); state.builds.pop(); delete ctx.calcTestBuild;
  }
}

check('파괴왕 3종은 모든 레벨에서 대미지와 조건부 체크에 들어가지 않는다', () => {
  const baseline = calcSkills([]).stats;
  for (const name of ['파괴왕', '파괴왕【특수 스킬】', '파괴왕【꼬리】']) {
    for (const [lv] of bdSkillLevels(name)) {
      const { stats, html } = calcSkills([[name, lv]], {}, { [name]: true });
      assert.strictEqual(stats.score, baseline.score, `${name} Lv${lv}`);
      assert.strictEqual(stats.co.F, 1);
      assert.ok(!stats.conds.some(c => c.sk === name));
      assert.ok(!html.includes(`data-cond=`));
      assert.ok(bdSkillDesc(name, lv), '설명은 유지해야 합니다');
    }
  }
});

check('차지 마스터는 체크한 모으기 공격의 실제 속성만 증가시킨다', fullRate(() => {
  const name = '차지 마스터', rates = [10, 25, 40, 55, 70];
  for (const element of ['불', '물', '번개', '얼음', '용']) for (let lv = 1; lv <= 5; lv++) {
    const off = calcSkills([[name, lv]], { e: element });
    const on = calcSkills([[name, lv]], { e: element }, { [name]: true });
    assert.strictEqual(off.stats.now.ele, 500);
    assert.strictEqual(on.stats.now.ele, Math.round(500 * (1 + rates[lv - 1] / 100)));
    assert.strictEqual(on.stats.now.atk, 1000);
    assert.strictEqual(on.stats.co.F, 1);
    assert.ok(off.stats.conds.some(c => c.sk === name));
    assert.ok(on.html.includes('모으기 공격 기준') && on.html.includes(' checked'));
    assert.ok(!on.html.includes('상태 이상 축적'));
  }
  for (const element of ['독', '마비', '수면', '폭파', null]) {
    const weapon = { e: element, ele: element ? 500 : 0 };
    const baseline = calcSkills([], weapon).stats;
    const { stats, html } = calcSkills([[name, 5]], weapon, { [name]: true });
    assert.strictEqual(stats.score, baseline.score);
    assert.ok(!stats.conds.some(c => c.sk === name));
    assert.ok(!html.includes('data-cond='));
  }
}));

check('유타·향음 강화는 해머·수렵피리만 조건 체크로 계산한다', fullRate(() => {
  const name = '유타·향음 강화', rates = [15, 25, 40, 55, 70];
  for (const type of BUILD.weaponTypes.map(w => w.k)) for (let lv = 1; lv <= 5; lv++) {
    const off = calcSkills([[name, lv]], { t: type });
    const on = calcSkills([[name, lv]], { t: type }, { [name]: true });
    const allowed = ['hammer', 'hunting-horn'].includes(type);
    assert.strictEqual(off.stats.co.F, 1);
    assert.strictEqual(on.stats.co.F, allowed ? 1 + rates[lv - 1] / 100 : 1);
    assert.strictEqual(on.stats.conds.some(c => c.sk === name), allowed);
    assert.strictEqual(on.stats.now.atk, 1000);
    assert.strictEqual(on.stats.now.ele, 500);
    if (allowed) assert.ok(on.html.includes(type === 'hammer' ? '모으기 공격 기준' : '향음 공격 기준'));
    else assert.ok(!on.html.includes('data-cond='));
  }
}));

check('용맹은 첫 포효 조건 체크 시 공격력 정액만 더한다', fullRate(() => {
  const name = '용맹', values = [400, 550, 700, 850, 1000];
  for (const type of BUILD.weaponTypes.map(w => w.k)) for (let lv = 1; lv <= 5; lv++) {
    const off = calcSkills([[name, lv]], { t: type });
    const on = calcSkills([[name, lv]], { t: type }, { [name]: true });
    assert.strictEqual(off.stats.now.atk, 1000);
    const K = type === 'bow' ? 1.25 : 1; // 활 3차지 보정 (2026-10-25)
    assert.strictEqual(off.stats.score, 1500 * K);
    assert.strictEqual(on.stats.now.atk, 1000 + values[lv - 1]);
    assert.strictEqual(on.stats.score, Math.round((1500 + values[lv - 1]) * K));
    assert.strictEqual(on.stats.co.A, values[lv - 1]);
    assert.strictEqual(on.stats.co.B, 1);
    assert.strictEqual(on.stats.co.F, 1);
    assert.strictEqual(on.stats.now.ele, 500);
    assert.ok(off.stats.conds.some(c => c.sk === name));
    assert.ok(on.html.includes('첫 포효 이후') && on.html.includes(' checked'));
    assert.ok(!on.html.includes('특수 게이지'));
  }
  const combined = calcSkills([[name, 3], ['공격', 3], ['공격 활성', 1]], {}, { [name]: true }).stats;
  assert.strictEqual(combined.now.atk, 2035, '(기본 공격력 + 공격 150 + 용맹 700) × 공격 활성 1.1');
  assert.ok(bdSkillDesc(name, 5).includes('특수 게이지'), '스킬 설명은 그대로 유지');
}));

check('회심격은 일반 속성 C에 합산하고 고룡 E만 고정 증가분까지 증폭한다', fullRate(() => {
  const weapon = { t: 'long-sword', atk: 1427, ele: 1532, crit: 50, e: '물' };
  const skills = [['물속성 공격 강화', 5], ['물속성 공격 강화·경지', 1], ['슈퍼회심', 3],
    ['회심격【속성】', 3], ['명룡의 파뢰', 2], ['힘의 해방', 1], ['저스트 교격', 2]];
  const cond = { '힘의 해방': true, '저스트 교격': true };
  const stats = calcSkills(skills, weapon, cond).stats;
  assert.strictEqual(stats.co.C, 1);
  assert.strictEqual(stats.co.R, .5);
  assert.strictEqual(stats.co.D, 700);
  assert.strictEqual(stats.co.E, 1.15);
  assert.strictEqual(stats.now.ele, 3183);
  assert.strictEqual(stats.score, 5975);
  assert.ok(Math.abs(stats.branches.normal - 3993.8) < 1e-9);
  assert.ok(Math.abs(stats.branches.critical - 6824.58) < 1e-9);
  const html = calcSkills(skills, weapon, cond).html;
  assert.ok(html.includes('속성·일반') && html.includes('속성·회심'));
  assert.ok(html.includes('3993.8 × 0.3 + 6824.58 × 0.7 ≈ 5975'));
  const noElder = calcSkills(skills.filter(([s]) => s !== '명룡의 파뢰'), weapon, cond).stats;
  assert.strictEqual(noElder.co.E, 1);
  assert.strictEqual(noElder.now.ele, Math.round(1532 * 1.35 + 700));
  const charged = calcSkills([...skills, ['차지 마스터', 1]], weapon,
    { ...cond, '차지 마스터': true }).stats;
  assert.strictEqual(charged.co.C, 1.1);
  assert.strictEqual(charged.co.R, .5);
  assert.strictEqual(charged.co.E, 1.15);
  assert.strictEqual(charged.now.ele, Math.round((1532 * 1.45 + 700) * 1.15));
}));

check('추가 공격 독·마비는 나우칼 유지율(27·20%)을 곱한 기대값을 상태 이상 보정에 따로 곱한다', () => {
  for (const [name, values, status, rate] of [
    ['추가 공격【독】', [30, 45, 60, 80, 100], '독', 27],
    ['추가 공격【마비】', [50, 75, 100, 130, 160], '마비', 20],
  ]) for (let lv = 1; lv <= 5; lv++) for (const element of [null, '불', '독', '마비']) {
    const weapon = { e: element, ele: element ? 500 : 0 };
    const off = calcSkills([[name, lv]], weapon);
    const on = calcSkills([[name, lv]], weapon, { [name]: true });
    const valid = element === status;
    assert.strictEqual(off.stats.co.F, 1);
    assert.strictEqual(off.stats.co.S, valid ? 1 + values[lv - 1] / 100 * rate / 100 : 1);
    assert.strictEqual(on.stats.score, off.stats.score);
    assert.strictEqual(off.stats.score, Math.round((1000 + (['독','마비'].includes(element) ? 0 : weapon.ele)) * off.stats.co.S));
    assert.ok(!off.stats.conds.some(c => c.sk === name));
    assert.strictEqual(off.html.includes(`${name} +${values[lv - 1]}% × 발동률 ${rate}%`), valid);
  }
});

check('힘 모으기【마비】는 마비 무기에서만 한 판 2회 평균 공격력을 더한다', () => {
  for (const [i, atk] of [75, 200, 315].entries()) for (const e of [null, '독', '마비']) {
    const { stats } = calcSkills([['힘 모으기【마비】', i + 1]], { e, ele: e ? 500 : 0 });
    assert.strictEqual(stats.co.A, e === '마비' ? atk : 0);
    assert.ok(!stats.conds.length, '체크 없이 반영');
  }
});

check('일반·회심 분기는 회심률 0/100 및 역회심에서도 중복 배율 없이 계산한다', () => {
  for (const crit of [-20, 0, 25, 70, 100, 150]) for (const lv of [1, 3, 5]) {
    const ratio = [0, .3, .4, .5, .6, .8][lv], p = Math.max(0, Math.min(100, crit)) / 100;
    const { stats } = calcSkills([['회심격【속성】', lv], ['슈퍼회심', 3], ['물속성 공격 강화', 5]],
      { atk: 1000, ele: 500, e: '물', crit });
    const normal = 2000, critical = (1000 + 500 * (1 + ratio) + 500) * 1.4;
    assert.strictEqual(stats.score, Math.round(crit < 0 ? normal * .95 : normal * (1 - p) + critical * p));
    assert.strictEqual(stats.now.ele, Math.round(500 * (1 + ratio * p) + 500));
  }
});

check('공격 파라미터는 일반 배율 뒤, 공격 활성은 고정 증가분·파라미터 뒤에 적용한다', fullRate(() => {
  const data = vm.runInContext('BD_STYLE_DATA', ctx), state = vm.runInContext('bdState', ctx);
  const set = { key: 'style-order-test', name: '적용 순서 검수', pieces: {},
    weapons: [{ t: 'shield-sword', atk: 1912, ele: 417, crit: 0, e: '독' }],
    weaponSkills: [{ s: '공격', lv: 3 }, { s: '연격', lv: 5 }, { s: '공격 활성', lv: 3 }] };
  BUILD.sets.push(set); data.weapons[set.key + ':shield-sword'] = data.weapons['puke:shield-sword'];
  const b = { ...bdNewBuild(), w: set.key, st: 1, style20: true, params: ['atk', 'atk', 'atk'], cond: { '연격': true } };
  ctx.styleOrderBuild = b; state.builds.push(b);
  try {
    const stats = vm.runInContext('bdStats(styleOrderBuild)', ctx);
    assert.strictEqual(stats.co.P, 300);
    assert.strictEqual(stats.co.B, 1.3);
    assert.strictEqual(stats.co.T, 1.25);
    assert.strictEqual(stats.now.atk, Math.round(((stats.base.atk - 300) * 1.3 + 150 + 300) * 1.25));
    const html = vm.runInContext('bdCalc(styleOrderBuild)', ctx);
    assert.ok(html.includes('+ 300 (파라미터)') && html.includes('× 1.25 (공격 활성)'));
    b.style20 = false;
    const off = vm.runInContext('bdStats(styleOrderBuild)', ctx);
    assert.strictEqual(off.co.P, 0);
    assert.strictEqual(off.now.atk, Math.round((1912 * 1.3 + 150) * 1.25));
  } finally {
    BUILD.sets.pop(); state.builds.pop(); delete data.weapons[set.key + ':shield-sword']; delete ctx.styleOrderBuild;
  }
}));

check('추가 공격 3종은 상태이상 일치 또는 슬래시액스의 해당 병에서만 계산한다', () => {
  for (const status of ['독', '마비', '폭파']) {
    const name = `추가 공격【${status}】`;
    for (const { k: type } of BUILD.weaponTypes) for (const element of [null, '물', '독', '마비', '폭파']) {
      for (const phial of ['', '독병', '마비병', '강격병']) for (const [lv] of bdSkillLevels(name)) {
        const weapon = { t: type, e: element, ele: element ? 500 : 0, x: phial ? [phial] : null };
        const valid = element === status || (type === 'switch-axe' && phial === status + '병');
        const off = calcSkills([[name, lv]], weapon), on = calcSkills([[name, lv]], weapon, { [name]: true });
        assert.ok(!on.stats.conds.some(c => c.sk === name), `${name}/${type}/${element}/${phial}`);
        assert.strictEqual(on.stats.score, off.stats.score);
        if (valid) assert.ok(off.stats.score > calcSkills([], weapon).stats.score, `${name}/${type}/${element}/${phial}`);
        else assert.strictEqual(off.stats.score, calcSkills([], weapon).stats.score);
      }
    }
  }
});

check('축적 시 위력은 상태이상 무기·슬래시액스 상태이상 병에서만 계산한다', () => {
  const name = '상태 이상 축적 시 위력 UP';
  for (const { k: t } of BUILD.weaponTypes) for (const e of [null, '물', '독', '마비', '수면', '폭파'])
    for (const phial of ['', '독병', '마비병', '수면병', '강격병']) for (const [lv] of bdSkillLevels(name)) {
      const weapon = { t, e, x: phial ? [phial] : [] };
      const valid = ['독', '마비', '수면', '폭파'].includes(e)
        || (t === 'switch-axe' && ['독병', '마비병', '수면병'].includes(phial));
      const off = calcSkills([[name, lv]], weapon), on = calcSkills([[name, lv]], weapon, { [name]: true });
      assert.ok(!on.stats.conds.some(c => c.sk === name));
      assert.strictEqual(on.stats.score, off.stats.score);
      assert.strictEqual(off.stats.co.F, 1);
      assert.strictEqual(off.stats.co.S, valid ? 1 + lv * 10 / 100 * (100 / 3) / 100 : 1);
    }
});

check('조건부 스킬은 켜면 발동률만큼 반영한다 (나우칼 기본값)', () => {
  const close = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-9, `${m}: ${a} !== ${b}`);
  // 추격 45% × 60% · 용맹 +1000 × 50% · 약점 특효 회심 50% × 85%
  close(calcSkills([['추격', 5]], {}, { '추격': true }).stats.co.F, 1 + 45 * 60 / 100 / 100, '추격');
  assert.strictEqual(calcSkills([['용맹', 5]], {}, { '용맹': true }).stats.co.A, 500);
  close(calcSkills([['약점 특효', 5]], {}, { '약점 특효': true }).stats.now.crit, 43, '약점 특효 (반올림)');
  // 무기별 값: 비연은 쌍검 20%, 한손검 80%
  close(calcSkills([['비연', 5]], { t: 'dual-blades' }, { '비연': true }).stats.co.F, 1 + 40 * 20 / 100 / 100, '비연 쌍검');
  close(calcSkills([['비연', 5]], { t: 'shield-sword' }, { '비연': true }).stats.co.F, 1 + 40 * 80 / 100 / 100, '비연 한손검');
  // 변형 공격 강화는 평균내지 않고 변형 공격 타격을 10%(나우칼 비중)로 따로 계산한다 (2026-10-25): 그 타격은 대미지 +80%·회심 +80%, 나머지는 없음.
  const morph = calcSkills([['변형 공격 강화', 3]], { t: 'switch-axe' }, { '변형 공격 강화': true }).stats;
  assert.ok(morph.branch && morph.branch.rate === 10 && morph.branch.onCrit === 80 && morph.branch.offCrit === 0);
  assert.strictEqual(morph.score, Math.round(morph.branch.on * 0.1 + morph.branch.off * 0.9));
  assert.strictEqual(morph.now.crit, 0, '표시 회심은 나머지 공격 쪽');
  // 표에 없는 조건부 스킬은 100%
  assert.strictEqual(vm.runInContext("bdRate('통상탄·속성 통상탄 강화', { t: 'light-gun' })", ctx), 100);
  // 선행 스킬에 묶인 경지는 선행 스킬의 발동률 (연격 90%)
  const combo = calcSkills([['연격', 5], ['연격·경지', 1]], {}, { '연격': true }).stats;
  assert.ok(combo.effects.filter(e => ['연격', '연격·경지'].includes(e.sk)).every(e => e.rate === 90));
  // 끄면 0, 화면에 발동률 표시
  assert.strictEqual(calcSkills([['추격', 5]]).stats.co.F, 1);
  assert.ok(calcSkills([['추격', 5]], {}, { '추격': true }).html.includes('발동률 60%'));
});

check('축적 확률은 (100 + 가산) ÷ 3, 일치하는 상태이상의 하룡·염왕룡·추가 공격【폭파】만 가산한다', () => {
  const name = '상태 이상 축적 시 위력 UP', S = chance => 1 + 50 / 100 * chance / 100;
  for (const [skills, e, chance] of [
    [[['하룡의 독 안개', 3]], '독', 200 / 3],
    [[['하룡의 독 안개', 1]], '독', 135 / 3],
    [[['하룡의 독 안개', 3]], '마비', 100 / 3],
    [[['염왕룡의 폭발가루', 2]], '폭파', 170 / 3],
    [[['염왕룡의 폭발가루', 3], ['추가 공격【폭파】', 5]], '폭파', 100],
    [[['기습【상태 이상】', 5]], '독', 100 / 3],
  ]) {
    const { stats } = calcSkills([[name, 5], ...skills], { e });
    assert.strictEqual(stats.buildup, chance, `${skills}/${e}`);
    const blast = skills.find(([s]) => s === '추가 공격【폭파】');
    assert.strictEqual(stats.co.S, S(chance));
    assert.strictEqual(stats.co.A, blast ? 15 : 0);
  }
  const html = calcSkills([[name, 5], ['하룡의 독 안개', 3]], { e: '독' }).html;
  assert.ok(html.includes('상태 이상 보정') && html.includes('축적 확률 66.667%'));
});

check('저스트 교격과 지속형은 저장된 체크 상태와 무관하게 점수에서 제외한다', () => {
  for (const name of ['저스트 교격', '저스트 교격【지속】']) for (const [lv] of bdSkillLevels(name)) {
    const off = calcSkills([[name, lv]]), on = calcSkills([[name, lv]], {}, { [name]: true });
    assert.strictEqual(on.stats.score, calcSkills([]).stats.score);
    assert.strictEqual(off.stats.score, on.stats.score);
    assert.ok(!on.stats.conds.some(c => c.sk === name));
    assert.ok(bdSkillDesc(name, lv).includes('저스트 회피'));
  }
});

check('추가 지정한 일곱 스킬은 조건 체크 시에만 대미지를 높인다', fullRate(() => {
  for (const name of ['비연', '추격', '불퇴전', '특수 스킬 위력 상승', '적정 거리 위력 UP',
    '통상탄·속성 통상탄 강화', '참렬탄/속성 참렬탄 강화']) {
    for (const [lv, desc] of bdSkillLevels(name)) {
      const percent = +/대미지가 (\d+)%/.exec(desc)[1];
      const weapon = name.includes('탄 강화') ? { t: 'light-gun', x: ['통상탄 5', '참렬수냉탄 3'] } : {};
      const off = calcSkills([[name, lv]], weapon), on = calcSkills([[name, lv]], weapon, { [name]: true });
      assert.strictEqual(off.stats.co.F, 1, `${name} Lv${lv} 끔`);
      assert.strictEqual(on.stats.co.F, 1 + percent / 100, `${name} Lv${lv} 켬`);
      assert.ok(off.stats.conds.some(c => c.sk === name));
      assert.ok(!off.html.includes(' checked') && on.html.includes(' checked'));
    }
  }
  for (const name of ['라스트 샷', '후발 주자', '각성의 일격', '사냥꾼의 결속']) {
    const { stats } = calcSkills([[name, 1]], {}, { [name]: true });
    assert.strictEqual(stats.score, 1500);
    assert.ok(!stats.conds.some(c => c.sk === name));
  }
  assert.strictEqual(calcSkills([['포술', 1]],{t:'charge-blade'}).stats.co.F, 1, '차지액스 포술은 점수 제외 (weapons/charge-blade.md)');
  assert.strictEqual(calcSkills([['포술', 1]],{t:'great-sword'}).stats.co.F, 1, '대검에 포술 피해 적용 금지');
}));

check('탄 강화는 보우건과 해당 보유 탄종에서만 조건부로 계산한다', () => {
  const normal = '통상탄·속성 통상탄 강화', slicing = '참렬탄/속성 참렬탄 강화';
  const normalAmmo = ['통상탄', '화염탄', '수냉탄', '전격탄', '빙결탄', '멸룡탄'];
  const slicingAmmo = ['참렬탄', '참렬화염탄', '참렬수냉탄', '참렬전격탄', '참렬빙결탄', '참렬멸룡탄'];
  for (const name of [normal, slicing]) for (const type of BUILD.weaponTypes.map(t => t.k)) {
    const accepted = name === normal ? normalAmmo : slicingAmmo;
    const rejected = ['관통탄', '관통수냉탄', '화염산탄', '수냉철갑유탄', '용격탄', '빙결확산탄', '독탄',
      ...(name === normal ? slicingAmmo : normalAmmo)];
    for (const ammo of [...accepted, ...rejected, '']) {
      const weapon = { t: type, x: ammo ? [`${ammo} 5`] : null };
      const valid = ['light-gun', 'heavy-gun'].includes(type) && accepted.includes(ammo);
      for (const [lv, desc] of bdSkillLevels(name)) {
        const percent = +/대미지가 (\d+)%/.exec(desc)[1];
        const off = calcSkills([[name, lv]], weapon);
        const on = calcSkills([[name, lv]], weapon, { [name]: true });
        assert.strictEqual(off.stats.co.F, 1);
        assert.strictEqual(on.stats.co.F, valid ? 1 + percent / 100 : 1, `${name}/${type}/${ammo}/Lv${lv}`);
        assert.strictEqual(on.stats.conds.some(c => c.sk === name), valid);
        if (!valid) assert.strictEqual(on.stats.score, calcSkills([], weapon).stats.score);
      }
    }
  }
  const both = [normal, slicing].map(s => [s, 1]);
  assert.strictEqual(calcSkills(both, {t:'heavy-gun',x:['水冷弾 5']}, {[normal]:true,[slicing]:true}).stats.co.F, 1);
  const mixed = calcSkills(both, {t:'heavy-gun',x:['수냉탄 5','참렬수냉탄 3']}, {[normal]:true,[slicing]:true});
  assert.strictEqual(mixed.stats.conds.length, 2);
  assert.ok(mixed.stats.co.F > 1);
});

check('변형 공격 강화는 슬래시액스·차지액스의 변형 공격에서만 적용한다', fullRate(() => {
  const name = '변형 공격 강화';
  assert.strictEqual(bdSkillLevels(name).length, 3);
  for (const { k: type } of BUILD.weaponTypes) for (const [lv, desc] of bdSkillLevels(name)) {
    const weapon = { t: type }, valid = ['switch-axe', 'charge-blade'].includes(type);
    const off = calcSkills([[name, lv]], weapon), on = calcSkills([[name, lv]], weapon, { [name]: true });
    const baseline = calcSkills([], weapon).stats;
    assert.strictEqual(off.stats.score, baseline.score);
    assert.strictEqual(on.stats.conds.some(c => c.sk === name), valid);
    assert.strictEqual(on.stats.co.F, valid ? 1 + +/대미지가 (\d+)%/.exec(desc)[1] / 100 : 1);
    if (valid) {
      const effects = on.stats.conds.find(c => c.sk === name).list;
      assert.ok(effects.every(e => e.cond));
      assert.strictEqual(effects.find(e => e.k === 'crit').v, +/회심률이 (\d+)%/.exec(desc)[1]);
      assert.ok(on.stats.score > baseline.score);
    } else assert.strictEqual(on.stats.score, baseline.score);
  }
}));

check('연격 경지는 원래 체크에 병합하고 조건부 레벨·수치를 상한으로 표시한다', fullRate(() => {
  for (const lv of [4, 5, 7]) for (const advanced of [0, 1, 2, 3]) {
    const skills = [['연격', lv], ...(advanced ? [['연격·경지', advanced]] : [])];
    const percent = lv < 5 ? 20 : 30 + Math.min(advanced, 2) * 5;
    const applied = lv >= 5 && advanced > 0;
    const off = calcSkills(skills, {}, { '연격·경지': true });
    const on = calcSkills(skills, {}, { '연격': true });
    assert.strictEqual(off.stats.co.B, 1, '경지 단독 체크로 활성화하면 안 됨');
    assert.ok(Math.abs(on.stats.co.B - (1 + percent / 100)) < 1e-12);
    const row = on.stats.conds.find(c => c.sk === '연격');
    assert.strictEqual(row.lv, Math.min(lv, 5));
    assert.strictEqual(row.list.length, 1);
    assert.strictEqual(row.list[0].v, percent);
    assert.strictEqual(on.stats.conds.length, 1, '경지 별도 체크·중복 효과 금지');
    assert.ok(on.html.includes(`연격 <b>${Math.min(lv, 5)}</b>`));
    assert.strictEqual(on.html.includes('(연격·경지 적용)'), applied);
    assert.ok(on.html.includes(`공격력 +${percent}%`));
  }
  assert.strictEqual(calcSkills([['연격·경지', 2]]).stats.co.B, 1, '연격 없이 경지 적용 금지');
  assert.strictEqual(calcSkills([['공격', 5], ['공격·경지', 1]]).stats.co.A, 450, '상시 스킬 경지는 레벨 조건으로 자동 적용');
}));

check('특수 스킬 위력 상승 경지도 부모 체크와 합산 수치를 사용한다', () => {
  const gateOf = vm.runInContext('bdSkillGate', ctx);
  for (const desc of [
    "Lv5 이상의 '연격' 스킬이 발동 중일 때, 공격력이 5% 증가한다.",
    "스킬 '연격' Lv5 이상이 발동 중일 때 공격력이 5% 증가한다.",
    '연격 Lv5 이상이 활성화되어 있을 때, 공격력이 5% 증가한다.',
  ]) {
    const gate = gateOf(desc);
    assert.strictEqual(gate.s, '연격');
    assert.strictEqual(gate.lv, 5);
    assert.ok(desc.slice(gate.end).includes('공격력이 5%'));
  }
  for (const lv of [4, 5, 6]) for (const advanced of [1, 2]) {
    const name = '특수 스킬 위력 상승', skills = [[name, lv], [name + '·경지', advanced]];
    const base = +/대미지가 (\d+)%/.exec(bdSkillDesc(name, lv))[1];
    const percent = base + (lv >= 5 ? advanced * 20 : 0);
    const off = calcSkills(skills), on = calcSkills(skills, {}, { [name]: true });
    assert.strictEqual(off.stats.co.F, 1);
    assert.ok(Math.abs(on.stats.co.F - (1 + percent / 100)) < 1e-12);
    assert.strictEqual(on.stats.conds.length, 1);
    assert.strictEqual(on.stats.conds[0].list[0].v, percent);
    assert.ok(on.html.includes(`대미지 +${percent}%`));
    assert.strictEqual(on.html.includes('(특위UP 경지 적용)'), lv >= 5);
  }
  assert.strictEqual(calcSkills([['특수 스킬 위력 상승·경지', 1]]).stats.co.F, 1);
  const effects = vm.runInContext('bdEffects("Lv5 이상의 \'파괴왕\' 스킬이 발동 중일 때, 누적 대미지가 20% 증가한다.", "파괴왕·경지")', ctx);
  assert.strictEqual(effects.length, 0, '향후 파괴왕 경지도 HP 대미지에서 제외');
});

// 2026-11-23 해금 (사용자 게임 확인 + 공식 requiredCustomEnhancementLevel): 무기군마다 다른 경지.
check('푸케푸케 아종·리오레이아 아종 스타일 10강 해금 경지는 무기군별로 붙고, 불속성 경지는 기본 스킬 Lv5부터 +200', () => {
  const expect = { 'c-puke': () => '물속성 공격 강화·경지',
    'p-rathi': t => ({ 'hunting-horn': '불속성 공격 강화·경지', bow: '용속성 공격 강화·경지' })[t] || '연격·경지' };
  const secrets = ['물속성 공격 강화·경지', '연격·경지', '불속성 공격 강화·경지', '용속성 공격 강화·경지'];
  for (const [key, skillOf] of Object.entries(expect)) for (const weapon of BUILD.sets.find(s => s.key === key).weapons) {
    const b = { ...bdNewBuild(), w: key, wt: weapon.t, style20: true }, on = new Map(bdTotals(b));
    assert.deepStrictEqual(secrets.filter(n => on.has(n)), [skillOf(weapon.t)], `${key} ${weapon.t}`);
    assert.strictEqual(on.get(skillOf(weapon.t)), 1);
    assert.ok(!secrets.some(n => new Map(bdTotals({ ...b, style20: false })).has(n)), '스타일강화를 끄면 없음');
  }
  const armor = { key: 'fire-secret-test', name: '테스트', weaponSkills: [], weapons: [], pieces: { helm: { name: '테스트', skills: [], slot: 0 } } };
  BUILD.sets.push(armor);
  try {
    const ele = lv => { armor.pieces.helm.skills = [{ s: '불속성 공격 강화', lv }];
      ctx.unlockBuild = { ...bdNewBuild(), w: 'p-rathi', wt: 'hunting-horn', style20: true, helm: armor.key };
      return vm.runInContext('bdStats(unlockBuild).now.ele', ctx); };
    const flat = lv => +/수치가 (\d+) 증가/.exec(bdSkillDesc('불속성 공격 강화', lv))[1];
    assert.strictEqual(ele(5) - ele(4), flat(5) - flat(4) + 200);
  } finally { BUILD.sets.pop(); delete ctx.unlockBuild; }
});

check('리오레우스 아종은 스타일20에서만 경지 Lv1을 얻고 기본 스킬 Lv5부터 반영한다', () => {
  const skill = '특수 스킬 위력 UP·경지', base = '특수 스킬 위력 상승';
  const set = BUILD.sets.find(s => s.key === 'a-ratha');
  for (const weapon of set.weapons) {
    const b = { ...bdNewBuild(), w: set.key, wt: weapon.t, st: 1, style20: true };
    assert.strictEqual(new Map(bdTotals(b)).get(skill), 1);
    b.style20 = false;
    assert.ok(!new Map(bdTotals(b)).has(skill));
    b.style20 = true; b.st = 0; // 기본 스타일로도 Lv20 적용 (2026-10-19)
    assert.strictEqual(new Map(bdTotals(b)).get(skill), 1);
  }
  const armor = { key: 'style-unlock-test', name: '테스트', weaponSkills: [], weapons: [],
    pieces: { helm: { name: '테스트', skills: [], slot: 0 } } };
  BUILD.sets.push(armor);
  const b = { ...bdNewBuild(), w: set.key, st: 1, style20: true, helm: armor.key, cond: { [base]: true } };
  const state = vm.runInContext('bdState', ctx);
  state.builds.push(b); ctx.unlockBuild = b;
  try {
    const weaponLv = new Map(bdTotals({ ...b, helm: null })).get(base) || 0;
    for (const lv of [4, 5, 6]) {
      armor.pieces.helm.skills = [{ s: base, lv: lv - weaponLv }];
      const stats = vm.runInContext('bdStats(unlockBuild)', ctx);
      const percent = +/대미지가 (\d+)%/.exec(bdSkillDesc(base, lv))[1] + (lv >= 5 ? 20 : 0);
      assert.ok(Math.abs(stats.co.F - (1 + percent / 100)) < 1e-12);
      const cond = stats.conds.find(c => c.sk === base);
      assert.strictEqual(cond.lv, Math.min(lv, 5));
      assert.strictEqual(cond.applied.includes(skill), lv >= 5);
      const html = vm.runInContext('bdCondList(unlockBuild)', ctx);
      assert.strictEqual(html.includes('(특위UP 경지 적용)'), lv >= 5);
      assert.ok(!html.includes('(특수 스킬 위력 UP·경지 적용)'));
      assert.ok(vm.runInContext('bdCard(unlockBuild, 0)', ctx).includes(skill));
      assert.strictEqual(bdParse(bdShareParam(b)).style20, true);
    }
    b.cond[base] = false;
    assert.strictEqual(vm.runInContext('bdStats(unlockBuild).co.F', ctx), 1);
    b.style20 = false;
    assert.ok(!new Map(bdTotals(b)).has(skill));
    b.style20 = true; b.w = 'ratha';
    assert.ok(!new Map(bdTotals(b)).has(skill));
  } finally { BUILD.sets.pop(); state.builds.pop(); delete ctx.unlockBuild; }
});

check('건랜스 포격 시안은 G10·포술·장탄수로 계산하고 기존 점수와 분리한다', () => {
  const b = { ...bdNewBuild(), w: 'tobi', wt: 'gunlance' };
  ctx.shellBuild = b;
  const armor = { key: 'shell-test', name: '테스트', weaponSkills: [], weapons: [],
    pieces: { helm: { name: '테스트', skills: [{ s: '포술', lv: 0 }], slot: 0 } } };
  BUILD.sets.push(armor); b.helm = armor.key;
  try {
    const shell = () => vm.runInContext('bdShellStats(shellBuild)', ctx);
    assert.strictEqual(shell().mode, 'charged');
    assert.strictEqual(shell().damage, 2522);
    armor.pieces.helm.skills[0].lv = 5;
    assert.strictEqual(shell().damage, 3531);
    const mainScore = vm.runInContext('bdStats(shellBuild).score', ctx);
    armor.pieces.helm.skills.push({ s: '포술·경지', lv: 1 });
    assert.strictEqual(shell().mastery, 1);
    assert.strictEqual(shell().damage, Math.ceil(1596 * 1.58 * 1.55));
    assert.strictEqual(vm.runInContext('bdStats(shellBuild).score', ctx), mainScore);
    assert.ok(vm.runInContext('bdStats(shellBuild).conds.every(c => !["포술", "포술·경지"].includes(c.sk))', ctx));
    armor.pieces.helm.skills[1].lv = 2;
    assert.strictEqual(shell().damage, Math.ceil(1596 * 1.58 * 1.7));
    armor.pieces.helm.skills[0].lv = 4;
    assert.strictEqual(shell().mastery, 0);
    armor.pieces.helm.skills[0].lv = 6;
    assert.strictEqual(shell().mastery, 2);
    armor.pieces.helm.skills.pop(); armor.pieces.helm.skills[0].lv = 5;
    b.w = 'g-jagr'; b.shellMode = null;
    assert.strictEqual(shell().mode, 'burst');
    assert.strictEqual(shell().ammo, 6);
    assert.strictEqual(shell().damage, Math.ceil(1596 * .55 * 1.4) * 6);
    armor.pieces.helm.skills[0].lv = 3;
    assert.strictEqual(shell().ammo, 6);
    armor.pieces.helm.skills[0].lv = 2;
    assert.strictEqual(shell().ammo, 5);
    b.w = 'puke'; b.shellMode = null; armor.pieces.helm.skills[0].lv = 0;
    assert.strictEqual(shell().mode, 'normal');
    assert.strictEqual(shell().damage, 1309);
    b.shellMode = 'charged';
    assert.strictEqual(bdParse(bdShareParam(b)).shellMode, 'charged');
    b.shellMode = 'invalid';
    assert.strictEqual(shell().mode, 'normal');
    const score = vm.runInContext('bdStats(shellBuild).score', ctx);
    b.shellMode = 'burst';
    assert.strictEqual(vm.runInContext('bdStats(shellBuild).score', ctx), score);
    b.style20 = true; b.st = 1; b.params = ['atk', 'crit', 'ele'];
    assert.strictEqual(shell().damage, Math.ceil(1596 * .72) * 2);
    b.style20 = false; b.shellMode = 'normal'; b.w = 'tobi';
    armor.pieces.helm.skills = [{ s: '기습', lv: 1 }, { s: '공격', lv: 5 }, { s: '특수 스킬 위력 상승', lv: 5 }];
    const plain = shell().damage;
    b.cond = { '특수 스킬 위력 상승': true };
    assert.strictEqual(shell().damage, plain, 'SP 효과·공격력 증가는 일반 포격에 적용하지 않음');
    b.cond['기습'] = true;
    assert.ok(shell().damage > plain);
    assert.deepStrictEqual(Array.from(shell().damageEffects, e => e.sk), ['기습']);
    b.cond['기습'] = false;
    assert.strictEqual(shell().damage, plain);
    const compact = vm.runInContext('bdShellUI(shellBuild)', ctx);
    assert.ok(/bd-shell-result"><b>[^<]+<\/b><\/div>/.test(compact));
    armor.pieces.helm.skills.push({ s: '진가 발휘', lv: 1 }, { s: '돌파구', lv: 1 });
    b.cond['진가 발휘'] = true; b.cond['돌파구'] = true;
    const buffs = shell();
    assert.ok(buffs.damageEffects.length >= 2);
    const grouped = vm.runInContext('bdShellUI(shellBuild)', ctx);
    assert.strictEqual((grouped.match(/class="bd-shell-buffs"/g) || []).length, 1);
    assert.ok(grouped.includes(`대미지 버프 합계: +${buffs.damageBonus}%`));
    b.wt = 'shield-sword';
    assert.strictEqual(shell(), null);
    assert.strictEqual(vm.runInContext('bdShellUI(shellBuild)', ctx), '');
    for (const type of ['charge-blade', 'light-gun', 'heavy-gun']) {
      ctx.shellOtherWeapon = { t: type, x:['철갑유탄 2'] };
      assert.strictEqual(vm.runInContext('bdEffects(bdSkillDesc("포술", 5), "포술", shellOtherWeapon).length', ctx) > 0, type !== 'charge-blade');
    }
    delete ctx.shellOtherWeapon;
  } finally { BUILD.sets.pop(); delete ctx.shellBuild; }
});

check('힘의 해방은 체크 시 회심 증가분만 적용한다', fullRate(() => {
  const name = '힘의 해방', values = [20, 30, 40, 50, 60];
  for (const type of BUILD.weaponTypes.map(w => w.k)) for (let lv = 1; lv <= 5; lv++) {
    const off = calcSkills([[name, lv]], { t: type });
    const on = calcSkills([[name, lv]], { t: type }, { [name]: true });
    assert.strictEqual(off.stats.now.crit, 0);
    assert.strictEqual(on.stats.now.crit, values[lv - 1]);
    assert.strictEqual(on.stats.co.G, 1 + values[lv - 1] / 100 * 0.25);
    assert.strictEqual(on.stats.now.atk, 1000);
    assert.strictEqual(on.stats.now.ele, 500);
    assert.ok(off.stats.conds.some(c => c.sk === name));
    assert.ok(on.html.includes('발동 조건 충족') && on.html.includes(' checked'));
    assert.ok(!on.html.includes('SP 게이지'));
  }
  const combined = calcSkills([[name, 5], ['공격 증강【회심】', 1]], { crit: -20 }, { [name]: true }).stats;
  assert.strictEqual(combined.now.crit, 40);
  assert.strictEqual(combined.co.A, 0, '힘의 해방은 무기 기본 회심을 바꾸지 않음');
}));

check('완전 충전은 빌드에 있어도 체크하지 않으면 공격력을 더하지 않는다', fullRate(() => {
  const name = '완전 충전';
  for (const type of BUILD.weaponTypes.map(w => w.k)) for (let lv = 1; lv <= 5; lv++) {
    const off = calcSkills([[name, lv]], { t: type });
    const on = calcSkills([[name, lv]], { t: type }, { [name]: true });
    assert.strictEqual(off.stats.now.atk, 1000);
    assert.strictEqual(off.stats.co.A, 0);
    assert.strictEqual(on.stats.now.atk, 1000 + lv * 100);
    assert.strictEqual(on.stats.co.A, lv * 100);
    assert.strictEqual(on.stats.now.crit, 0);
    assert.ok(off.stats.conds.some(c => c.sk === name));
    assert.ok(on.html.includes(' checked'));
  }
  const both = calcSkills([[name, 5], ['힘의 해방', 1]], {}, { [name]: true, '힘의 해방': true }).stats;
  assert.strictEqual(both.now.atk, 1500);
  assert.strictEqual(both.now.crit, 20);
  assert.strictEqual(both.score, 2100);
}));

check('공격 증강【회심】은 양수 무기 기본 회심 1%당 공격력 8을 더한다', () => {
  const name = '공격 증강【회심】';
  for (const crit of [-20, 0, 10, 30, 60]) {
    const { stats, html } = calcSkills([[name, 1]], { crit });
    assert.strictEqual(stats.co.A, Math.max(crit, 0) * 8);
    assert.strictEqual(stats.now.atk, 1000 + Math.max(crit, 0) * 8);
    assert.strictEqual(stats.now.crit, crit);
    assert.ok(!stats.conds.some(c => c.sk === name));
    assert.ok(!html.includes('data-cond='));
  }
  const increased = calcSkills([[name, 1], ['간파', 5]], { crit: -20 }).stats;
  assert.ok(increased.now.crit > 0);
  assert.strictEqual(increased.co.A, 0, '간파로 양수가 되어도 기본 역회심이면 +0');
  const decreased = calcSkills([[name, 1], ['흉회심', 5]], { crit: 30 }).stats;
  assert.strictEqual(decreased.now.crit, 0);
  assert.strictEqual(decreased.co.A, 240, '흉회심으로 감소해도 무기 기본 회심 30% 기준');
  const combined = calcSkills([[name, 1], ['공격', 3], ['공격 활성', 1]], { crit: 30 }).stats;
  assert.strictEqual(combined.now.atk, 1529, '(기본 공격력 + 공격 150 + 회심 증강 240) × 공격 활성 1.1');
  const serg = BUILD.sets.find(s => s.key === 'serg');
  const actual = calcSkills([...serg.weaponSkills, ...serg.pieces.helm.skills].map(x => [x.s, x.lv]), serg.weapons[0]).stats;
  assert.strictEqual(actual.co.A, 240, '셀레기오스 무기 + 레기오스헬름');
});

check('흉회심은 최종 역회심 확률의 30%를 자동 기대값에 반영한다', () => {
  const name = '흉회심', reductions = [10, 15, 20, 25, 30];
  const multipliers = [1.5, 1.75, 2, 2.25, 2.5];
  for (let lv = 1; lv <= 5; lv++) for (const crit of [-200, -30, 0, 30, 50, 200]) {
    const { stats, html } = calcSkills([[name, lv]], { crit });
    const final = crit - reductions[lv - 1], q = Math.max(-100, Math.min(100, final)) / 100;
    const r = Math.max(0, -q);
    const expected = q >= 0 ? 1 + q * 0.25 : r * 0.3 * multipliers[lv - 1] + r * 0.7 * 0.75 + (1 - r);
    assert.strictEqual(stats.now.crit, final);
    assert.ok(Math.abs(stats.co.G - expected) < 1e-12, `${crit}%/Lv${lv}`);
    assert.strictEqual(stats.score, Math.round(1500 * expected));
    assert.ok(!stats.conds.some(c => c.sk === name));
    assert.ok(!html.includes('data-cond='));
    assert.strictEqual(html.includes('역회심 중 30%'), final < 0);
    if (final < 0) assert.ok(html.includes(' × 0.3 × ') && html.includes(' × 0.7 × 0.75'));
    assert.strictEqual(calcSkills([[name, lv]], { crit }, { [name]: true }).stats.score, stats.score);
  }
  const ordinary = calcSkills([], { crit: -20 }).stats;
  assert.strictEqual(ordinary.co.G, 0.95, '흉회심 없는 역회심 배율');
  assert.strictEqual(calcSkills([], { crit: 20 }).stats.co.G, 1.05, '기존 양수 회심 배율');
  assert.strictEqual(calcSkills([['공격', 3]]).stats.now.atk, 1150, '기존 공격 스킬');
});

check('신규 스킬 설명과 이소네미쿠니 아종 허리', () => {
  const max = { '점프 철인': 1, '특수 스킬 위력 상승·경지': 2, '추가 공격【폭파】': 5, '포술·경지': 2, '차지 스톡': 3 };
  for (const [name, lv] of Object.entries(max)) {
    assert.strictEqual(bdSkillLevels(name).length, lv, `${name} 레벨 수`);
    assert.ok(bdSkillDesc(name, lv), `${name} 최고 레벨 설명`);
  }
  const belt = BUILD.sets.find(s => s.key === 'a-somna').pieces.belt;
  assert.strictEqual(belt.skills.find(s => s.s === '차지 스톡').lv, 2);
});

check('수수께끼의[U]는 메인 스킬 세 개를 3.3%로 표시한다', () => {
  const group = SMELT.groups.find(g => g.group === '수수께끼의[U]');
  assert.ok(group && group.mystery, '수수께끼의[U]가 없습니다');
  assert.strictEqual(group.code, 'u');
  assert.strictEqual(JSON.stringify(group.skills.map(s => [s.name, s.rate, s.star, s.code])),
    JSON.stringify([['상태 이상 축적 시 위력 UP', '3.3%', true, 'b'], ['포술', '3.3%', true, 'a'], ['특수 스킬 위력 상승', '3.3%', true, 's']]));
  for (const skill of group.skills) assert.strictEqual(skill.levels.length, 5, `${skill.name} 레벨 수`);
});

// 2026-12-09 업데이트 (사용자 제공 패치 정리 이미지, 2026-12-13): 다른 수수께끼 표류석처럼 ★ 스킬만, 각 3.3%. 코드는 링크용 고정값.
check('수수께끼의【X】: ★ 3개·고정 코드, 공유 링크로 되돌아오고 중순격은 점수 없음', () => {
  const group = SMELT.groups.find(g => g.group === '수수께끼의【X】');
  assert.ok(group && group.mystery && group.code === 'x');
  assert.strictEqual(group.skills.map(s => s.name + ':' + s.code).join(), '중순격:c,반사:r,투기 활성:t');
  assert.ok(group.skills.every(s => s.star && s.rate === '3.3%' && s.levels.length === 5));
  const b = { ...bdNewBuild(), w: 'daim', wt: 'shield-sword', helm: 'daim', ds: { helm: [{ c: '수수께끼의【X】', s: '중순격' }, { c: '수수께끼의【X】', s: '반사' }], mail: [], gloves: [], belt: [], greaves: [] } };
  const param = bdShareParam(b);
  assert.ok(param.includes('helm|0|x|c') && param.includes('helm|1|x|r'), '짧은 코드로 담김');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(bdParse(param).ds.helm)), b.ds.helm);
  assert.strictEqual(new Map(bdTotals(b)).get('중순격'), 1);
});

check('가디언 이벤트 방어구는 다섯 부위와 표류 슬롯을 가진다', () => {
  const set = BUILD.sets.find(s => s.key === 'guardian');
  assert.ok(set && set.g === 1, '가디언이 이벤트 세트가 아닙니다');
  const want = {
    helm: ['가디언헬름', [['폭파 피해 내성', 3]]],
    mail: ['가디언슈트', [['귀마개', 3]]],
    gloves: ['가디언암', [['록온', 1], ['점프 철인', 1]]],
    belt: ['가디언코일', [['장전 속도', 2]]],
    greaves: ['가디언부츠', [['반동 경감', 1], ['특수 스킬 위력 상승', 1]]],
  };
  for (const [part, [name, skills]] of Object.entries(want)) {
    const item = set.pieces[part];
    assert.strictEqual(item.name, name, `${part} 이름`);
    assert.strictEqual(item.slot, 1, `${part} 표류 슬롯`);
    assert.strictEqual(JSON.stringify(item.skills.map(x => [x.s, x.lv])), JSON.stringify(skills), `${part} 스킬`);
  }
});

check('공식 전환 몬스터 무기는 10-5 수치와 전용 정보를 쓴다', () => {
  const brachy = BUILD.sets.find(s => s.key === 'brachy');
  assert.ok(!brachy.weaponSpecNote, '10-1 기준 안내가 남아 있습니다');
  for (const w of brachy.weapons) {
    const gun = ['light-gun', 'heavy-gun'].includes(w.t);
    assert.deepStrictEqual([w.e, w.atk, w.ele, w.crit], gun ? [null, 2510, null, 0] : ['폭파', 2007, 416, 10]);
    assert.strictEqual(JSON.stringify(bdWSkills(brachy, w)), gun ? '[{"s":"포술","lv":1}]' : '[{"s":"추가 공격【폭파】","lv":1}]');
  }
  assert.strictEqual(JSON.stringify(brachy.weapons.find(w => w.t === 'bow').x), '["Lv1 확산","Lv1 확산","Lv4 연사","Lv4 연사"]');
  const somna = BUILD.sets.find(s => s.key === 'a-somna');
  assert.ok(!somna.weaponSpecNote, '10-1 기준 안내가 남아 있습니다');
  for (const w of somna.weapons) {
    assert.deepStrictEqual([w.e, w.atk, w.ele, w.crit], ['얼음', 1450, 1614, -20]);
    assert.strictEqual(JSON.stringify(bdWSkills(somna, w)), '[{"s":"속성 공격 증강【SP】","lv":1}]');
  }
});

check('공식 전환은 임시 키를 유지하고 장비 이름·슬롯을 가져온다', () => {
  const names = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/official-names.json'), 'utf8'));
  const parts = { helm: 'head', mail: 'chest', gloves: 'arms', belt: 'waist', greaves: 'legs' };
  const types = { 'shield-sword': 'swordshield', 'great-sword': 'greatsword', 'long-sword': 'longsword',
    'dual-blades': 'dualblades', hammer: 'hammer', 'hunting-horn': 'huntinghorn', lance: 'lance',
    gunlance: 'gunlance', 'switch-axe': 'switchaxe', 'charge-blade': 'chargeblade',
    'insect-glaive': 'insectglaive', 'light-gun': 'lightbowgun', 'heavy-gun': 'heavybowgun', bow: 'bow' };
  for (const [key, slug, id, count] of [['brachy', 'brachydios', 85, 14], ['a-somna', 'aurora_somnacanth', 86, 7]]) {
    const sets = BUILD.sets.filter(s => s.key === key);
    assert.strictEqual(sets.length, 1, `${key} 중복/누락`);
    const set = sets[0];
    assert.strictEqual(set.id, id);
    assert.strictEqual(set.u, 5);
    assert.strictEqual(set.weapons.length, count);
    for (const [part, suffix] of Object.entries(parts)) {
      assert.strictEqual(set.pieces[part].name, names.armor[`${slug}_${suffix}`]);
      assert.strictEqual(set.pieces[part].slot, 1);
    }
    for (const w of set.weapons) assert.strictEqual(w.name, names.weapon[`${slug}_${types[w.t]}`]);
    const old = { ...bdNewBuild(), w: key, wt: 'great-sword',
      helm: key, mail: key, gloves: key, belt: key, greaves: key };
    const back = bdParse(bdShareParam(old));
    for (const field of ['w', 'wt', ...BUILD.parts.map(p => p.k)]) assert.strictEqual(back[field], old[field]);
    assert.ok(new Map(bdTotals(back)).get('록온') >= 1, '옛 빌드의 방어구 스킬 누락');
  }
  assert.ok(!BUILD.sets.some(s => ['brac', 'a-somn'].includes(s.key)), '원본 키가 중복 세트를 만들었습니다');
});

check('스킬 사전: 설명 있는 스킬 전부, 이름·설명 검색, 얻는 곳', () => {
  const [names, find, sources] = ['bdDictNames', 'bdDictFind', 'bdSkillSources'].map(n => vm.runInContext(n, ctx));
  const all = names();
  assert.ok(all.length >= 130 && all.every(n => bdSkillLevels(n)), '설명 없는 스킬은 빼고 다 담음');
  assert.ok(['불퇴전', '추격', '폭풍룡의 취천'].every(n => all.includes(n)), '표류석 전용·장비·무기 스킬 모두');
  // «회심»: 이름에 든 것과 설명에만 든 것이 겹치지 않게 나뉜다 (2026-11-14 사용자: 설명 검색 유지).
  const hit = find('회심');
  assert.ok(hit.name.includes('슈퍼회심') && hit.desc.includes('간파') && !hit.desc.includes('슈퍼회심'));
  assert.deepStrictEqual(find('').name, all);
  // 추격: 방어구는 레벨 높은 순, 무기는 소재별, 표류석 확률까지.
  const src = sources('추격');
  assert.ok(src.armor.length >= 5 && src.armor.every((a, i, l) => !i || l[i - 1].lv >= a.lv));
  assert.strictEqual(src.armor[0].lv, 3);
  assert.ok(src.weapon.some(w => w.s.key === 's-cean') && src.stones.length >= 1);
  assert.ok(sources('폭풍룡의 회오리날').weapon.some(w => w.s.key === 'amat' && w.ws.length === 14), '세트 공통 무기 스킬은 전 무기');
});

check('공식 공개된 스킬은 임시 번역 대신 공식 설명을 사용한다', () => {
  for (const n of ['추가 공격【폭파】', '포술·경지', '차지 스톡', '특수 스킬 위력 UP·경지', '폭풍룡의 취천', '힘의 해방·경지', '폭풍룡의 회오리날']) {
    assert.ok(!vm.runInContext('SKILLDESC_MANUAL', ctx)[n], `${n} 임시 설명 잔존`);
    const levels = vm.runInContext('SKILLDESC', ctx)[n];
    for (const [lv, desc] of levels) assert.strictEqual(bdSkillDesc(n, lv), desc);
  }
  assert.ok(!vm.runInContext('SKILLDESC_MANUAL', ctx)['특수 스킬 위력 상승·경지']);
  for (const lv of [1, 2]) assert.strictEqual(bdSkillDesc('특수 스킬 위력 상승·경지', lv), bdSkillDesc('특수 스킬 위력 UP·경지', lv));
});

check('요청 무기는 같은 소재의 수치를 쓰고 특성이 맞다', () => {
  const cases = [
    ['rathi', 'great-sword', null], ['ratha', 'dual-blades', null],
    ['barr', 'charge-blade', '유탄병'], ['barr', 'long-sword', null],
    ['puke', 'gunlance', '확산형 포격'],
  ];
  for (const [key, type, extra] of cases) {
    const set = BUILD.sets.find(s => s.key === key), weapon = set.weapons.find(w => w.t === type);
    assert.ok(weapon, `${key}/${type} 무기가 없습니다`);
    const base = set.weapons.find(w => w.t !== type);
    for (const field of ['e', 'atk', 'ele', 'crit']) assert.strictEqual(weapon[field], base[field], `${key}/${type} ${field}`);
    assert.strictEqual(extra ? weapon.x?.[0] : weapon.x, extra, `${key}/${type} 특성`);
  }
});

/* 표류석으로만 붙는 스킬은 build-data.js 의 maxLv 와 skill-desc.js 양쪽에서 빠집니다 —
   생성기가 «빌드에 쓰이는 스킬» 을 장비·무기에서만 추리기 때문입니다. build.js 가
   bdStoneLevels 로 표류연성 데이터에서 메워 주는데, 그게 끊기면 막대가 칸 하나로 그려지고
   상세 수치 줄이 사라집니다 — 화면을 봐야만 알 수 있으므로 여기서 잡습니다. */
check('표류석 스킬은 모두 상한과 설명을 얻는다', () => {
  const names = [...new Set(bdStones().flatMap(g => g.skills.map(s => s.name)))];
  assert.ok(names.length > 50, `표류석 스킬이 ${names.length}종뿐입니다`);
  /* 헬퍼가 아니라 «그리는 함수» 를 부릅니다 — bdTotalRow 에서 폴백을 빼면 여기서 걸려야 합니다.
     막대 칸 수는 style 의 --n 에 그대로 실립니다. */
  const cells = name => Number((bdTotalRow(name, 1).match(/--n:(\d+)/) || [])[1] || 0);
  const flat = [], noDesc = [];
  for (const n of names) {
    const lv = (bdStoneLevels(n) || []).length;
    if (lv > 1 && cells(n) !== lv) flat.push(`${n}(${cells(n)}칸, ${lv}단계)`);
    if (!bdSkillDesc(n, 1)) noDesc.push(n);
  }
  assert.strictEqual(flat.join(', '), '', `막대 칸이 단계 수와 다른 표류석 스킬: ${flat.join(', ')}`);
  assert.strictEqual(noDesc.join(', '), '', `설명을 못 얻는 표류석 스킬: ${noDesc.join(', ')}`);
});

/* 합계에서 스킬을 누르면 뜨는 창. 표는 표류연성 탭과 같지만 굵게 서는 줄이 «MAX» 가 아니라
   «지금 이 빌드의 레벨» 이어야 합니다 — 강조가 엉뚱한 줄로 가도 화면은 멀쩡해 보입니다. */
check('스킬 창은 지금 레벨을 짚는다', () => {
  const body = () => $stub('#bd-modal-body').innerHTML || '';
  const onRow = () => (body().match(/<tr class="on"><td>(\d+)<\/td>/) || [])[1];
  /* 머리글 행은 <th> 라 안 걸립니다 — 레벨 줄만 셉니다. */
  const lvRows = () => (body().match(/<tr[^>]*><td>/g) || []).length;

  bdOpenSkill('몸통 강화', 2);
  assert.strictEqual(onRow(), '2', '2레벨로 낀 스킬인데 다른 줄이 굵습니다');
  assert.strictEqual(lvRows(), 3, '몸통 강화는 3단계여야 합니다');
  assert.ok($stub('#bd-modal-title').innerHTML.includes('Lv2'), '제목에 지금 레벨이 없습니다');
  assert.ok($stub('#bd-srow').hidden, '스킬 창에는 검색줄이 필요 없습니다');

  /* 표류석으로만 붙는 스킬도 같은 창이 떠야 합니다(설명을 표류연성 데이터에서 빌려 옵니다). */
  bdOpenSkill('더블임팩트', 1);
  assert.strictEqual(onRow(), '1', '표류석 스킬의 강조 줄이 다릅니다');
  assert.strictEqual(lvRows(), 5, '더블임팩트는 5단계여야 합니다');

  /* 상한을 넘겨 낀 빌드는 표에 없는 레벨입니다 — 마지막 줄을 짚습니다. */
  bdOpenSkill('몸통 강화', 9);
  assert.strictEqual(onRow(), '3', '상한을 넘겼는데 강조가 사라졌습니다');
  assert.ok($stub('#bd-modal-title').innerHTML.includes('/3'), '넘긴 것을 제목이 알려주지 않습니다');
});

check('설명이 없는 스킬은 누를 수 없다', () => {
  /* 눌러 봐야 빈 창이라 단추로 만들지 않습니다. 반대로 설명이 있으면 반드시 단추여야 합니다. */
  const some = [...new Set(bdStones().flatMap(g => g.skills.map(s => s.name)))].slice(0, 5);
  for (const n of some) assert.ok(bdTotalRow(n, 1).includes('data-sk='), `${n} 을 누를 수 없습니다`);
  assert.ok(!bdTotalRow('있을 리 없는 스킬', 1).includes('data-sk='), '설명 없는 스킬이 단추가 됐습니다');
});

check('자리표시자가 데이터에 남아 있지 않다', () => {
  assert.ok(!JSON.stringify(BUILD).includes('무기 종류에 따라'), '«무기 종류에 따라 다름» 이 남아 있습니다');
});

check('레벨 0 스킬이 없다', () => {
  for (const s of BUILD.sets) {
    for (const x of s.weaponSkills) assert.ok(x.lv > 0, `${s.key} 공통 ${x.s} lv0`);
    for (const w of s.weapons) for (const x of (w.sk || [])) assert.ok(x.lv > 0, `${s.key}/${w.t} ${x.s} lv0`);
  }
});

check('공통 스킬이 없는 소재는 무기마다 스킬이 있다', () => {
  for (const s of BUILD.sets) {
    if (s.weaponSkills.length || !s.weapons.length) continue;
    for (const w of s.weapons) assert.ok(w.sk && w.sk.length, `${s.key}/${w.t} 스킬 없음`);
  }
});

check('종류 전용 스킬이 공통을 갈음한다', () => {
  /* vm 밖이라 객체를 그대로 견주면 프로토타입이 달라 어긋납니다. 글로 견줍니다. */
  const J = assert.strictEqual.bind(assert);
  const baze = BUILD.sets.find(s => s.key === 'baze');
  const of = t => JSON.stringify(bdWSkills(baze, baze.weapons.find(w => w.t === t)));
  J(of('long-sword'), '[{"s":"속전속결","lv":1}]');
  J(of('gunlance'), '[{"s":"포술","lv":1}]');
  /* 종류 전용이 없는 소재는 공통을 그대로 씁니다. */
  const jagr = BUILD.sets.find(s => s.key === 'g-jagr');
  const w = jagr.weapons[0];
  assert.ok(!w.sk, '이 소재는 종류 전용 스킬이 없어야 합니다');
  J(JSON.stringify(bdWSkills(jagr, w)), JSON.stringify(jagr.weaponSkills));
});

check('스킬 합계에 고른 무기의 스킬이 들어간다', () => {
  const b = { ...bdNewBuild(), w: 'baze', wt: 'gunlance' };
  const total = new Map(bdTotals(b));
  assert.strictEqual(total.get('포술'), 1, '건랜스인데 포술이 없습니다');
  assert.ok(!total.has('속전속결'), '태도 스킬이 섞였습니다');
  assert.ok(!total.has('무기 종류에 따라 다름'), '자리표시자가 합계에 섞였습니다');
});

/* 일괄선택 검색 — 스킬은 전체 일치, 이름은 부분 일치, 걸린 부위만 남습니다. */
check('일괄선택: 빈 검색은 가진 부위를 모두 보여 준다', () => {
  const rows = bdBulkRows('');
  assert.strictEqual(rows.length, BUILD.sets.filter(s => Object.keys(s.pieces).length).length);
  for (const r of rows) assert.strictEqual(r.hit.length, Object.keys(r.s.pieces).length, `${r.s.key} 부위 수가 다릅니다`);
});

check('일괄선택: 스킬은 이름 전체가 같아야 걸린다', () => {
  const rows = bdBulkRows('공격');
  assert.ok(rows.length, '«공격» 스킬을 가진 방어구가 있어야 합니다');
  for (const r of rows) for (const k of r.hit) {
    const pc = r.s.pieces[k];
    const byName = (r.s.name + pc.name).replace(/\s+/g, '').includes('공격');
    assert.ok(byName || pc.skills.some(x => x.s === '공격'),
      `${r.s.key}/${k}: «공격» 이 아닌 스킬(${pc.skills.map(x => x.s)})이 걸렸습니다`);
  }
  /* 자동완성으로 고른 전체 이름은 그대로 걸려야 합니다. */
  assert.ok(bdArmorSkills().includes('불속성 공격 강화'), '자동완성 목록에 스킬이 빠졌습니다');
  assert.ok(bdBulkRows('불속성 공격 강화').length, '전체 이름으로 검색해도 결과가 없습니다');
});

/* 스킬 뱃지 여러 개 — OR 로 남기고, 겹친 개수가 많은 세트가 위로 옵니다.
   AND 로 좁히면 스킬이 부위마다 나뉘어 붙는 탓에 거의 늘 빈 목록이 됩니다. */
check('일괄선택: 스킬 뱃지 둘이면 OR 로 남고 많이 겹친 세트가 앞에 온다', () => {
  const setSk = list => vm.runInContext(`bdBulkSk = ${JSON.stringify(list)}`, ctx);
  const two = [{ s: '록온', c: '#E9A13B' }, { s: '반동 경감', c: '#4BC49A' }];
  setSk(two);
  const rows = bdBulkRows('');
  try {
    assert.ok(rows.length, '뱃지 두 개로 걸리는 방어구가 없습니다');
    let both = 0;
    for (const r of rows) {
      for (const k of r.hit) {
        const names = r.s.pieces[k].skills.map(x => x.s);
        assert.ok(two.some(x => names.includes(x.s)), `${r.s.key}/${k}: 뱃지와 무관한 부위가 남았습니다`);
        /* 칸에 찍는 숫자는 그 부위가 실제로 주는 레벨이어야 합니다. */
        for (const { c, lv } of r.m[k]) {
          const want = r.s.pieces[k].skills.find(x => x.s === two.find(y => y.c === c).s);
          assert.strictEqual(lv, want.lv, `${r.s.key}/${k}: 레벨 숫자가 다릅니다`);
        }
      }
      if (r.n === 2) both++;
    }
    assert.ok(both, '두 스킬을 다 덮는 세트가 하나도 없습니다(정렬을 확인하세요)');
    for (let i = 1; i < rows.length; i++) {
      assert.ok(rows[i - 1].n >= rows[i].n, '많이 겹친 세트가 뒤로 밀렸습니다');
    }
    /* 이름 검색은 뱃지와 AND 로 걸립니다 — 뱃지로 좁힌 뒤 이름으로 또 좁히는 흐름입니다. */
    const named = bdBulkRows(rows[0].s.name);
    assert.ok(named.every(r => r.s.name.includes(rows[0].s.name)), '이름 검색이 뱃지를 무시했습니다');
  } finally {
    setSk([]);                       // 뒤 검사가 뱃지에 물들지 않게 되돌립니다
  }
});

/* ── 공유 링크 ────────────────────────────────────────────────────
   카카오톡 공유는 완성된 메시지가 1만 자를 넘으면 카카오 오류 페이지로 튕깁니다.
   카드가 링크를 열아홉 번 담으므로 «링크 길이 × 스무 배» 가 곧 메시지 크기입니다.
   여섯 부위를 다 갖춘 빌드가 그 한도를 넘겨서 공유가 깨졌던 적이 있습니다. */

/* 여섯 부위 + 부위마다 표류석 하나 — 추천빌드에서 가져오는 빌드의 흔한 모습입니다. */
function fullBuild() {
  const b = bdNewBuild();
  const wset = BUILD.sets.find(s => (s.weapons || []).some(w => w.wt === b.wt));
  if (wset) b.w = wset.key;
  for (const { k } of BUILD.parts) {
    /* 링크가 가장 길어지는 쪽으로 고릅니다 — 키가 길고 표류 슬롯이 있는 방어구. */
    const s = BUILD.sets.filter(x => x.pieces[k] && x.pieces[k].slot > 0)
      .sort((x, y) => y.key.length - x.key.length)[0];
    if (!s) continue;
    b[k] = s.key;
    const g = bdStones().slice().sort((x, y) =>
      (y.group.length + y.skills[0].name.length) - (x.group.length + x.skills[0].name.length))[0];
    b.ds[k] = [{ c: g.group, s: g.skills.map(x => x.name).sort((x, y) => y.length - x.length)[0] }];
  }
  return b;
}

check('공유 링크에 쿼리를 끊는 글자가 없다', () => {
  const p = bdShareParam(fullBuild());
  /* 이 글자들이 날것으로 들어가면 주소가 거기서 잘립니다(record.js 의 rkBuildParam 도
     [^&#\s]+ 로 떼어 갑니다). 한글·구분자는 일부러 그대로 둡니다 — 길이가 세 배가 됩니다. */
  assert.ok(!/[&#?\s]/.test(p), `공유 파라미터에 끊기는 글자가 있습니다: ${p}`);
});

check('여섯 부위 빌드의 공유 링크가 카카오 한도 안에 든다', () => {
  const len = bdShareAbs(fullBuild()).length;
  assert.ok(len <= BD_KAKAO_URL_MAX,
    `여섯 부위 빌드 링크가 ${len}자입니다(한도 ${BD_KAKAO_URL_MAX}). 이대로면 모바일 카톡 공유가 오류 페이지로 튕깁니다`);
});

check('공유 링크를 다시 읽으면 같은 빌드가 된다', () => {
  const b = fullBuild();
  const back = bdParse(bdShareParam(b));
  assert.ok(back, '방금 만든 공유 파라미터를 못 읽었습니다');
  for (const k of ['w', 'wt', 'st', ...BUILD.parts.map(p => p.k)]) {
    assert.strictEqual(back[k], b[k], `${k} 가 왕복에서 바뀌었습니다`);
  }
  /* deepStrictEqual 은 프로토타입까지 봅니다. bdParse 가 만든 객체는 vm 안쪽 것이라
     바깥에서 만든 객체와 늘 다르게 나옵니다 — 값만 견주면 됩니다. */
  assert.strictEqual(JSON.stringify(back.ds), JSON.stringify(b.ds), '표류석이 왕복에서 바뀌었습니다');
});

check('전부 인코딩된 옛 링크도 그대로 읽힌다', () => {
  const now = bdShareParam(fullBuild());
  const old = encodeURIComponent(decodeURIComponent(now));
  assert.strictEqual(JSON.stringify(bdParse(old)), JSON.stringify(bdParse(now)), '옛 형식 링크가 깨졌습니다');
});

check('무기군 비활성화 및 소재 선택 유지', () => {
  vm.runInContext('bdState = { builds: [bdNewBuild(), bdNewBuild()], detail: false };', ctx);
  const state = vm.runInContext('bdState', ctx);
  const open = vm.runInContext('bdOpenType', ctx);
  const buttons = () => els['#bd-modal-body'].innerHTML.match(/<button\b[^>]*data-v="[^"]+"[^>]*>/g);
  open(0);
  assert.strictEqual(buttons().length, BUILD.weaponTypes.length);
  assert.ok(buttons().every(tag => !tag.includes(' disabled')));
  for (const key of ['a-somna', 'halloween-24', 'mr-beast', 'ore']) {
    const set = BUILD.sets.find(s => s.key === key);
    state.builds[0].w = key;
    state.builds[0].wt = set.weapons[0].t;
    open(0);
    for (const tag of buttons()) {
      const type = tag.match(/data-v="([^"]+)"/)[1];
      assert.strictEqual(!tag.includes(' disabled'), set.weapons.some(w => w.t === type), `${key}/${type}`);
    }
  }
  const b = state.builds[0];
  b.w = 'a-somna'; b.wt = 'great-sword'; b.st = 1;
  open(0);
  const before = JSON.stringify(state);
  const click = type => handlers['#bd-modal-body:click']({ target: {
    closest: sel => sel === '.bd-gi' ? { dataset: { v: type } } : null,
  } });
  for (const type of ['bow', 'unknown', 'great-sword']) click(type);
  assert.strictEqual(JSON.stringify(state), before, '미지원·동일 무기군은 상태를 바꾸면 안 됩니다');
  vm.runInContext('globalThis.typeTestSave = bdSave; globalThis.typeTestRender = bdRender; bdSave = () => {}; bdRender = () => {};', ctx);
  try {
    const other = JSON.stringify(state.builds[1]);
    click('long-sword');
    assert.strictEqual(b.w, 'a-somna');
    assert.strictEqual(b.wt, 'long-sword');
    assert.strictEqual(b.st, 0);
    assert.strictEqual(JSON.stringify(state.builds[1]), other);
    b.w = null; open(0); click('bow');
    assert.strictEqual(b.w, null);
    assert.strictEqual(b.wt, 'bow');
  } finally {
    vm.runInContext('bdSave = typeTestSave; bdRender = typeTestRender;', ctx);
  }
});

check('장비 목록은 몬스터·이벤트·기본 소재별 가나다순이고 검색·아이콘 표시에도 유지한다', () => {
  const sorted = [...BUILD.sets].sort((a, b) => a.g - b.g || a.name.localeCompare(b.name, 'ko'));
  const keys = list => list.map(s => s.key).join(',');
  const before = JSON.stringify(BUILD);
  assert.strictEqual(keys(vm.runInContext('bdListSets()', ctx)), keys(sorted));
  // 고유 이름이 있는 이벤트 무기는 무기 이름으로 보이고, 그 이름으로 이벤트 묶음 안에서 정렬된다.
  const label = (k, wt) => vm.runInContext('bdSetLabel', ctx)(BUILD.sets.find(s => s.key === k), wt);
  assert.strictEqual([['winter-26', 'shield-sword'], ['winter-25', 'dual-blades'], ['winter-25', 'bow'], ['summer-26', 'gunlance'], ['spring-26', 'light-gun'], ['halloween-25', 'hunting-horn'],
    ['halloween-24', 'long-sword'], ['mr-beast', 'shield-sword'], ['carnival-26', 'bow'], ['hope', 'bow'], ['espi', 'bow'], ['halloween-24', undefined]].map(x => label(...x)).join(),
    '스노우툴,트윈리스,랩핑애로우,트로피컬캐논,로즈어썰트,스컬휘슬,데스퍼레이션,MrBeast 소드,카니발26,호프,에스피나스,할로윈24');
  const sortedFor = wt => [...BUILD.sets].sort((a, b) => a.g - b.g || label(a.key, wt).localeCompare(label(b.key, wt), 'ko'));
  // 아종·희소종은 원종 바로 뒤에 이어진다.
  sorted.forEach((s, i) => { const m = /^(.+) (아종|희소종)$/.exec(s.name); if (m) assert.ok(sorted[i - 1].name.startsWith(m[1]), s.name); });
  // 자동빌드 계산이 쓰는 순서는 공식 순번 그대로 둔다.
  assert.strictEqual(keys(vm.runInContext('bdOrderedSets()', ctx)), keys([...BUILD.sets].sort((a, b) => a.o - b.o || a.g - b.g || a.u - b.u || a.id - b.id)));
  const save = vm.runInContext('({ state: bdState, pick: bdPick, sk: bdGearSk, wf: bdGearWf, bulkSk: bdBulkSk })', ctx);
  ctx.orderTestSave = save;
  try {
    vm.runInContext('bdState = { builds: [bdNewBuild()] }; bdGearWf = null; bdBulkSk = [];', ctx);
    const armor = sorted.filter(s => Object.keys(s.pieces).length);
    assert.strictEqual(keys(bdBulkRows('').map(r => r.s)), keys(armor));
    // 스킬 일치 개수가 같으면 목록 순서, 다르면 일치 개수를 우선한다.
    vm.runInContext('bdBulkSk = [{ s: "록온", c: "a" }, { s: "반동 경감", c: "b" }];', ctx);
    const skillRows = bdBulkRows('');
    assert.ok(skillRows.length);
    for (let i = 1; i < skillRows.length; i++) {
      const a = skillRows[i - 1], b = skillRows[i];
      assert.ok(a.n >= b.n);
      if (a.n === b.n) assert.ok(sorted.indexOf(a.s) < sorted.indexOf(b.s));
    }
    for (const target of ['weapon', ...BUILD.parts.map(p => p.k)]) {
      for (const type of target === 'weapon' ? BUILD.weaponTypes.map(w => w.k) : ['shield-sword']) {
        const expected = (target === 'weapon' ? sortedFor(type) : sorted).filter(s => target === 'weapon' ? s.weapons.some(w => w.t === type) : s.pieces[target]);
        for (const on of [true, false]) {
          vm.runInContext(`bdPick = { kind: "gear", bi: 0, target: ${JSON.stringify(target)} }; bdState.builds[0].wt = ${JSON.stringify(type)}; bdGearSk = ${on}; bdFillGear("");`, ctx);
          const rendered = () => [...els['#bd-modal-body'].innerHTML.matchAll(/data-v="([^"]+)"/g)].map(m => m[1]);
          assert.strictEqual(rendered().join(','), keys(expected), `${target}/${type}/${on}`);
          vm.runInContext('bdFillGear("리오")', ctx);
          const filtered = rendered();
          assert.ok(filtered.length);
          assert.deepStrictEqual(filtered, expected.filter(s => filtered.includes(s.key)).map(s => s.key));
        }
      }
    }
    assert.strictEqual(JSON.stringify(BUILD), before, '정렬하면서 원본 데이터 변경');
  } finally {
    vm.runInContext('bdState = orderTestSave.state; bdPick = orderTestSave.pick; bdGearSk = orderTestSave.sk; bdGearWf = orderTestSave.wf; bdBulkSk = orderTestSave.bulkSk;', ctx);
    delete ctx.orderTestSave;
  }
});

/* 이 검사는 $ 를 바꿔치기하므로 맨 마지막에 둡니다. */
check('스킬 표시를 끄면 같은 목록이 아이콘 격자가 된다', () => {
  const out = {};
  ctx.esc = String;                 // app.js 것. 여기서는 그대로 돌려주면 됩니다.
  ctx.$ = sel => ({
    hidden: true, value: '', addEventListener() {}, setAttribute() {}, classList: { toggle() {} },
    set innerHTML(v) { out[sel] = v; },
    set textContent(v) { out[sel + '/text'] = v; },
  });
  vm.runInContext('bdState = { builds: [bdNewBuild()], detail: false }; bdPick = { kind: "gear", bi: 0, target: "helm" };', ctx);
  const fill = on => {
    vm.runInContext(`bdGearSk = ${on}; bdFillGear("")`, ctx);
    return out['#bd-modal-body'];
  };
  const on = fill(true), off = fill(false);
  const items = h => (h.match(/data-v="/g) || []).length;
  assert.ok(items(on) > 10, '목록이 비었습니다');
  assert.strictEqual(items(on), items(off), '스킬을 끄면 고를 수 있는 방어구 수가 달라집니다');
  assert.ok(on.includes('bd-ls') && !on.includes('bd-list grid'), '스킬 켬이 지금까지의 목록이 아닙니다');
  assert.ok(off.includes('bd-list grid') && !off.includes('bd-ls'), '스킬 끔이 아이콘 격자가 아닙니다');
  /* 격자는 소재 구분 없이 통으로 봅니다 — 머리글이 줄을 끊으면 한 화면에 덜 들어갑니다. */
  assert.ok(on.includes('bd-gh') && !off.includes('bd-gh'), '격자에 소재 머리글이 남아 있습니다');
});

// 2026-12-09 업데이트. 몬스터 3종은 공식 자료(2026-12-23, 수작업 값과 대조 후 전환·키 유지), 동계 축제26은 수작업 등록.
check('12/09 신규 장비: 타마미츠네 희소종·디노발드 아종·다이묘자자미·동계 축제26', () => {
  const set = k => BUILD.sets.find(s => s.key === k);
  assert.deepStrictEqual(['s-mizu', 'a-glav', 'daim', 'winter-26'].map(k => [set(k).weapons.length, Object.keys(set(k).pieces).length]), [[14, 5], [14, 5], [12, 5], [1, 0]]);
  assert.ok(set('s-mizu').weapons.every(w => w.atk === 2168 && w.e === '불' && w.ele === 760 && w.crit === 20));
  const glav = set('a-glav').weapons;
  assert.ok(glav.filter(w => /gun$/.test(w.t)).every(w => w.atk === 2698 && !w.e && w.crit === -30));
  assert.ok(glav.filter(w => !/gun$/.test(w.t)).every(w => w.atk === 2127 && w.e === '마비' && w.ele === 596));
  const daim = set('daim');
  assert.ok(!daim.weapons.some(w => ['hammer', 'charge-blade'].includes(w.t)), '해머·차지액스 없음');
  const wsk = t => bdWSkills(daim, daim.weapons.find(w => w.t === t)).map(x => x.s + x.lv).join();
  assert.deepStrictEqual(['shield-sword', 'lance', 'heavy-gun', 'hunting-horn', 'bow'].map(wsk), ['견수공세1,추격1', '견수공세1', '견수공세1', '강갑신2,추격1', '강갑신2']);
  assert.strictEqual(set('winter-26').weapons[0].styleSelectable, true);
  assert.strictEqual(set('winter-26').weapons[0].name, '스노우툴');
  assert.ok(['s-mizu', 'a-glav', 'daim'].every(k => set(k).weapons.every(w => w.officialId) && !Object.values(set(k).pieces).some(p => p.name.startsWith(set(k).name))), '공식 이름');
  assert.strictEqual(glav.find(w => w.t === 'light-gun').x.join(), '마비탄 3,관통탄 3', '번들(참렬탄)이 아니라 공식 탄');
  assert.strictEqual(set('diab').weapons.find(w => w.t === 'hunting-horn').x.join(), '진동 무효,청각 보호【대】,공격력UP【소】', '듀얼호른 공식 연주');
  assert.ok(!/[\u4e00-\u9fff]/.test(JSON.stringify(BUILD)), '번역 안 된 이름이 남았습니다 (SKILL_ALIAS)');
  // 신규 스킬은 설명만 있고 점수 없음. 견수공세(나우칼 80%)·힘 모으기【마비】(마비 횟수별)는 반영 (2026-12-28 사용자).
  for (const n of ['표적이 될 각오', '천안', '강갑신', '중순격']) {
    const rows = bdSkillLevels(n);
    assert.ok(rows && rows.length === { '표적이 될 각오': 1, 천안: 1, 강갑신: 3, 중순격: 5 }[n], n);
    assert.ok(rows.every(([lv, d]) => vm.runInContext('bdEffects', ctx)(d, n, { t: 'lance', x: [] }).length === 0), `${n} 점수 없음`);
  }
  const steadfast = { ...vm.runInContext('bdNewBuild', ctx)(), w: 'daim', wt: 'lance', mail: 'daim', greaves: 'daim' };
  const onOff = [true, false].map(on => vm.runInContext('bdStats', ctx)({ ...steadfast, cond: { 견수공세: on } }));
  assert.deepStrictEqual(onOff.map(x => +x.co.F.toFixed(2)), [1.24, 1], '견수공세 5 = 30% × 80%');
  assert.strictEqual(onOff[0].score, 3323, '나우칼 3324와 반올림 차이만');
  assert.strictEqual(vm.runInContext("bdIcon('daim')", ctx), 'assets/monster/daim.png', '사용자 제공 아이콘 (2026-12-13)');
  assert.strictEqual(vm.runInContext("bdIcon('winter-26')", ctx), 'assets/monster/winter-26.png');
});

// 2026-12-09 집중 최대 5→3: 장비 레벨도 최대치로 자른다 (카니발26 대검·해머·활 집중 5 → 3, 사용자 게임 확인).
check('장비 스킬 레벨은 스킬 최대치를 넘지 않는다 (집중 최대 3)', () => {
  assert.strictEqual(BUILD.maxLv['집중'], 3);
  assert.ok(['집중', '점프 철인', '견수공세'].every(n => !vm.runInContext('SKILLDESC_MANUAL', ctx)[n]), '공식 설명으로 옮긴 스킬의 임시 설명 잔존');
  for (const t of ['great-sword', 'hammer', 'bow'])
    assert.deepStrictEqual(BUILD.sets.find(s => s.key === 'carnival-26').weapons.find(w => w.t === t).sk.find(k => k.s === '집중').lv, 3, t);
  for (const s of BUILD.sets) for (const k of [...Object.values(s.pieces).flatMap(p => p.skills), ...s.weaponSkills, ...s.weapons.flatMap(w => w.sk || [])])
    if (BUILD.maxLv[k.s]) assert.ok(k.lv <= BUILD.maxLv[k.s], `${s.key} ${k.s} ${k.lv}`);
});

check('활 보정은 첫 Lv4와 집중을 별도로 계산하고 저장·공유한다 (3차지 ×1.25)', () => {
  const state = vm.runInContext('bdState', ctx);
  const set = { key: 'bow-eff-test', name: '활 테스트', pieces: {}, weaponSkills: [],
    weapons: [{ t: 'bow', atk: 3000, ele: 0, crit: 0, e: null,
      x: ['Lv1 관통', 'Lv1 관통', 'Lv4 연사', 'Lv4 연사'] }] };
  const b = { ...bdNewBuild(), w: set.key, wt: 'bow', st: 2 };
  BUILD.sets.push(set); state.builds.push(b); ctx.bowTestBuild = b;
  const stats = () => vm.runInContext('bdStats(bowTestBuild)', ctx);
  try {
    assert.strictEqual(b.bowEfficiency, false);
    assert.strictEqual(stats().score, 3750, '활 점수는 3차지 기준 ×1.25');
    assert.strictEqual(stats().bowCycle.charge, 2);
    assert.strictEqual(stats().bowCycle.current, 9);
    assert.strictEqual(stats().bowCycle.multiplier, 12 / 9 / 1.25, '2차지 사격은 3차지 보정이 빠짐');
    b.bowEfficiency = true;
    const rates = [0, .1, .2, .3];   // 집중 최대 5→3, 10/20/30% (2026-12-09 사용자)
    for (let lv = 0; lv <= 4; lv++) {
      set.weaponSkills = lv ? [{ s: '집중', lv }] : [];
      const s = stats(), rate = rates[Math.min(3, lv)];
      assert.strictEqual(s.bowCycle.current, 6 * (1 - rate) + 3);
      assert.strictEqual(s.score, Math.round(3750 * 12 / s.bowCycle.current / 1.25));
      assert.strictEqual(s.co.F, 1);
      assert.ok(!s.conds.some(c => c.sk === '집중'));
    }
    const html = vm.runInContext('bdCalc(bowTestBuild)', ctx);
    assert.ok(html.includes('<details><summary>') && html.includes('계산 근거</span>') && !html.includes('<details open'));
    assert.ok(html.includes('스타일:</strong> 강연사') && html.includes('2차지 · 연사 Lv4'));
    assert.ok(html.includes('×1.333') && html.includes('3750 → 5000점') && html.includes('3차지 보정 없음'));
    assert.strictEqual(bdParse(bdShareParam(b)).bowEfficiency, true);
    b.bowEfficiency = false;
    assert.strictEqual(bdParse(bdShareParam(b)).bowEfficiency, false);
    assert.strictEqual(stats().score, 3750);
    assert.ok(!vm.runInContext('bdCalc(bowTestBuild)', ctx).includes('<details>'));
    b.bowEfficiency = true; b.st = 0; set.weaponSkills = [];
    assert.strictEqual(stats().bowCycle.reference, 5.5);
    set.weapons[0].x = ['Lv1 연사', 'Lv2 연사', 'Lv3 연사', 'Lv4 확산'];
    assert.strictEqual(stats().bowCycle.charge, 3);
    assert.strictEqual(stats().score, 3750);
    b.st = 2;
    assert.strictEqual(stats().bowCycle.current, 12);
    assert.strictEqual(stats().score, 3750);
    set.weapons[0].x = ['Lv4 확산', 'Lv4 확산', 'Lv4 확산', 'Lv4 확산'];
    assert.strictEqual(stats().bowCycle.charge, 0);
    assert.strictEqual(stats().bowCycle.current, 3);
    b.st = 1;
    assert.ok(stats().bowCycle.reason);
    assert.strictEqual(stats().score, 3750);
    assert.ok(vm.runInContext('bdCalc(bowTestBuild)', ctx).includes(' disabled'));
    b.st = 2; set.weapons[0].x = ['Lv1 연사', 'Lv2 연사', 'Lv3 연사', 'Lv3 연사'];
    assert.ok(stats().bowCycle.reason);
    assert.strictEqual(stats().score, 3750);
    delete set.weapons[0].x;
    assert.ok(stats().bowCycle.reason);
    b.wt = 'hammer'; set.weapons[0].t = 'hammer';
    assert.strictEqual(stats().bowCycle, null);
    assert.ok(!vm.runInContext('bdCalc(bowTestBuild)', ctx).includes('bd-bow-eff'));
  } finally {
    BUILD.sets.pop(); state.builds.pop(); delete ctx.bowTestBuild;
  }
});

check('스타일20 지원 무기 전체의 자동 상승·파라미터·해제·공유', () => {
  const data = vm.runInContext('BD_STYLE_DATA', ctx);
  const stats = b => { ctx.styleTestBuild = b; return vm.runInContext('bdStats(styleTestBuild)', ctx); };
  try {
    for (const [key, record] of Object.entries(data.weapons)) {
      if (record.status !== 'supported') continue;
      const [set, type] = key.split(':'), profile = data.profiles[record.profile];
      const b = { ...bdNewBuild(), w: set, wt: type, st: 1, style20: true };
      for (const stat of ['atk', 'ele', 'crit']) {
        b.params = [10, 15, 20].map(lv => (profile.parameters[lv] || []).some(p => p.stat === stat) ? stat : null);   // 5강 최대(카니발26)는 칸 없음
        const got = stats(b).base;
        for (const k of ['atk', 'ele', 'crit']) assert.strictEqual(got[k], record.base[k] + profile.bonus20[k]
          + [10, 15, 20].reduce((sum, lv, i) => sum + (b.params[i] === k ? profile.parameters[lv].find(p => p.stat === k).value : 0), 0), key + ' ' + k);
      }
      const shared = bdParse(bdShareParam(b));
      assert.strictEqual(shared.style20, true);
      assert.strictEqual(JSON.stringify(shared.params), JSON.stringify(b.params));
      const on = JSON.stringify(stats(b).base);
      b.style20 = false;
      const off = stats(b).base, w = BUILD.sets.find(s => s.key === set).weapons.find(w => w.t === type);
      assert.deepStrictEqual(JSON.parse(JSON.stringify(off)), { atk: w.atk, ele: w.ele || 0, crit: w.crit || 0 });
      // 기본 스타일(st 0)로도 Lv20 강화치·파라미터가 그대로 적용된다 (2026-10-19).
      b.style20 = true; b.st = 0;
      assert.strictEqual(JSON.stringify(stats(b).base), on);
      // 예전 저장·공유의 '스타일만 선택'은 Lv20 적용으로 옮긴다.
      const legacy = { ...b, st: 1, style20: false };
      ctx.styleTestBuild = legacy; vm.runInContext('bdNormalizeParams(styleTestBuild)', ctx);
      assert.strictEqual(legacy.style20, true, key);
      assert.strictEqual(legacy.st, w.styleSelectable === false ? 0 : 1, key);
    }
    const b = { ...bdNewBuild(), w: 'spring-26', wt: 'light-gun', st: 1, style20: true, params: ['atk', 'crit', 'ele'] };
    stats(b); vm.runInContext('bdNormalizeParams(styleTestBuild)', ctx);
    assert.strictEqual(JSON.stringify(b.params), '["atk",null,null]');
    const old = bdParse(bdShareParam(bdNewBuild()));
    assert.strictEqual(old.style20, false);
    assert.strictEqual(JSON.stringify(old.params), '[null,null,null]');
  } finally { delete ctx.styleTestBuild; }
});

check('스타일 회심은 공격 증강【회심】에 포함되고 스킬 회심은 제외', () => {
  const data = vm.runInContext('BD_STYLE_DATA', ctx), state = vm.runInContext('bdState', ctx);
  const record = data.weapons['puke:shield-sword'];
  const set = { key: 'style-crit-test', name: '스타일 회심 테스트', pieces: {},
    weaponSkills: [{ s: '공격 증강【회심】', lv: 1 }, { s: '간파', lv: 5 }],
    weapons: [{ t: 'shield-sword', atk: 1912, ele: 417, crit: 0, e: '독' }] };
  BUILD.sets.push(set); data.weapons[set.key + ':shield-sword'] = record;
  const b = { ...bdNewBuild(), w: set.key, st: 1, style20: true, params: ['crit', 'crit', 'crit'] };
  state.builds.push(b); ctx.styleCritBuild = b;
  try {
    const got = vm.runInContext('bdStats(styleCritBuild)', ctx);
    assert.strictEqual(got.base.crit, 30);
    assert.strictEqual(got.co.A, 30 * 8);
    assert.strictEqual(got.now.crit, 70);
    b.params = ['atk', 'atk', 'atk'];
    assert.strictEqual(vm.runInContext('bdStats(styleCritBuild).co.A', ctx), 0);
  } finally { BUILD.sets.pop(); state.builds.pop(); delete data.weapons[set.key + ':shield-sword']; delete ctx.styleCritBuild; }
});

check('스타일 미지원·미확인 무기는 버튼과 직접 선택 경로를 막는다', () => {
  const data = vm.runInContext('BD_STYLE_DATA', ctx), state = vm.runInContext('bdState', ctx);
  for (const status of ['unsupported', 'unknown']) {
    const [key] = Object.entries(data.weapons).find(([key, r]) => {
      const [set, type] = key.split(':');
      const weapon = BUILD.sets.find(s => s.key === set)?.weapons.find(w => w.t === type);
      return r.status === status && !weapon?.styleSelectable;
    });
    const [set, type] = key.split(':'), b = { ...bdNewBuild(), w: set, wt: type, st: 1 };
    state.builds.push(b); ctx.unsupportedBuild = b;
    try {
      const html = vm.runInContext('bdCard(unsupportedBuild, 0)', ctx);
      assert.ok(/data-style="0" disabled/.test(html));
      const before = vm.runInContext('bdPick', ctx);
      vm.runInContext('bdOpenStyle(bdState.builds.length - 1)', ctx);
      assert.strictEqual(vm.runInContext('bdPick', ctx), before);
      vm.runInContext('bdNormalizeParams(unsupportedBuild)', ctx);
      assert.strictEqual(b.st, 0);
      assert.strictEqual(bdParse(bdShareParam({ ...b, st: 2 })).st, 0);
    } finally { state.builds.pop(); delete ctx.unsupportedBuild; }
  }
});

check('출처 미반영 스타일강화는 사용자 확인값(style-manual.json)으로 열린다: 디아블로스 아종', () => {
  const manual = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'style-manual.json'), 'utf8'))['b-diab'];
  for (const weapon of BUILD.sets.find(s => s.key === 'b-diab').weapons) {
    assert.ok(weapon.styleSelectable, weapon.t);
    ctx.manualStyleBuild = { ...bdNewBuild(), w: 'b-diab', wt: weapon.t, st: 1, style20: true, params: ['atk', 'crit', 'atk'] };
    try {
      const info = vm.runInContext('bdStyleInfo(manualStyleBuild)', ctx), base = vm.runInContext('bdWeaponBase(manualStyleBuild)', ctx);
      assert.ok(info.selectable && info.active, weapon.t);
      assert.deepStrictEqual(JSON.parse(JSON.stringify(info.profile.bonus20)), manual.bonus20);
      assert.strictEqual(base.atk, weapon.atk + 204 + 200);
      assert.strictEqual(base.crit, weapon.crit + 10);
    } finally { delete ctx.manualStyleBuild; }
  }
});

// 맞는 기존 프로필이 없는 사용자 확인값은 manual:키 프로필로 연다 (2026-11-14 나르가쿠르가, 구간마다 +10/+14/+17/+21 × 4 = +248).
check('출처와 다른 사용자 확인 스타일강화는 전용 프로필로 열린다: 나르가쿠르가', () => {
  for (const weapon of BUILD.sets.find(s => s.key === 'narg').weapons) {
    assert.ok(weapon.styleSelectable, weapon.t);
    ctx.manualStyleBuild = { ...bdNewBuild(), w: 'narg', wt: weapon.t, st: 1, style20: true, params: ['atk', 'crit', 'crit'] };
    try {
      const info = vm.runInContext('bdStyleInfo(manualStyleBuild)', ctx), base = vm.runInContext('bdWeaponBase(manualStyleBuild)', ctx);
      assert.ok(info.selectable && info.active, weapon.t);
      assert.strictEqual(base.atk, weapon.atk + 248 + 100);
      assert.strictEqual(base.crit, weapon.crit + 20);
    } finally { delete ctx.manualStyleBuild; }
  }
});

// 5강까지만 열리는 스타일 (2026-11-18 카니발26: 1~4강 +6/+9/+10/+13 = +38, 5강 스타일 선택, 파라미터 없음).
check('최대 5강 스타일강화: 카니발26은 Lv5 적용으로 +38, 파라미터 칸은 꺼진다', () => {
  for (const weapon of BUILD.sets.find(s => s.key === 'carnival-26').weapons) {
    ctx.manualStyleBuild = { ...bdNewBuild(), w: 'carnival-26', wt: weapon.t, st: 1, style20: true, params: ['atk', 'crit', 'atk'] };
    try {
      const [info, base] = ['bdStyleInfo(manualStyleBuild)', 'bdWeaponBase(manualStyleBuild)'].map(c => vm.runInContext(c, ctx));
      assert.ok(info.selectable && info.active && info.stylePick, weapon.t);
      assert.strictEqual(vm.runInContext('bdStyleLabel', ctx)(info), '스타일강화 Lv5 적용');
      assert.strictEqual(base.atk, weapon.atk + 38, '파라미터 없이 +38만');
      assert.strictEqual(base.crit, weapon.crit);
      assert.ok([0, 1, 2].every(i => !vm.runInContext('bdParamOpen', ctx)(info, i)));
    } finally { delete ctx.manualStyleBuild; }
  }
  ctx.manualStyleBuild = { ...bdNewBuild(), w: 'narg', wt: 'hammer', style20: true };
  try { assert.strictEqual(vm.runInContext('bdStyleLabel(bdStyleInfo(manualStyleBuild))', ctx), '스타일강화 Lv20 적용', '20강 무기는 그대로'); }
  finally { delete ctx.manualStyleBuild; }
});

// 2026-11-23 개방: 푸케푸케 아종(물 +100/+100), 리오레이아 아종 독 무기(+80/+56)·불 피리(+184/+124)·용 활(+244/+152).
check('푸케푸케 아종·리오레이아 아종 스타일강화 (사용자 확인값)', () => {
  const cases = [['c-puke', 'great-sword', 100, 100, 100], ['c-puke', 'bow', 100, 100, 100], ['p-rathi', 'long-sword', 80, 56, 50], ['p-rathi', 'charge-blade', 80, 56, 50],
    ['p-rathi', 'hunting-horn', 184, 124, 100], ['p-rathi', 'bow', 244, 152, 100]];
  for (const [w, wt, atk, ele, eleParam] of cases) {
    ctx.manualStyleBuild = { ...bdNewBuild(), w, wt, st: 1, style20: true, params: ['atk', 'ele', 'crit'] };
    try {
      const weapon = BUILD.sets.find(s => s.key === w).weapons.find(x => x.t === wt), base = vm.runInContext('bdWeaponBase(manualStyleBuild)', ctx);
      assert.ok(weapon.styleSelectable, wt);
      assert.deepStrictEqual(JSON.parse(JSON.stringify(base)), { atk: weapon.atk + atk + 100, ele: weapon.ele + ele + eleParam, crit: weapon.crit + 10 }, `${w} ${wt}`);
    } finally { delete ctx.manualStyleBuild; }
  }
});

check('공식 확인된 4종은 같은 몬스터 강화치로 스타일20 적용과 저장이 가능하다', () => {
  const cases = [
    ['rathi', 'great-sword', '발키리블레이드', 1817, 516],
    ['barr', 'charge-blade', '볼보로무당카', 2103, 0],
    ['barr', 'long-sword', '드래그로카스텔로', 2103, 0],
    ['puke', 'gunlance', '힐버건랜스', 1912, 417],
  ];
  for (const [set, type, name, atk, ele] of cases) {
    const b = { ...bdNewBuild(), w: set, wt: type, st: 1, style20: true };
    const weapon = BUILD.sets.find(s => s.key === set).weapons.find(w => w.t === type);
    assert.strictEqual(weapon.name, name);
    assert.strictEqual(weapon.atk, atk);
    assert.strictEqual(weapon.ele || 0, ele);
    assert.ok(weapon.officialId && weapon.styleSelectable);
    ctx.officialStyleBuild = b;
    try {
      const info = vm.runInContext('bdStyleInfo(officialStyleBuild)', ctx);
      assert.ok(info.selectable);
      assert.strictEqual(info.active, true);
      assert.strictEqual(info.profile, vm.runInContext(`bdStyleInfo({ w: '${set}', wt: 'shield-sword' }).profile`, ctx));
      vm.runInContext('bdNormalizeParams(officialStyleBuild)', ctx);
      assert.strictEqual(b.st, 1);
      assert.strictEqual(bdParse(bdShareParam(b)).st, 1);
      const html = vm.runInContext('bdCard(officialStyleBuild, 0)', ctx);
      assert.ok(!/data-style="0" disabled/.test(html));
      assert.ok(!/data-style20="0"[^>]* disabled/.test(html));
    } finally { delete ctx.officialStyleBuild; }
  }
});

check('기본 회심 필드가 없는 무기도 강화 회심은 상단에 표시한다', () => {
  const state = vm.runInContext('bdState', ctx), detail = state.detail;
  const b = { ...bdNewBuild(), w: 'puke', wt: 'shield-sword', st: 1,
    style20: true, params: ['crit', 'crit', 'crit'] };
  state.detail = true; ctx.critDisplayBuild = b;
  try {
    const html = vm.runInContext('bdCard(critDisplayBuild, 0)', ctx);
    assert.ok(/class="cr"[^]*?<b>\+30%<\/b>/.test(html));
    b.style20 = false;
    const off = vm.runInContext('bdCard(critDisplayBuild, 0)', ctx);
    assert.ok(!off.includes('<b>+30%</b>'));
    assert.strictEqual(vm.runInContext('bdStats(critDisplayBuild).base.crit', ctx), 0);
  } finally { state.detail = detail; delete ctx.critDisplayBuild; }
});

check('무기군 필터는 원래 빌드 첨자와 전체 저장 목록을 보존한다', () => {
  const before = vm.runInContext('bdState', ctx);
  const previousSelector = ctx.$;
  ctx.$ = sel => { const el = $stub(sel); el.setAttribute = () => {}; return el; };
  try {
    vm.runInContext('bdState = { builds: [bdNewBuild(), { ...bdNewBuild(), wt: "bow" }, { ...bdNewBuild(), wt: "hammer" }, { ...bdNewBuild(), wt: "bow" }], detail: false }; bdWeaponFilter = "bow";', ctx);
    assert.strictEqual(JSON.stringify(vm.runInContext('bdVisibleBuilds().map(x => x.bi)', ctx)), '[1,3]');
    vm.runInContext('bdRender()', ctx);
    assert.ok(els['#bd-cards'].innerHTML.includes('data-build-index="3"'));
    assert.ok(!els['#bd-cards'].innerHTML.includes('data-build-index="0"'));
    assert.strictEqual(vm.runInContext('bdState.builds.length', ctx), 4);
    vm.runInContext('bdFillList()', ctx);
    assert.strictEqual((els['#bd-modal-body'].innerHTML.match(/data-build-go=/g) || []).length, 4);
  } finally { ctx.$ = previousSelector; ctx.previousBuildState = before; vm.runInContext('bdState = previousBuildState; bdWeaponFilter = "";', ctx); delete ctx.previousBuildState; }
});

check('필터 상태에서 빌드 추가 시 기존 무기군으로 만들고 전체로 전환한다', () => {
  const before = vm.runInContext('bdState', ctx), previousSelector = ctx.$;
  ctx.$ = sel => { const el = $stub(sel); el.setAttribute = () => {}; return el; };
  try {
    vm.runInContext('bdState = { builds: [bdNewBuild(), { ...bdNewBuild(), wt: "bow" }], detail: false }; bdWeaponFilter = "bow";', ctx);
    handlers['#bd-add:click']();
    assert.strictEqual(vm.runInContext('bdState.builds[0].wt', ctx), 'bow');
    assert.strictEqual(vm.runInContext('bdWeaponFilter', ctx), '');
    assert.strictEqual((els['#bd-cards'].innerHTML.match(/data-build-index=/g) || []).length, 3);
  } finally { ctx.$ = previousSelector; ctx.previousBuildState = before; vm.runInContext('bdState = previousBuildState; bdWeaponFilter = "";', ctx); delete ctx.previousBuildState; }
});

check('추천빌드 가져오기는 맨 앞에 추가하고 필터를 해제한다', () => {
  const before = vm.runInContext('bdState', ctx), drawn = vm.runInContext('bdDrawn', ctx), previousSelector = ctx.$;
  ctx.$ = sel => { const el = $stub(sel); el.setAttribute = () => {}; return el; };
  try {
    vm.runInContext('bdDrawn = true; bdState = { builds: [{ ...bdNewBuild(), n: "기존 빌드" }], detail: false }; bdWeaponFilter = "shield-sword";', ctx);
    ctx.importParam = bdShareParam({ ...bdNewBuild(), wt: 'bow' });
    assert.strictEqual(vm.runInContext('bdAdopt(importParam, "가져온 추천빌드")', ctx), true);
    assert.strictEqual(vm.runInContext('bdState.builds[0].n', ctx), '가져온 추천빌드');
    assert.strictEqual(vm.runInContext('bdState.builds[1].n', ctx), '기존 빌드');
    assert.strictEqual(vm.runInContext('bdWeaponFilter', ctx), '');
    assert.strictEqual((els['#bd-cards'].innerHTML.match(/data-build-index=/g) || []).length, 2);
  } finally {
    ctx.$ = previousSelector; ctx.previousBuildState = before; ctx.previousDrawn = drawn;
    vm.runInContext('bdState = previousBuildState; bdDrawn = previousDrawn; bdWeaponFilter = "";', ctx);
    delete ctx.previousBuildState; delete ctx.previousDrawn; delete ctx.importParam;
  }
});

check('모든 장비 세트에 아이콘이 있다 (이벤트 장비는 mhn.quest, 2026-10-23)', () => {
  const noIcon = vm.runInContext('BD_NOICON', ctx);
  const missing = BUILD.sets.map(s => s.key).filter(k => !noIcon.has(k) && !fs.existsSync(path.join(__dirname, '..', 'assets', 'monster', k + '.png')));
  assert.strictEqual(missing.join(', '), '', '아이콘 없음: node tools/fetch-icons.js');
});

console.log(fail ? `실패 ${fail}건` : '모두 통과');
process.exit(fail ? 1 : 0);
