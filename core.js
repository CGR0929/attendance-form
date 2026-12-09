// 출석인정허가원(hwpx) 읽기·만들기·횟수 계산. 화면 코드(index.html)와 분리해서 test.html로 검사한다.
const HP = 'http://www.hancom.co.kr/hwpml/2011/paragraph';
const MAX_PER_SUBJECT = 2;            // 학생 1명당 과목별 학기 최대 인정 횟수
const SUBJECT_ROWS = [5, 6, 7, 8, 9, 10, 11]; // 서식의 과목 줄(7줄 고정)
const WEEK = '일월화수목금토';
// 괄호 속 주제가 매번 달라도 같은 과목으로 세는 과목
const GROUPED_SUBJECTS = ['커리어디자인', '셀프디자인'];

// ---------- 날짜 ----------
const pad = n => String(n).padStart(2, '0');
const iso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
const parts = s => s.split('-').map(Number);
const toDate = s => { const [y, m, d] = parts(s); return new Date(y, m - 1, d); };
const fromDate = dt => iso(dt.getFullYear(), dt.getMonth() + 1, dt.getDate());
const weekday = s => WEEK[toDate(s).getDay()];
const md = s => { const [, m, d] = parts(s); return `${m}/${d}`; };
function daysBetween(a, b) { // a..b 포함
  const out = [];
  for (let dt = toDate(a); fromDate(dt) <= b; dt.setDate(dt.getDate() + 1)) out.push(fromDate(dt));
  return out;
}
// 1학기 3~8월, 2학기 9~2월
function semester(s) {
  const [y, m] = parts(s);
  return m >= 3 && m <= 8 ? `${y}-1` : m >= 9 ? `${y}-2` : `${y - 1}-2`;
}
const semesterLabel = k => `${k.slice(0, 4)}학년도 ${k.slice(5)}학기`;
const academicYear = s => { const [y, m] = parts(s); return m >= 3 ? y : y - 1; };

function subjectKey(name) {
  const s = name.replace(/\s/g, '');
  return GROUPED_SUBJECTS.find(g => s.startsWith(g)) || s;
}

// ---------- 서식 표 ----------
const kids = (el, name) => Array.from(el.children).filter(e => e.localName === name);

// 본문 큰 표(14줄). 결석사유 표가 이 표 안에 들어 있어 칸 주소가 겹치므로 바로 아래 줄·칸만 본다.
// 서식 판마다 칸 수가 달라(9칸·10칸) 제목 칸("학번", "과목명"…)을 찾아 열 위치를 정한다.
function mainTable(doc) {
  const tbl = Array.from(doc.getElementsByTagNameNS(HP, 'tbl')).find(t => t.getAttribute('rowCnt') === '14');
  if (!tbl) throw new Error('서식 표(14줄)를 찾지 못했어요');
  const cells = new Map();
  for (const tr of kids(tbl, 'tr')) for (const tc of kids(tr, 'tc')) {
    const a = kids(tc, 'cellAddr')[0];
    cells.set(`${a.getAttribute('rowAddr')},${a.getAttribute('colAddr')}`, tc);
  }
  const find = (row, label) => {
    for (const [k, tc] of cells) {
      const [r, c] = k.split(',').map(Number);
      if (r === row && cellText(tc).replace(/[\s*]/g, '').startsWith(label)) return c;
    }
    throw new Error(`서식에서 "${label}" 칸을 찾지 못했어요`);
  };
  const col = {
    grade: find(0, '학년'), id: find(0, '학번'), cls: find(0, '반'), name: find(0, '성명'),
    subject: find(4, '과목명'), prof: find(4, '담당교수'), day: find(4, '수업일'), time: find(4, '수업시간'), note: find(4, '비고'),
  };
  const cell = (r, c) => {
    if (!cells.has(`${r},${c}`)) throw new Error(`서식 칸(${r}줄 ${c}칸)이 없어요`);
    return cells.get(`${r},${c}`);
  };
  return { cell, col };
}

const paras = tc => kids(kids(tc, 'subList')[0], 'p');
// 한 칸 안에서 줄이 나뉜 글자(예: "셀프디자인(" + "이미지 퍼스널리티)")는 이어 붙인다
const cellText = tc => paras(tc).map(p => p.textContent).join('').trim();

