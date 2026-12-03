/* 타이라이프 화면 안전 도우미
   회원이 쓴 글, 닉네임, 외부(OSM 등)에서 가져온 이름·주소를 화면에 넣을 때
   그 안에 섞인 태그나 스크립트가 실행되지 않도록 바꿔 주는 함수 모음입니다.
   고객 화면(index.html) · 지도(map.html) · 관리자(admin.html)가 함께 씁니다. */
(function () {
  // 글자 그대로 보여 주기 (태그로 해석되지 않게)
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  // onclick="함수('여기')" 처럼 따옴표 안에 넣는 값: 따옴표·역슬래시로 빠져나가 다른 명령을 실행하지 못하게 함
  function jsq(s) {
    return esc(String(s == null ? '' : s)
      .replace(/\\/g, '\\\\').replace(/'/g, "\\'")
      .replace(/\r/g, '\\r').replace(/\n/g, '\\n')
      .replace(/[\u2028\u2029]/g, ' '));
  }
  const LINK_OK = /^(https?|mailto|tel|sms|tg|line|kakaotalk|kakaoplus|kakaolink|kakaoopen|whatsapp|viber|weixin|intent):/i;
  const HAS_SCHEME = /^[a-z][a-z0-9+.\-]*:/i;
  // 링크 주소: javascript: 같은 실행형 주소는 빈 값으로 바꿈
  function url(u) {
    u = String(u == null ? '' : u).replace(/[\u0000- ]+/g, m => (m.indexOf(' ') >= 0 ? ' ' : '')).trim();
    if (!u) return '';
    if (LINK_OK.test(u)) return u;
    if (HAS_SCHEME.test(u)) return '';
    return u;
  }
  // 사진 주소: http(s), 붙여넣은 사진(data:image), 같은 사이트 파일만 허용
  function img(u) {
    u = String(u == null ? '' : u).trim();
    if (!u) return '';
    if (/^https?:/i.test(u)) return u;
    if (/^data:image\/(png|jpe?g|gif|webp);base64,[a-z0-9+\/=\s]+$/i.test(u)) return u;
    if (/^blob:/i.test(u)) return u;
    if (HAS_SCHEME.test(u)) return '';
    return u;
  }
  // 숫자 (아니면 기본값)
  function num(v, d) { v = Number(v); return isFinite(v) ? v : (d == null ? 0 : d); }
  // 정해진 값 중 하나인지 (아니면 기본값) — class 이름 등에 사용
  function oneOf(v, list, d) { return list.indexOf(v) >= 0 ? v : d; }

  window.TLSafe = { esc: esc, jsq: jsq, url: url, img: img, num: num, oneOf: oneOf };
})();
