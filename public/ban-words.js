/* 타이라이프 금지단어 · 주제별 금지 카테고리
   - 고객 화면(index.html)과 관리자 화면(admin.html)이 같이 씁니다.
   - 단어 앞에 ^ 를 붙이면 "낱말의 첫머리"에서만 걸립니다. (예: ^디시 → "디시 가봐"는 걸리고 "어디시죠"는 안 걸림)
   - 글자 사이에 . - _ * ~ 같은 기호를 끼워 넣어도 걸립니다. (예: 일.베)
   - 관리자 페이지 > 채팅 관리에서 카테고리를 켜고 끄거나 단어를 추가·삭제할 수 있습니다. */
(function () {
  const CATS = [
    { k: 'politics', lb: '🏛 정치', def: true,
      desc: '정당·정치인·진영 비하 표현. 정치 논쟁과 파벌 싸움을 막습니다. ("보수", "진보", "조국"처럼 일상 뜻이 있는 낱말은 넣지 않았습니다)',
      words: ['국민의힘', '국힘', '더불어민주당', '민주당', '더민주', '조국혁신당', '개혁신당', '정의당', '진보당', '새누리', '자유한국당', '한나라당', '열린우리당',
        '윤석열', '이재명', '문재인', '박근혜', '이명박', '노무현', '김건희', '한동훈', '이준석', '김대중', '박정희', '전두환',
        '^좌파', '^우파', '좌빨', '우빨', '좌좀', '수꼴', '빨갱이', '종북', '친북', '극우', '극좌', '좌익', '우익', '토착왜구',
        '대깨문', '문빠', '윤빠', '문재앙', '찢재명', '윤두창', '태극기부대', '1찍', '2찍', '이찍',
        '탄핵', '계엄', '부정선거', '^총선', '^대선', '여당', '야당', '국회의원', '정권교체', '촛불집회', '태극기집회'] },
    { k: 'hate', lb: '⚔️ 지역·성별·세대 갈등', def: true,
      desc: '지역 비하, 남녀 갈등, 세대·국적 혐오 표현. 편 가르기 싸움을 막습니다.',
      words: ['전라디언', '절라디언', '홍어족', '홍어놈', '개쌍도', '쌍도놈', '경상디언', '멍청도',
        '한남충', '한남유충', '한남새끼', '김치녀', '김치남', '된장녀', '메갈', '워마드', '페미', '맘충', '보슬아치', '보빨', '냄저',
        '자들자들', '재기해', '삼일한', '여혐', '남혐', '이대남', '이대녀', '영포티', '퐁퐁남', '설거지론', '도태남', '도태녀',
        '틀딱', '틀니딱딱', '급식충', '노인충',
        '짱깨', '짱개', '쪽바리', '똥남아', '깜둥이', '개슬람', '착짱죽짱'] },
    { k: 'community', lb: '🌐 타 커뮤니티·유행어', def: true,
      desc: '디시·일베 등 다른 커뮤니티 이름과 그곳의 유행어. 타 커뮤니티 분쟁이 옮겨 오는 것을 막습니다.',
      words: ['디시인사이드', '^디시', '^디씨', '디시갤', 'dcinside', 'dc인사이드', '일베', '일간베스트', 'ilbe',
        '펨코', '에펨코리아', 'fmkorea', '루리웹', 'ruliweb', '더쿠', 'theqoo', '여성시대', '엠팍', '엠엘비파크', 'mlbpark',
        '클리앙', 'clien', '뽐뿌', 'ppomppu', '보배드림', '웃대', '웃긴대학', '오늘의유머', '개드립', '아카라이브', 'arca.live',
        '네이트판', '인스티즈', '메갈리아', '이토랜드', '가생이', '야갤', '주갤', '중갤', '해연갤',
        '노무노무', '^운지', '이기야', '슨상님', '땅크', '엠창', '고무통', '부엉이바위', '응디', '딱좋노'] },
    { k: 'profanity', lb: '🤬 욕설', def: false,
      desc: '심한 욕설과 초성 욕.',
      words: ['시발', '씨발', '씨바', '씨팔', '시팔', 'ㅅㅂ', 'ㅆㅂ', '병신', 'ㅂㅅ', '븅신', '지랄', 'ㅈㄹ', '좆', '존나', 'ㅈㄴ',
        '개새끼', '개새', '씹새', '씹년', '썅', '쌍년', '쌍놈', '미친놈', '미친년', '엿먹', '꺼져', '닥쳐', '염병', '니미', '느금마', '니애미',
        '창녀', '걸레년', 'fuck', 'shit', 'bitch', 'asshole'] },
    { k: 'ads', lb: '🎰 도박·불법·광고', def: false,
      desc: '도박 사이트, 불법 대출, 마약, 리딩방 같은 광고성 낱말.',
      words: ['토토', '바카라', '먹튀', '꽁머니', '총판', '충환전', '슬롯사이트', '카지노사이트', '파워볼', '홀짝',
        '대출', '급전', '대포통장', '필로폰', '히로뽕', '야바', '케타민', '엑스터시',
        '조건만남', '텔레문의', '텔문의', '수익보장', '리딩방'] }
  ];

  const SEP = '[.\\-_·~*!|/\\\\]{0,2}';              // 글자 사이에 끼워 넣는 기호 (띄어쓰기는 제외: 오탐이 많음)
  const escRe = c => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const body = w => Array.from(w).map(escRe).join(SEP);
  const clean = w => String(w == null ? '' : w).trim();

  function normCfg(cfg) {
    cfg = (cfg && typeof cfg === 'object') ? cfg : {};
    const out = { on: {}, add: {}, del: {}, block: !!cfg.block };
    CATS.forEach(c => {
      out.on[c.k] = (cfg.on && typeof cfg.on[c.k] === 'boolean') ? cfg.on[c.k] : c.def;
      out.add[c.k] = ((cfg.add && cfg.add[c.k]) || []).map(clean).filter(Boolean);
      out.del[c.k] = ((cfg.del && cfg.del[c.k]) || []).map(clean).filter(Boolean);
    });
    return out;
  }
  // 한 카테고리의 실제 적용 단어 (기본 단어 - 뺀 단어 + 추가 단어)
  function wordsOf(cfg, k) {
    const c = CATS.find(x => x.k === k); if (!c) return [];
    const n = normCfg(cfg), del = new Set(n.del[k]);
    const out = c.words.filter(w => !del.has(w));
    n.add[k].forEach(w => { if (!out.includes(w)) out.push(w); });
    return out;
  }
  function build(list) {
    const plain = [], start = [];
    list.forEach(w => { w = clean(w); if (!w) return; if (w[0] === '^') { if (w.length > 1) start.push(w.slice(1)); } else plain.push(w); });
    const byLen = (a, b) => b.length - a.length;      // 긴 낱말부터 맞춰야 "더불어민주당"이 통째로 가려짐
    const parts = [];
    if (start.length) parts.push('(?:(^|[^0-9A-Za-z가-힣])(' + start.sort(byLen).map(body).join('|') + '))');
    if (plain.length) parts.push('(' + plain.sort(byLen).map(body).join('|') + ')');
    return parts.length ? { re: new RegExp(parts.join('|'), 'gi'), hasStart: !!start.length } : null;
  }
  function scan(m, text, onHit) {
    if (!m || !text) return text;
    m.re.lastIndex = 0;
    return String(text).replace(m.re, function () {
      const a = arguments;
      const pre = m.hasStart ? (a[1] || '') : '';
      const word = m.hasStart ? (a[2] || a[3] || '') : (a[1] || '');
      return pre + onHit(word);
    });
  }
  const star = w => '★'.repeat(Array.from(w).length);

  /* custom: 관리자가 직접 넣은 금지단어(배열), cfg: 카테고리 설정
     반환: find(글) → {word, custom, cat} 또는 null / mask(글) → ★로 가린 글 / block: 카테고리 단어도 전송 차단할지 */
  function compile(custom, cfg) {
    const n = normCfg(cfg);
    const mCustom = build((custom || []).map(clean).filter(Boolean));
    const cats = CATS.filter(c => n.on[c.k]).map(c => ({ k: c.k, lb: c.lb, m: build(wordsOf(n, c.k)) })).filter(x => x.m);
    const first = (m, t) => { let hit = null; scan(m, t, w => { if (!hit) hit = w; return w; }); return hit; };
    return {
      block: n.block,
      find(t) {
        t = String(t == null ? '' : t);
        const c = first(mCustom, t); if (c) return { word: c, custom: true, cat: null };
        for (const x of cats) { const w = first(x.m, t); if (w) return { word: w, custom: false, cat: x.k, catLabel: x.lb }; }
        return null;
      },
      mask(t) {
        let r = String(t == null ? '' : t);
        r = scan(mCustom, r, star);
        cats.forEach(x => { r = scan(x.m, r, star); });
        return r;
      }
    };
  }

  window.TLBan = { CATS, normCfg, wordsOf, compile };
})();
