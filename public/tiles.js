/* 타이라이프 지도 배경(타일) 설정
   고객 지도(map.html)와 관리자 위치 선택 지도(admin.html)가 함께 씁니다.
   - 열쇠(API 키)가 필요 없는 OpenStreetMap 공식 타일을 씁니다.
   - 첫 번째 서버가 연달아 실패하면 예비 서버로 자동으로 바꿉니다.
   - 나중에 다른 지도 배경으로 바꾸려면 아래 SOURCES 의 주소만 고치면 두 화면에 함께 적용됩니다.
   - 지도 오른쪽 아래의 "OpenStreetMap" 출처 표시는 이용 조건이므로 지우면 안 됩니다. */
(function () {
  var OSM = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors';
  var SOURCES = [
    { url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      opt: { maxZoom: 19, attribution: OSM } },
    { url: 'https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png',
      opt: { maxZoom: 19, subdomains: 'abc', attribution: OSM + ' · Tiles: HOT, OSM France' } }
  ];
  var FAIL_LIMIT = 6;   // 한 장도 못 받은 채 이만큼 실패하면 예비 서버로 전환

  /* map: Leaflet 지도, o.theme: 'soft'(고객 화면, 차분한 색) 또는 'dark'(관리자 화면) */
  function add(map, o) {
    o = o || {};
    var cls = o.theme === 'dark' ? 'tl-tiles tl-tiles-dark' : (o.theme === 'soft' ? 'tl-tiles tl-tiles-soft' : 'tl-tiles');
    var i = 0, layer = null, fails = 0, loads = 0;
    function mount() {
      var s = SOURCES[i], opt = { className: cls, referrerPolicy: 'strict-origin-when-cross-origin' };
      for (var k in s.opt) opt[k] = s.opt[k];
      fails = 0; loads = 0;
      layer = L.tileLayer(s.url, opt);
      layer.on('tileload', function () { loads++; });
      layer.on('tileerror', function () {
        fails++;
        if (loads === 0 && fails >= FAIL_LIMIT && i < SOURCES.length - 1) {
          map.removeLayer(layer); i++; mount();
        }
      });
      layer.addTo(map);
    }
    mount();
    return { index: function () { return i; }, layer: function () { return layer; } };
  }

  // 배경 색감: 장소 표시(핀)가 잘 보이도록 고객 화면은 채도를 낮추고, 관리자 화면은 어둡게 뒤집습니다.
  var css = '.tl-tiles-soft{filter:saturate(.55) brightness(1.04) contrast(.97)}' +
            '.tl-tiles-dark{filter:invert(1) hue-rotate(180deg) brightness(.92) contrast(.9) saturate(.6)}';
  var st = document.createElement('style'); st.textContent = css;
  (document.head || document.documentElement).appendChild(st);

  window.TLTiles = { add: add, SOURCES: SOURCES };
})();