// 칸·문단 안 글자를 text 하나로 바꾼다(첫 글자 조각에 넣고 나머지 조각은 지움). text가 비면 글자 조각을 모두 지운다.
function replaceText(el, text) {
  const ts = Array.from(el.getElementsByTagNameNS(HP, 't'));
  if (!text) return ts.forEach(t => t.remove());
  if (!ts.length) return;
  ts[0].textContent = text;
  ts.slice(1).forEach(t => t.remove());
}

const cellsOf = tbl => kids(tbl, 'tr').flatMap(tr => kids(tr, 'tc')).map(tc => {
  const a = kids(tc, 'cellAddr')[0];
  return { tc, r: +a.getAttribute('rowAddr'), c: +a.getAttribute('colAddr') };
});

// 틀로 쓰는 서식은 지난 학생 것이라, 학생 칸 말고도 남아 있을 수 있는 것을 비운다:
// 결석사유 체크, 결재 칸, 신청일·신청자 줄
function cleanTemplate(doc, cell, year) {
  const tbls = Array.from(doc.getElementsByTagNameNS(HP, 'tbl'));
  const reason = tbls.find(t => t.getAttribute('rowCnt') === '6');
  if (reason) for (const { tc, r, c } of cellsOf(reason)) if (r >= 1 && (c === 0 || c === 4)) replaceText(tc, '□');
  const sign = tbls.find(t => t.getAttribute('rowCnt') === '2');
  if (sign) for (const { tc, r, c } of cellsOf(sign)) if (r === 1 && c >= 2) replaceText(tc, '');
  for (const p of paras(cell(12, 0))) {
    const s = p.textContent;
    if (/신\s*청\s*자/.test(s)) replaceText(p, '신  청  자:                   (인)');
    else if (/년.*월.*일/.test(s)) replaceText(p, `${year}년      월      일`);
  }
}

function setCellText(tc, text) {
  const [first, ...rest] = paras(tc);
  rest.forEach(p => p.remove());
  const [run, ...extra] = kids(first, 'run');
  extra.forEach(r => r.remove());
  kids(run, 't').forEach(t => t.remove());
  if (text) {
    const t = run.ownerDocument.createElementNS(HP, 'hp:t');
    t.textContent = text;
    run.appendChild(t);
  }
}

// "2026년  12 월 7 일  월요일   ～  12 월 22 일  화요일 ..."
function parsePeriod(text) {
  const m = text.match(/(\d{4})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일(?:[^～~]*[～~]\s*(?:(\d{4})\s*년\s*)?(\d{1,2})\s*월\s*(\d{1,2})\s*일)?/);
  if (!m) return null;
  const y = +m[1], start = iso(y, +m[2], +m[3]);
  if (!m[5]) return { start, end: start };
  const ey = m[4] ? +m[4] : (+m[5] < +m[2] ? y + 1 : y);
  return { start, end: iso(ey, +m[5], +m[6]) };
}

// 수업일 칸: "12/8", "12/8, 12/9" 같은 날짜이거나, 기간 서식이면 "월" 같은 요일 → 기간 안의 실제 날짜로 펼친다
function expandDay(day, period) {
  const [sy, sm] = parts(period.start), [ey] = parts(period.end);
  const dates = [...day.matchAll(/(\d{1,2})\s*\/\s*(\d{1,2})/g)]
    .map(([, m, d]) => iso(+m < sm ? ey : sy, +m, +d));
  if (dates.length) return dates;
  const wds = [...day].filter(ch => '월화수목금토일'.includes(ch));
  if (wds.length) return daysBetween(period.start, period.end).filter(s => wds.includes(weekday(s)));
  return period.start === period.end ? [period.start] : [];
}

function parseFormXml(xml, file) {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const { cell, col } = mainTable(doc);
  const t = (r, c) => cellText(cell(r, c));
  const period = parsePeriod(t(3, 1));
  if (!period) throw new Error(`결석기간을 읽지 못했어요: "${t(3, 1)}"`);
  const form = {
    file, grade: t(1, col.grade), id: t(1, col.id).replace(/\s/g, ''), cls: t(1, col.cls), name: t(1, col.name).replace(/\s/g, ''),
    ...period, rows: [], problems: [],
  };
  // red: 횟수에서 빠지거나 따로 세어지는 문제, 아니면 내용만 확인
  const issue = (red, msg) => form.problems.push({ red, msg });
  if (!form.id) issue(true, '학번 칸이 비어 있어요 (이 학생의 다른 서식과 따로 세어져요)');
  const blankInfo = [['성명', form.name], ['학년', form.grade], ['반', form.cls]].filter(([, v]) => !v).map(([k]) => k);
  if (blankInfo.length) issue(false, `${blankInfo.join('·')} 칸이 비어 있어요`);
  const said = t(3, 1).match(/\(\s*(\d+)\s*일\s*간\s*\)/), n = daysBetween(period.start, period.end).length;
  if (said && +said[1] !== n) issue(false, `결석기간이 ${n}일인데 "(${said[1]}일간)"으로 적혀 있어요`);
  SUBJECT_ROWS.forEach((r, i) => {
    const subject = t(r, col.subject), prof = t(r, col.prof), day = t(r, col.day), time = t(r, col.time);
    if (!subject) {
      if (prof || day || time) issue(true, `${i + 1}번째 과목 줄에 과목명이 없어 횟수에서 빠졌어요 (${[prof, day, time].filter(Boolean).join(' · ')})`);
      return;
    }
    const dates = expandDay(day, period);
    if (!dates.length) issue(true, day ? `${subject}: 수업일 "${day}"을 날짜로 바꾸지 못해 횟수에서 빠졌어요` : `${subject}: 수업일 칸이 비어 있어 횟수에서 빠졌어요`);
    else if (dates.some(d => d < period.start || d > period.end)) issue(false, `${subject}: 수업일 "${day}"이 결석기간 밖이에요`);
    const blank = [['담당교수', prof], ['수업일', day || !dates.length], ['수업시간', time]].filter(([, v]) => !v).map(([k]) => k);
    if (blank.length) issue(false, `${subject}: ${blank.join('·')} 칸이 비어 있어요`);
    form.rows.push({ subject, key: subjectKey(subject), prof, day, time, dates });
  });
  if (!form.rows.length) issue(true, '과목이 하나도 없어 횟수에 안 들어가요');
  return form;
}

// ---------- 확인이 필요한 서식 ----------
// 파일 이름에서 성명·월·날짜를 읽는다. 예: "10월/2026학년도 10월 출석인정허가원 양식(홍길동 ,14일).hwpx",
// "3월/2026학년도 출석인정허가원_홍길동(17~20).hwpx", "(홍길동 ,23,24,25일)", "(홍길동 ,11월30일~12월2일)"
function fileNameInfo(path) {
  const segs = path.split('/');
  const base = segs.pop().replace(/\.hwpx?$/i, '').replace(/\s*\(\d+\)\s*$/, ''); // 끝의 " (2)"는 같은 이름 피하려 붙인 번호
  const month = +((base.match(/(\d{1,2})\s*월/) || (segs.at(-1) || '').match(/^(\d{1,2})\s*월/) || [])[1] || 0);
  const rest = base.replace(/\d+\s*학년도|\d+\s*월|출석\s*인정\s*허가원|양식/g, ' ');
  const name = (rest.match(/[가-힣]{2,5}/) || [''])[0];
  const paren = [...base.matchAll(/\(([^()]*)\)/g)].at(-1);
  const days = paren ? [...paren[1].replace(/\d+\s*월/g, ' ').matchAll(/\d+/g)].map(m => +m[0]) : [];
  return { name, month, days };
}

const span = f => f.start === f.end ? md(f.start) : `${md(f.start)}~${md(f.end)}`;

// 값이 다른 서식들 가운데 수가 적은 쪽(수가 같으면 모두)과, 그 서식에서 본 다른 값들
function minority(list, key) {
  const groups = new Map();
  for (const f of list) groups.set(key(f), [...(groups.get(key(f)) || []), f]);
  if (groups.size < 2) return [];
  const top = Math.max(...[...groups.values()].map(g => g.length));
  const tie = [...groups.values()].every(g => g.length === top);
  return list.filter(f => tie || groups.get(key(f)).length < top).map(f => [f, [...groups.keys()].filter(v => v !== key(f))]);
}

// 폴더 전체를 보고 고칠 서식을 모은다 → [{ file, red, msg }]
function checkForms(forms, failed) {
  const out = [], add = (file, red, msg) => out.push({ file, red, msg });
  const q = vs => vs.map(v => `"${v || '빈칸'}"`).join(', ');
  for (const { file, error } of failed) add(file, true, /[가-힣]/.test(error) ? error : `파일을 열 수 없어요(깨졌거나 hwpx가 아님): ${error}`);
  for (const f of forms) {
    for (const p of f.problems) add(f.file, p.red, p.msg);
    const fn = fileNameInfo(f.file);
    if (fn.name && f.name && fn.name !== f.name) add(f.file, true, `파일 이름은 "${fn.name}"인데 서식 성명은 "${f.name}"이에요 (지금은 ${f.name} 횟수로 세었어요)`);
    const [, sm, sd] = parts(f.start), [, em] = parts(f.end);
    const inPeriod = new Set(daysBetween(f.start, f.end).map(d => parts(d)[2]));
    const badMonth = fn.month && fn.month !== sm && fn.month !== em;
    const badDays = fn.days.length && !(fn.days.includes(sd) && fn.days.every(d => inPeriod.has(d)));
    if (badMonth || badDays) {
      const said = [fn.month && `${fn.month}월`, fn.days.length && `${fn.days.join(',')}일`].filter(Boolean).join(' ');
      add(f.file, false, `파일 이름·폴더의 날짜(${said})와 서식 결석기간(${span(f)})이 달라요`);
    }
  }
  const byId = new Map(), byName = new Map();
  for (const f of forms) {
    if (f.id) byId.set(f.id, [...(byId.get(f.id) || []), f]);
    if (f.id && f.name) byName.set(f.name, [...(byName.get(f.name) || []), f]);
  }
  for (const [id, list] of byId) for (const [label, key] of [['성명', f => f.name], ['학년', f => f.grade], ['반', f => f.cls]])
    for (const [f, others] of minority(list, key)) add(f.file, false, `같은 학번(${id}) 서식 중 ${label}이 ${q(others)}인 것도 있어요`);
  for (const [name, list] of byName) for (const [f, others] of minority(list, f => f.id))
    add(f.file, true, `같은 이름(${name}) 서식 중 학번이 ${q(others)}인 것도 있어요. 동명이인이 아니면 학번을 고쳐 주세요 (지금은 따로 세어져요)`);
  const seen = new Map();
  for (const f of forms) for (const r of f.rows) for (const d of r.dates) {
    const k = `${studentKey(f)}|${r.key}|${d}`;
    if (!seen.has(k)) seen.set(k, { subject: r.subject, d, files: new Set() });
    seen.get(k).files.add(f.file);
  }
  for (const { subject, d, files } of seen.values()) if (files.size > 1) for (const file of files)
    add(file, false, `${md(d)} ${subject}: 다른 서식에도 같은 날짜로 있어요 (한 번만 셌어요) — ${[...files].filter(x => x !== file).join(', ')}`);
  return out;
}

const studentKey = f => f.id || f.name;

// 학생·학기·과목별로 날짜를 모은다. 같은 날짜가 여러 서식에 있으면 한 번만 센다(겹침은 따로 표시).
function tally(forms) {
  const map = new Map();
  for (const f of forms) for (const r of f.rows) for (const d of r.dates) {
    const k = `${studentKey(f)}|${semester(d)}|${r.key}`;
    if (!map.has(k)) map.set(k, { student: f, sem: semester(d), subject: r.key, prof: r.prof, dates: new Map() });
    const e = map.get(k);
    if (!e.dates.has(d)) e.dates.set(d, []);
    e.dates.get(d).push(f.file);
  }
  return map;
}
const countOf = (t, stuKey, date, subject) => {
  const e = t.get(`${stuKey}|${semester(date)}|${subjectKey(subject)}`);
  return e ? e.dates.size : 0;
};

// ---------- 서식 만들기 ----------
function periodText(start, end) {
  const [y, m1, d1] = parts(start), [, m2, d2] = parts(end);
  const n = daysBetween(start, end).length;
  return `${y}년  ${m1} 월 ${d1} 일  ${weekday(start)}요일   ～  ${m2} 월 ${d2} 일  ${weekday(end)}요일   (   ${n} 일간)`;
}

// 고른 (과목, 날짜)를 서식 줄로 묶는다. 한 과목이 여러 날이면 기존 서식처럼 수업일에 요일("월")을 쓴다.
function toFormRows(picks) {
  const groups = new Map();
  for (const p of [...picks].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))) {
    const k = `${p.subject}|${p.prof}|${p.time}`;
    if (!groups.has(k)) groups.set(k, { ...p, dates: [] });
    groups.get(k).dates.push(p.date);
  }
  return [...groups.values()].map(g => ({
    subject: g.subject, prof: g.prof, time: g.time,
    day: g.dates.length === 1 ? md(g.dates[0]) : [...new Set(g.dates.map(weekday))].join(','),
  }));
}

function fileNameFor(d) {
  const [, m1, d1] = parts(d.start), [, m2, d2] = parts(d.end);
  const days = d.start === d.end ? `${d1}일` : m1 === m2 ? `${d1}~${d2}일` : `${m1}월${d1}일~${m2}월${d2}일`;
  return `${academicYear(d.start)}학년도 ${m1}월 출석인정허가원 양식(${d.name} ,${days}).hwpx`;
}

// template: 폴더에 있는 기존 서식 하나(바이트). 학생 칸을 모두 새로 채우고 이전 학생이 담긴 미리보기는 지운다.
async function buildForm(template, d) {
  const zip = await JSZip.loadAsync(template);
  const xml = await zip.file('Contents/section0.xml').async('string');
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const { cell, col } = mainTable(doc);
  const set = (r, c, v) => setCellText(cell(r, c), v);
  const rows = toFormRows(d.picks);
  if (rows.length > SUBJECT_ROWS.length) throw new Error(`과목 줄이 ${rows.length}개예요. 서식에는 ${SUBJECT_ROWS.length}줄까지만 들어가요.`);
  cleanTemplate(doc, cell, parts(d.start)[0]);
  set(1, col.grade, d.grade); set(1, col.id, d.id); set(1, col.cls, d.cls); set(1, col.name, d.name);
  set(3, 1, periodText(d.start, d.end));
  SUBJECT_ROWS.forEach((r, i) => {
    const x = rows[i] || {};
    set(r, col.subject, x.subject || ''); set(r, col.prof, x.prof || ''); set(r, col.day, x.day || '');
    set(r, col.time, x.time || ''); set(r, col.note, '');
  });
  let out = new XMLSerializer().serializeToString(doc);
  const decl = xml.match(/^<\?xml[^>]*\?>/);
  if (decl && !out.startsWith('<?xml')) out = decl[0] + out;
  const noDirs = { createFolders: false }; // 원본처럼 폴더 항목 없이 파일만 둔다
  zip.file('Contents/section0.xml', out, noDirs);
  zip.remove('Preview/PrvImage.png');
  zip.file('Preview/PrvText.txt', `출석인정허가원\r\n${d.name} ${d.id} ${d.grade}학년 ${d.cls}반\r\n${periodText(d.start, d.end)}\r\n` +
    rows.map(x => `${x.subject} ${x.prof} ${x.day} ${x.time}`).join('\r\n'), noDirs);
  zip.file('mimetype', await zip.file('mimetype').async('string'), { compression: 'STORE' }); // 한글은 mimetype 무압축을 요구
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', mimeType: 'application/hwp+zip' });
}

async function readForm(bytes, file) {
  const zip = await JSZip.loadAsync(bytes);
  const sec = zip.file('Contents/section0.xml');
  if (!sec) throw new Error('hwpx 본문이 없어요');
  return parseFormXml(await sec.async('string'), file);
}
