import * as THREE from "three";

// ═══════════════════════════════════════════════════════════════════════════
// 1. 60편 블루레이 카탈로그 (5개 구역 × 12편, 실제 TMDB 공식 포스터 연동)
// ═══════════════════════════════════════════════════════════════════════════
const CATALOGS = {"normal":[{"id":"interstellar","tmdbId":157336,"ko":"인터스텔라","en":"Interstellar","year":2014,"decade":2010,"dir":"크리스토퍼 놀란","country":"미국","lang":"en","aisle":"sf","genres":["SF","드라마","우주"],"mood":"#1d3247","tags":["우주","웜홀","시간","가족","한스 짐머"]},{"id":"inception","tmdbId":27205,"ko":"인셉션","en":"Inception","year":2010,"decade":2010,"dir":"크리스토퍼 놀란","country":"미국","lang":"en","aisle":"sf","genres":["SF","액션","스릴러"],"mood":"#1c2838","tags":["꿈","무의식","팽이","하이스트","한스 짐머"]},{"id":"darkknight","tmdbId":155,"ko":"다크 나이트","en":"The Dark Knight","year":2008,"decade":2000,"dir":"크리스토퍼 놀란","country":"미국","lang":"en","aisle":"sf","genres":["액션","범죄","스릴러"],"mood":"#141d29","tags":["히어로","조커","고담","배트맨","아카데미"]},{"id":"matrix","tmdbId":603,"ko":"매트릭스","en":"The Matrix","year":1999,"decade":1990,"dir":"워쇼스키 자매","country":"미국","lang":"en","aisle":"sf","genres":["SF","액션"],"mood":"#102418","tags":["가상현실","사이버펑크","빨간약","총격전"]},{"id":"avatar","tmdbId":19995,"ko":"아바타","en":"Avatar","year":2009,"decade":2000,"dir":"제임스 카메론","country":"미국","lang":"en","aisle":"sf","genres":["SF","모험","액션"],"mood":"#102d3d","tags":["판도라","외계행성","3D","자연"]},{"id":"martian","tmdbId":286217,"ko":"마션","en":"The Martian","year":2015,"decade":2010,"dir":"리들리 스콧","country":"미국","lang":"en","aisle":"sf","genres":["SF","모험","드라마"],"mood":"#452315","tags":["화성","우주","생존","감자"]},{"id":"dune","tmdbId":438631,"ko":"듄","en":"Dune","year":2021,"decade":2020,"dir":"드니 빌뇌브","country":"미국","lang":"en","aisle":"sf","genres":["SF","모험","액션"],"mood":"#443220","tags":["사막","우주","대서사","한스 짐머"]},{"id":"jurassic","tmdbId":0,"ko":"쥬라기 공원","en":"Jurassic Park","year":1993,"decade":1990,"dir":"스티븐 스필버그","country":"미국","lang":"en","aisle":"sf","genres":["SF","모험","스릴러"],"mood":"#213019","tags":["공룡","테마파크","고전","생존"]},{"id":"t2","tmdbId":280,"ko":"터미네이터 2: 심판의 날","en":"Terminator 2: Judgment Day","year":1991,"decade":1990,"dir":"제임스 카메론","country":"미국","lang":"en","aisle":"sf","genres":["SF","액션"],"mood":"#172536","tags":["인공지능","시간여행","사이보그","총격전"]},{"id":"bttf","tmdbId":0,"ko":"백 투 더 퓨처","en":"Back to the Future","year":1985,"decade":1980,"dir":"로버트 저메키스","country":"미국","lang":"en","aisle":"sf","genres":["SF","코미디","모험"],"mood":"#1f2542","tags":["시간여행","드로리안","80년대","고전"]},{"id":"endgame","tmdbId":299534,"ko":"어벤져스: 엔드게임","en":"Avengers: Endgame","year":2019,"decade":2010,"dir":"루소 형제","country":"미국","lang":"en","aisle":"sf","genres":["액션","SF","히어로"],"mood":"#221833","tags":["히어로","마블","시간여행","타노스"]},{"id":"spiderverse","tmdbId":0,"ko":"스파이더맨: 뉴 유니버스","en":"Spider-Man: Into the Spider-Verse","year":2018,"decade":2010,"dir":"밥 퍼시케티","country":"미국","lang":"en","aisle":"sf","genres":["애니메이션","액션","히어로"],"mood":"#2c1738","tags":["히어로","멀티버스","아카데미","스파이더맨"]},{"id":"lotr1","tmdbId":0,"ko":"반지의 제왕: 반지 원정대","en":"The Lord of the Rings: The Fellowship of the Ring","year":2001,"decade":2000,"dir":"피터 잭슨","country":"뉴질랜드","lang":"en","aisle":"horror","genres":["판타지","모험","액션"],"mood":"#292619","tags":["판타지","반지","대서사","아카데미"]},{"id":"hp3","tmdbId":673,"ko":"해리 포터와 아즈카반의 죄수","en":"Harry Potter and the Prisoner of Azkaban","year":2004,"decade":2000,"dir":"알폰소 쿠아론","country":"영국","lang":"en","aisle":"horror","genres":["판타지","모험"],"mood":"#182433","tags":["마법","호그와트","판타지","시간여행"]},{"id":"pirates1","tmdbId":22,"ko":"캐리비안의 해적: 블랙펄의 저주","en":"Pirates of the Caribbean: The Curse of the Black Pearl","year":2003,"decade":2000,"dir":"고어 버빈스키","country":"미국","lang":"en","aisle":"horror","genres":["모험","판타지","액션"],"mood":"#2b2419","tags":["해적","바다","모험","잭스패로우"]},{"id":"gladiator","tmdbId":98,"ko":"글래디에이터","en":"Gladiator","year":2000,"decade":2000,"dir":"리들리 스콧","country":"미국","lang":"en","aisle":"horror","genres":["액션","드라마","역사"],"mood":"#382819","tags":["로마","검투사","복수","아카데미","한스 짐머"]},{"id":"m1917","tmdbId":530915,"ko":"1917","en":"1917","year":2019,"decade":2010,"dir":"샘 멘데스","country":"영국","lang":"en","aisle":"horror","genres":["전쟁","드라마","스릴러"],"mood":"#282b22","tags":["전쟁","원테이크","롱테이크","아카데미"]},{"id":"topgun2","tmdbId":361743,"ko":"탑건: 매버릭","en":"Top Gun: Maverick","year":2022,"decade":2020,"dir":"조셉 코신스키","country":"미국","lang":"en","aisle":"horror","genres":["액션","드라마"],"mood":"#302318","tags":["전투기","파일럿","아드레날린","항공액션"]},{"id":"mifallout","tmdbId":353081,"ko":"미션 임파서블: 폴아웃","en":"Mission: Impossible - Fallout","year":2018,"decade":2010,"dir":"크리스토퍼 맥쿼리","country":"미국","lang":"en","aisle":"horror","genres":["액션","스릴러"],"mood":"#1d222b","tags":["첩보","스파이","스턴트","파리"]},{"id":"skyfall","tmdbId":37724,"ko":"007 스카이폴","en":"Skyfall","year":2012,"decade":2010,"dir":"샘 멘데스","country":"영국","lang":"en","aisle":"horror","genres":["액션","스릴러"],"mood":"#1b222c","tags":["첩보","스파이","제임스본드","런던"]},{"id":"madmax","tmdbId":76341,"ko":"매드맥스: 분노의 도로","en":"Mad Max: Fury Road","year":2015,"decade":2010,"dir":"조지 밀러","country":"호주","lang":"en","aisle":"horror","genres":["액션","SF","모험"],"mood":"#4d2713","tags":["사막","카체이싱","아드레날린","종말"]},{"id":"getout","tmdbId":419430,"ko":"겟 아웃","en":"Get Out","year":2017,"decade":2010,"dir":"조던 필","country":"미국","lang":"en","aisle":"horror","genres":["호러","스릴러","미스터리"],"mood":"#1a2029","tags":["풍자","반전","최면","아카데미"]},{"id":"quietplace","tmdbId":0,"ko":"콰이어트 플레이스","en":"A Quiet Place","year":2018,"decade":2010,"dir":"존 크래신스키","country":"미국","lang":"en","aisle":"horror","genres":["호러","스릴러","SF"],"mood":"#1d2124","tags":["침묵","괴물","가족","생존"]},{"id":"knivesout","tmdbId":0,"ko":"나이브스 아웃","en":"Knives Out","year":2019,"decade":2010,"dir":"라이언 존슨","country":"미국","lang":"en","aisle":"horror","genres":["미스터리","코미디","범죄"],"mood":"#33261b","tags":["탐정","추리","저택","반전"]},{"id":"parasite","tmdbId":496243,"ko":"기생충","en":"Parasite","year":2019,"decade":2010,"dir":"봉준호","country":"한국","lang":"ko","aisle":"kr","genres":["스릴러","드라마","블랙코미디"],"mood":"#1d261d","tags":["계급","아카데미","칸","반전","한국","황금종려상"]},{"id":"memories","tmdbId":11423,"ko":"살인의 추억","en":"Memories of Murder","year":2003,"decade":2000,"dir":"봉준호","country":"한국","lang":"ko","aisle":"kr","genres":["범죄","스릴러","미스터리"],"mood":"#29241b","tags":["형사","실화","비","한국","수사"]},{"id":"oldboy","tmdbId":670,"ko":"올드보이","en":"Oldboy","year":2003,"decade":2000,"dir":"박찬욱","country":"한국","lang":"ko","aisle":"kr","genres":["스릴러","미스터리","범죄"],"mood":"#2b161b","tags":["복수","장도리","반전","한국","칸"]},{"id":"busan","tmdbId":0,"ko":"부산행","en":"Train to Busan","year":2016,"decade":2010,"dir":"연상호","country":"한국","lang":"ko","aisle":"kr","genres":["액션","호러","스릴러"],"mood":"#1b242e","tags":["좀비","기차","생존","한국","칸"]},{"id":"extremejob","tmdbId":0,"ko":"극한직업","en":"Extreme Job","year":2019,"decade":2010,"dir":"이병헌","country":"한국","lang":"ko","aisle":"kr","genres":["코미디","액션","범죄"],"mood":"#382518","tags":["형사","치킨","천만영화","코미디","한국"]},{"id":"veteran","tmdbId":0,"ko":"베테랑","en":"Veteran","year":2015,"decade":2010,"dir":"류승완","country":"한국","lang":"ko","aisle":"kr","genres":["액션","범죄","코미디"],"mood":"#232a36","tags":["형사","재벌","천만영화","한국"]},{"id":"outlaws","tmdbId":0,"ko":"범죄도시","en":"The Outlaws","year":2017,"decade":2010,"dir":"강윤성","country":"한국","lang":"ko","aisle":"kr","genres":["액션","범죄"],"mood":"#2b1e1c","tags":["형사","조폭","통쾌","한국"]},{"id":"taxidriver_kr","tmdbId":0,"ko":"택시운전사","en":"A Taxi Driver","year":2017,"decade":2010,"dir":"장훈","country":"한국","lang":"ko","aisle":"kr","genres":["드라마","역사"],"mood":"#243026","tags":["실화","광주","천만영화","감동","한국"]},{"id":"seoulspring","tmdbId":0,"ko":"서울의 봄","en":"12.12: The Day","year":2023,"decade":2020,"dir":"김성수","country":"한국","lang":"ko","aisle":"kr","genres":["드라마","역사","스릴러"],"mood":"#2b241d","tags":["실화","현대사","천만영화","한국"]},{"id":"exhuma","tmdbId":0,"ko":"파묘","en":"Exhuma","year":2024,"decade":2020,"dir":"장재현","country":"한국","lang":"ko","aisle":"kr","genres":["호러","미스터리","스릴러"],"mood":"#1e221e","tags":["오컬트","풍수","천만영화","한국"]},{"id":"newworld","tmdbId":0,"ko":"신세계","en":"New World","year":2013,"decade":2010,"dir":"박훈정","country":"한국","lang":"ko","aisle":"kr","genres":["범죄","누아르","스릴러"],"mood":"#1d2026","tags":["느와르","언더커버","조직","한국"]},{"id":"tazza","tmdbId":0,"ko":"타짜","en":"Tazza: The High Rollers","year":2006,"decade":2000,"dir":"최동훈","country":"한국","lang":"ko","aisle":"kr","genres":["범죄","드라마","스릴러"],"mood":"#301919","tags":["화투","도박","명대사","한국"]},{"id":"shawshank","tmdbId":278,"ko":"쇼생크 탈출","en":"The Shawshank Redemption","year":1994,"decade":1990,"dir":"프랭크 다라본트","country":"미국","lang":"en","aisle":"auteur","genres":["드라마","고전"],"mood":"#202b36","tags":["희망","감옥","우정","명작"]},{"id":"forrest","tmdbId":0,"ko":"포레스트 검프","en":"Forrest Gump","year":1994,"decade":1990,"dir":"로버트 저메키스","country":"미국","lang":"en","aisle":"auteur","genres":["드라마","코미디","로맨스"],"mood":"#21303d","tags":["인생","아카데미","감동","초콜릿"]},{"id":"titanic","tmdbId":597,"ko":"타이타닉","en":"Titanic","year":1997,"decade":1990,"dir":"제임스 카메론","country":"미국","lang":"en","aisle":"auteur","genres":["로맨스","드라마"],"mood":"#16293d","tags":["배","실화","아카데미","사랑"]},{"id":"truman","tmdbId":37165,"ko":"트루먼 쇼","en":"The Truman Show","year":1998,"decade":1990,"dir":"피터 위어","country":"미국","lang":"en","aisle":"auteur","genres":["드라마","코미디","SF"],"mood":"#1d3145","tags":["리얼리티","자유","미디어","감동"]},{"id":"greenbook","tmdbId":0,"ko":"그린 북","en":"Green Book","year":2018,"decade":2010,"dir":"피터 패럴리","country":"미국","lang":"en","aisle":"auteur","genres":["드라마","코미디","음악"],"mood":"#203025","tags":["로드무비","우정","피아노","아카데미"]},{"id":"goodwill","tmdbId":0,"ko":"굿 윌 헌팅","en":"Good Will Hunting","year":1997,"decade":1990,"dir":"구스 반 산트","country":"미국","lang":"en","aisle":"auteur","genres":["드라마"],"mood":"#2d251d","tags":["천재","상담","청춘","아카데미"]},{"id":"deadpoets","tmdbId":0,"ko":"죽은 시인의 사회","en":"Dead Poets Society","year":1989,"decade":1980,"dir":"피터 위어","country":"미국","lang":"en","aisle":"auteur","genres":["드라마"],"mood":"#2e241b","tags":["학교","스승","카르페디엠","감동"]},{"id":"intern","tmdbId":0,"ko":"인턴","en":"The Intern","year":2015,"decade":2010,"dir":"낸시 마이어스","country":"미국","lang":"en","aisle":"auteur","genres":["코미디","드라마"],"mood":"#292c36","tags":["힐링","직장","우정","뉴욕"]},{"id":"oppenheimer","tmdbId":872585,"ko":"오펜하이머","en":"Oppenheimer","year":2023,"decade":2020,"dir":"크리스토퍼 놀란","country":"미국","lang":"en","aisle":"auteur","genres":["드라마","역사","스릴러"],"mood":"#382112","tags":["전기","아카데미","원자폭탄","흑백","IMAX"]},{"id":"bohemian","tmdbId":0,"ko":"보헤미안 랩소디","en":"Bohemian Rhapsody","year":2018,"decade":2010,"dir":"브라이언 싱어","country":"영국","lang":"en","aisle":"auteur","genres":["음악","드라마"],"mood":"#331a2c","tags":["록","퀸","전기","라이브에이드"]},{"id":"catchme","tmdbId":0,"ko":"캐치 미 이프 유 캔","en":"Catch Me If You Can","year":2002,"decade":2000,"dir":"스티븐 스필버그","country":"미국","lang":"en","aisle":"auteur","genres":["범죄","드라마","코미디"],"mood":"#1c2c3d","tags":["사기꾼","실화","추격","FBI"]},{"id":"walter","tmdbId":0,"ko":"월터의 상상은 현실이 된다","en":"The Secret Life of Walter Mitty","year":2013,"decade":2010,"dir":"벤 스틸러","country":"미국","lang":"en","aisle":"auteur","genres":["모험","코미디","드라마"],"mood":"#1c333b","tags":["여행","아이슬란드","힐링","사진"]},{"id":"lalaland","tmdbId":313369,"ko":"라라랜드","en":"La La Land","year":2016,"decade":2010,"dir":"데이미언 셔젤","country":"미국","lang":"en","aisle":"drama","genres":["로맨스","음악","드라마"],"mood":"#261d40","tags":["재즈","뮤지컬","꿈","LA","사랑","아카데미"]},{"id":"abouttime","tmdbId":0,"ko":"어바웃 타임","en":"About Time","year":2013,"decade":2010,"dir":"리처드 커티스","country":"영국","lang":"en","aisle":"drama","genres":["로맨스","드라마","판타지"],"mood":"#332222","tags":["시간여행","가족","사랑","영국"]},{"id":"beginagain","tmdbId":0,"ko":"비긴 어게인","en":"Begin Again","year":2013,"decade":2010,"dir":"존 카니","country":"미국","lang":"en","aisle":"drama","genres":["음악","드라마","로맨스"],"mood":"#292330","tags":["음악","뉴욕","힐링","버스킹"]},{"id":"notebook","tmdbId":0,"ko":"노트북","en":"The Notebook","year":2004,"decade":2000,"dir":"닉 카사베츠","country":"미국","lang":"en","aisle":"drama","genres":["로맨스","드라마"],"mood":"#242e36","tags":["첫사랑","편지","감동","로맨스"]},{"id":"spirited","tmdbId":129,"ko":"센과 치히로의 행방불명","en":"Spirited Away","year":2001,"decade":2000,"dir":"미야자키 하야오","country":"일본","lang":"ja","aisle":"drama","genres":["애니메이션","판타지","모험"],"mood":"#2e1b29","tags":["지브리","판타지","일본","온천","아카데미"]},{"id":"yourname","tmdbId":372058,"ko":"너의 이름은.","en":"Your Name.","year":2016,"decade":2010,"dir":"신카이 마코토","country":"일본","lang":"ja","aisle":"drama","genres":["애니메이션","로맨스","판타지"],"mood":"#1b2847","tags":["혜성","일본","시간","사랑","영상미"]},{"id":"howl","tmdbId":0,"ko":"하울의 움직이는 성","en":"Howl's Moving Castle","year":2004,"decade":2000,"dir":"미야자키 하야오","country":"일본","lang":"ja","aisle":"drama","genres":["애니메이션","판타지","로맨스"],"mood":"#1f2e3d","tags":["지브리","마법","일본","판타지"]},{"id":"totoro","tmdbId":0,"ko":"이웃집 토토로","en":"My Neighbor Totoro","year":1988,"decade":1980,"dir":"미야자키 하야오","country":"일본","lang":"ja","aisle":"drama","genres":["애니메이션","판타지","가족"],"mood":"#1d3324","tags":["지브리","시골","일본","힐링"]},{"id":"toystory","tmdbId":0,"ko":"토이 스토리","en":"Toy Story","year":1995,"decade":1990,"dir":"존 라세터","country":"미국","lang":"en","aisle":"drama","genres":["애니메이션","코미디","가족"],"mood":"#1d2d45","tags":["픽사","장난감","우정","가족"]},{"id":"insideout","tmdbId":150540,"ko":"인사이드 아웃","en":"Inside Out","year":2015,"decade":2010,"dir":"피트 닥터","country":"미국","lang":"en","aisle":"drama","genres":["애니메이션","드라마","가족"],"mood":"#282245","tags":["픽사","감정","성장","아카데미"]},{"id":"coco","tmdbId":354912,"ko":"코코","en":"Coco","year":2017,"decade":2010,"dir":"리 언크리치","country":"미국","lang":"en","aisle":"drama","genres":["애니메이션","음악","가족"],"mood":"#382138","tags":["픽사","멕시코","음악","가족","아카데미"]},{"id":"soul","tmdbId":508442,"ko":"소울","en":"Soul","year":2020,"decade":2020,"dir":"피트 닥터","country":"미국","lang":"en","aisle":"drama","genres":["애니메이션","음악","드라마"],"mood":"#1c2b3d","tags":["픽사","재즈","뉴욕","아카데미","힐링"]}],"hard":[{"id":"br2049","tmdbId":335984,"ko":"블레이드 러너 2049","en":"Blade Runner 2049","year":2017,"decade":2010,"dir":"드니 빌뇌브","country":"미국","lang":"en","aisle":"sf","genres":["SF","누아르","미스터리"],"mood":"#3b2316","tags":["사이버펑크","디스토피아","안드로이드","영상미","로저 디킨스"]},{"id":"bladerunner","tmdbId":0,"ko":"블레이드 러너","en":"Blade Runner","year":1982,"decade":1980,"dir":"리들리 스콧","country":"미국","lang":"en","aisle":"sf","genres":["SF","누아르","고전"],"mood":"#192130","tags":["사이버펑크","디스토피아","복제인간","비","고전"]},{"id":"arrival","tmdbId":329865,"ko":"컨택트","en":"Arrival","year":2016,"decade":2010,"dir":"드니 빌뇌브","country":"미국","lang":"en","aisle":"sf","genres":["SF","드라마","미스터리"],"mood":"#212b33","tags":["외계인","언어학","시간","우주","철학"]},{"id":"2001","tmdbId":62,"ko":"2001 스페이스 오디세이","en":"2001: A Space Odyssey","year":1968,"decade":1960,"dir":"스탠리 큐브릭","country":"영국","lang":"en","aisle":"sf","genres":["SF","고전","우주"],"mood":"#121521","tags":["우주","인공지능","고전","철학","모노리스"]},{"id":"alien","tmdbId":348,"ko":"에이리언","en":"Alien","year":1979,"decade":1970,"dir":"리들리 스콧","country":"미국","lang":"en","aisle":"sf","genres":["SF","호러","우주"],"mood":"#101b16","tags":["우주선","괴물","고전","생존","우주"]},{"id":"gravity","tmdbId":49047,"ko":"그래비티","en":"Gravity","year":2013,"decade":2010,"dir":"알폰소 쿠아론","country":"미국","lang":"en","aisle":"sf","genres":["SF","스릴러","우주"],"mood":"#122136","tags":["우주","롱테이크","생존","아카데미"]},{"id":"childrenofmen","tmdbId":0,"ko":"칠드런 오브 멘","en":"Children of Men","year":2006,"decade":2000,"dir":"알폰소 쿠아론","country":"영국","lang":"en","aisle":"sf","genres":["SF","스릴러","드라마"],"mood":"#242724","tags":["디스토피아","롱테이크","희망","영국"]},{"id":"exmachina","tmdbId":0,"ko":"엑스 마키나","en":"Ex Machina","year":2014,"decade":2010,"dir":"알렉스 가랜드","country":"영국","lang":"en","aisle":"sf","genres":["SF","스릴러"],"mood":"#232a30","tags":["인공지능","튜링테스트","고립","심리전"]},{"id":"district9","tmdbId":0,"ko":"디스트릭트 9","en":"District 9","year":2009,"decade":2000,"dir":"닐 블롬캠프","country":"남아공","lang":"en","aisle":"sf","genres":["SF","액션","스릴러"],"mood":"#332a1d","tags":["외계인","풍자","디스토피아","페이크다큐"]},{"id":"minority","tmdbId":180,"ko":"마이너리티 리포트","en":"Minority Report","year":2002,"decade":2000,"dir":"스티븐 스필버그","country":"미국","lang":"en","aisle":"sf","genres":["SF","스릴러","범죄"],"mood":"#182433","tags":["미래예지","추격","누아르","디스토피아"]},{"id":"dunkirk","tmdbId":374720,"ko":"덩케르크","en":"Dunkirk","year":2017,"decade":2010,"dir":"크리스토퍼 놀란","country":"영국","lang":"en","aisle":"sf","genres":["전쟁","스릴러","드라마"],"mood":"#1c2836","tags":["전쟁","시간교차","한스 짐머","IMAX"]},{"id":"eeaao","tmdbId":0,"ko":"에브리씽 에브리웨어 올 앳 원스","en":"Everything Everywhere All at Once","year":2022,"decade":2020,"dir":"다니엘스","country":"미국","lang":"en","aisle":"sf","genres":["SF","액션","코미디"],"mood":"#2b1d33","tags":["멀티버스","가족","A24","아카데미"]},{"id":"psycho","tmdbId":539,"ko":"싸이코","en":"Psycho","year":1960,"decade":1960,"dir":"알프레드 히치콕","country":"미국","lang":"en","aisle":"horror","genres":["스릴러","호러","고전"],"mood":"#1c1c21","tags":["흑백","서스펜스","모텔","반전","고전"]},{"id":"shining","tmdbId":694,"ko":"샤이닝","en":"The Shining","year":1980,"decade":1980,"dir":"스탠리 큐브릭","country":"미국","lang":"en","aisle":"horror","genres":["호러","스릴러","고전"],"mood":"#332216","tags":["호텔","겨울","광기","고립","미로"]},{"id":"lambs","tmdbId":274,"ko":"양들의 침묵","en":"The Silence of the Lambs","year":1991,"decade":1990,"dir":"조나단 드미","country":"미국","lang":"en","aisle":"horror","genres":["스릴러","범죄","호러"],"mood":"#26231e","tags":["심리전","연쇄살인","아카데미","FBI","한니발"]},{"id":"midsommar","tmdbId":530385,"ko":"미드소마","en":"Midsommar","year":2019,"decade":2010,"dir":"아리 에스터","country":"미국","lang":"en","aisle":"horror","genres":["호러","미스터리","드라마"],"mood":"#38351c","tags":["백야","스웨덴","컬트","A24","민속공포"]},{"id":"hereditary","tmdbId":493922,"ko":"유전","en":"Hereditary","year":2018,"decade":2010,"dir":"아리 에스터","country":"미국","lang":"en","aisle":"horror","genres":["호러","미스터리","스릴러"],"mood":"#261c18","tags":["가족","오컬트","A24","미니어처"]},{"id":"exorcist","tmdbId":9552,"ko":"엑소시스트","en":"The Exorcist","year":1973,"decade":1970,"dir":"윌리엄 프리드킨","country":"미국","lang":"en","aisle":"horror","genres":["호러","고전"],"mood":"#171c26","tags":["오컬트","악령","구마","고전"]},{"id":"thing","tmdbId":1091,"ko":"괴물 (1982)","en":"The Thing","year":1982,"decade":1980,"dir":"존 카펜터","country":"미국","lang":"en","aisle":"horror","genres":["호러","SF","미스터리"],"mood":"#162938","tags":["남극","고립","괴물","의심","겨울"]},{"id":"sixthsense","tmdbId":0,"ko":"식스 센스","en":"The Sixth Sense","year":1999,"decade":1990,"dir":"M. 나이트 샤말란","country":"미국","lang":"en","aisle":"horror","genres":["스릴러","미스터리","호러"],"mood":"#261b1b","tags":["유령","반전","심리전","소년"]},{"id":"shutter","tmdbId":0,"ko":"셔터 아일랜드","en":"Shutter Island","year":2010,"decade":2010,"dir":"마틴 스코세이지","country":"미국","lang":"en","aisle":"horror","genres":["스릴러","미스터리"],"mood":"#1b2429","tags":["섬","정신병원","반전","형사"]},{"id":"blackswan","tmdbId":0,"ko":"블랙 스완","en":"Black Swan","year":2010,"decade":2010,"dir":"대런 아로노프스키","country":"미국","lang":"en","aisle":"horror","genres":["스릴러","드라마","심리"],"mood":"#291c26","tags":["발레","광기","집착","아카데미"]},{"id":"nightcrawler","tmdbId":0,"ko":"나이트크롤러","en":"Nightcrawler","year":2014,"decade":2010,"dir":"댄 길로이","country":"미국","lang":"en","aisle":"horror","genres":["스릴러","범죄","드라마"],"mood":"#1c1f29","tags":["언론","LA","밤거리","사이코패스"]},{"id":"gonegirl","tmdbId":0,"ko":"나를 찾아줘","en":"Gone Girl","year":2014,"decade":2010,"dir":"데이빗 핀처","country":"미국","lang":"en","aisle":"horror","genres":["스릴러","미스터리","드라마"],"mood":"#21262d","tags":["실종","부부","언론","반전"]},{"id":"decision","tmdbId":705996,"ko":"헤어질 결심","en":"Decision to Leave","year":2022,"decade":2020,"dir":"박찬욱","country":"한국","lang":"ko","aisle":"kr","genres":["미스터리","로맨스","스릴러"],"mood":"#152a30","tags":["형사","안개","바다","한국","칸"]},{"id":"handmaiden","tmdbId":290098,"ko":"아가씨","en":"The Handmaiden","year":2016,"decade":2010,"dir":"박찬욱","country":"한국","lang":"ko","aisle":"kr","genres":["스릴러","로맨스","드라마"],"mood":"#2b1e28","tags":["반전","미장센","시대극","한국","칸"]},{"id":"wailing","tmdbId":293670,"ko":"곡성","en":"The Wailing","year":2016,"decade":2010,"dir":"나홍진","country":"한국","lang":"ko","aisle":"kr","genres":["호러","미스터리","스릴러"],"mood":"#1e211b","tags":["오컬트","시골","형사","한국","칸","비"]},{"id":"chaser","tmdbId":0,"ko":"추격자","en":"The Chaser","year":2008,"decade":2000,"dir":"나홍진","country":"한국","lang":"ko","aisle":"kr","genres":["범죄","스릴러","액션"],"mood":"#241d1c","tags":["추격","연쇄살인","밤거리","한국","칸"]},{"id":"mother_kr","tmdbId":0,"ko":"마더","en":"Mother","year":2009,"decade":2000,"dir":"봉준호","country":"한국","lang":"ko","aisle":"kr","genres":["범죄","미스터리","스릴러"],"mood":"#29231d","tags":["모성","수사","반전","한국","칸"]},{"id":"godfather","tmdbId":238,"ko":"대부","en":"The Godfather","year":1972,"decade":1970,"dir":"프랜시스 포드 코폴라","country":"미국","lang":"en","aisle":"kr","genres":["범죄","드라마","고전"],"mood":"#1f1812","tags":["마피아","가족","고전","느와르","아카데미"]},{"id":"godfather2","tmdbId":0,"ko":"대부 2","en":"The Godfather Part II","year":1974,"decade":1970,"dir":"프랜시스 포드 코폴라","country":"미국","lang":"en","aisle":"kr","genres":["범죄","드라마","고전"],"mood":"#211912","tags":["마피아","가족","아카데미","고전"]},{"id":"goodfellas","tmdbId":0,"ko":"좋은 친구들","en":"GoodFellas","year":1990,"decade":1990,"dir":"마틴 스코세이지","country":"미국","lang":"en","aisle":"kr","genres":["범죄","드라마"],"mood":"#2e1a18","tags":["마피아","실화","뉴욕","갱스터"]},{"id":"pulpfiction","tmdbId":680,"ko":"펄프 픽션","en":"Pulp Fiction","year":1994,"decade":1990,"dir":"쿠엔틴 타란티노","country":"미국","lang":"en","aisle":"kr","genres":["범죄","블랙코미디"],"mood":"#301d15","tags":["옴니버스","대사","레트로","갱스터","칸","황금종려상"]},{"id":"se7en","tmdbId":807,"ko":"세븐","en":"Se7en","year":1995,"decade":1990,"dir":"데이빗 핀처","country":"미국","lang":"en","aisle":"kr","genres":["범죄","스릴러","미스터리"],"mood":"#1f2018","tags":["연쇄살인","비","형사","충격결말"]},{"id":"taxidriver","tmdbId":103,"ko":"택시 드라이버","en":"Taxi Driver","year":1976,"decade":1970,"dir":"마틴 스코세이지","country":"미국","lang":"en","aisle":"kr","genres":["범죄","드라마","누아르"],"mood":"#2b2114","tags":["뉴욕","밤거리","고독","칸","황금종려상","고전"]},{"id":"nocountry","tmdbId":6977,"ko":"노인을 위한 나라는 없다","en":"No Country for Old Men","year":2007,"decade":2000,"dir":"코엔 형제","country":"미국","lang":"en","aisle":"kr","genres":["범죄","스릴러","느와르"],"mood":"#33261b","tags":["사막","동전","추격","아카데미","무음악"]},{"id":"whiplash","tmdbId":244786,"ko":"위플래쉬","en":"Whiplash","year":2014,"decade":2010,"dir":"데이미언 셔젤","country":"미국","lang":"en","aisle":"auteur","genres":["드라마","음악"],"mood":"#302312","tags":["재즈","드럼","광기","집념","아카데미"]},{"id":"fightclub","tmdbId":0,"ko":"파이트 클럽","en":"Fight Club","year":1999,"decade":1990,"dir":"데이빗 핀처","country":"미국","lang":"en","aisle":"auteur","genres":["드라마","스릴러"],"mood":"#2b1c22","tags":["반전","자아분열","풍자","90년대"]},{"id":"socialnet","tmdbId":0,"ko":"소셜 네트워크","en":"The Social Network","year":2010,"decade":2010,"dir":"데이빗 핀처","country":"미국","lang":"en","aisle":"auteur","genres":["드라마","전기"],"mood":"#1b2430","tags":["IT","하버드","실화","아카데미"]},{"id":"zodiac","tmdbId":0,"ko":"조디악","en":"Zodiac","year":2007,"decade":2000,"dir":"데이빗 핀처","country":"미국","lang":"en","aisle":"auteur","genres":["범죄","미스터리","스릴러"],"mood":"#232620","tags":["실화","연쇄살인","언론","수사"]},{"id":"twbb","tmdbId":0,"ko":"데어 윌 비 블러드","en":"There Will Be Blood","year":2007,"decade":2000,"dir":"폴 토마스 앤더슨","country":"미국","lang":"en","aisle":"auteur","genres":["드라마","역사"],"mood":"#331e16","tags":["석유","탐욕","아카데미","사막"]},{"id":"birdman","tmdbId":0,"ko":"버드맨","en":"Birdman","year":2014,"decade":2010,"dir":"알레한드로 곤살레스 이냐리투","country":"미국","lang":"en","aisle":"auteur","genres":["드라마","코미디"],"mood":"#292026","tags":["원테이크","롱테이크","연극","아카데미","드럼"]},{"id":"gbh","tmdbId":120467,"ko":"그랜드 부다페스트 호텔","en":"Grand Budapest Hotel","year":2014,"decade":2010,"dir":"웨스 앤더슨","country":"미국","lang":"en","aisle":"auteur","genres":["코미디","드라마","아트하우스"],"mood":"#402230","tags":["색감","대칭","동화","유럽","호텔"]},{"id":"paradiso","tmdbId":11216,"ko":"시네마 천국","en":"Cinema Paradiso","year":1988,"decade":1980,"dir":"주세페 토르나토레","country":"이탈리아","lang":"it","aisle":"auteur","genres":["드라마","로맨스","고전"],"mood":"#332517","tags":["영화사랑","추억","이탈리아","감동","아카데미"]},{"id":"lifeisb","tmdbId":0,"ko":"인생은 아름다워","en":"Life Is Beautiful","year":1997,"decade":1990,"dir":"로베르토 베니니","country":"이탈리아","lang":"it","aisle":"auteur","genres":["드라마","코미디","전쟁"],"mood":"#2d2518","tags":["전쟁","부성애","이탈리아","칸","아카데미"]},{"id":"amelie","tmdbId":0,"ko":"아멜리에","en":"Amélie","year":2001,"decade":2000,"dir":"장피에르 주네","country":"프랑스","lang":"fr","aisle":"auteur","genres":["코미디","로맨스"],"mood":"#33211a","tags":["프랑스","파리","색감","동화"]},{"id":"schindler","tmdbId":0,"ko":"쉰들러 리스트","en":"Schindler's List","year":1993,"decade":1990,"dir":"스티븐 스필버그","country":"미국","lang":"en","aisle":"auteur","genres":["드라마","역사","전쟁"],"mood":"#1e1e1e","tags":["흑백","전쟁","실화","아카데미"]},{"id":"panslab","tmdbId":0,"ko":"판의 미로: 오필리아와 세 개의 열쇠","en":"Pan's Labyrinth","year":2006,"decade":2000,"dir":"기예르모 델 토로","country":"스페인","lang":"es","aisle":"auteur","genres":["판타지","드라마","전쟁"],"mood":"#192629","tags":["다크판타지","전쟁","미로","아카데미"]},{"id":"beforesunrise","tmdbId":76,"ko":"비포 선라이즈","en":"Before Sunrise","year":1995,"decade":1990,"dir":"리처드 링클레이터","country":"미국","lang":"en","aisle":"drama","genres":["로맨스","드라마"],"mood":"#2d241c","tags":["여행","비엔나","대화","하루","유럽"]},{"id":"eternal","tmdbId":38,"ko":"이터널 선샤인","en":"Eternal Sunshine of the Spotless Mind","year":2004,"decade":2000,"dir":"미셸 공드리","country":"미국","lang":"en","aisle":"drama","genres":["로맨스","SF","드라마"],"mood":"#1b2c3b","tags":["기억","이별","겨울","감성","아카데미"]},{"id":"her","tmdbId":152601,"ko":"그녀","en":"Her","year":2013,"decade":2010,"dir":"스파이크 존즈","country":"미국","lang":"en","aisle":"drama","genres":["로맨스","SF","드라마"],"mood":"#422120","tags":["인공지능","고독","사랑","색감","아카데미"]},{"id":"summer500","tmdbId":0,"ko":"500일의 썸머","en":"(500) Days of Summer","year":2009,"decade":2000,"dir":"마크 웹","country":"미국","lang":"en","aisle":"drama","genres":["로맨스","코미디","드라마"],"mood":"#1f2e3b","tags":["연애","이별","인디팝","LA"]},{"id":"brokeback","tmdbId":0,"ko":"브로크백 마운틴","en":"Brokeback Mountain","year":2005,"decade":2000,"dir":"이안","country":"미국","lang":"en","aisle":"drama","genres":["로맨스","드라마"],"mood":"#1d2a33","tags":["사랑","서부","아카데미","여운"]},{"id":"carol","tmdbId":0,"ko":"캐롤","en":"Carol","year":2015,"decade":2010,"dir":"토드 헤인즈","country":"미국","lang":"en","aisle":"drama","genres":["로맨스","드라마"],"mood":"#30231b","tags":["겨울","뉴욕","시대극","칸","사랑"]},{"id":"cmbyn","tmdbId":0,"ko":"콜 미 바이 유어 네임","en":"Call Me by Your Name","year":2017,"decade":2010,"dir":"루카 구아다니노","country":"이탈리아","lang":"en","aisle":"drama","genres":["로맨스","드라마"],"mood":"#243025","tags":["여름","이탈리아","첫사랑","아카데미"]},{"id":"moonlight","tmdbId":0,"ko":"문라이트","en":"Moonlight","year":2016,"decade":2010,"dir":"배리 젠킨스","country":"미국","lang":"en","aisle":"drama","genres":["드라마"],"mood":"#182436","tags":["성장","A24","아카데미","바다"]},{"id":"mononoke","tmdbId":128,"ko":"모노노케 히메","en":"Princess Mononoke","year":1997,"decade":1990,"dir":"미야자키 하야오","country":"일본","lang":"ja","aisle":"drama","genres":["애니메이션","판타지","액션"],"mood":"#192d22","tags":["지브리","자연","일본","판타지"]},{"id":"akira","tmdbId":0,"ko":"아키라","en":"Akira","year":1988,"decade":1980,"dir":"오토모 가츠히로","country":"일본","lang":"ja","aisle":"drama","genres":["애니메이션","SF","액션"],"mood":"#381818","tags":["사이버펑크","일본","오토바이","디스토피아"]},{"id":"gits","tmdbId":0,"ko":"공각기동대","en":"Ghost in the Shell","year":1995,"decade":1990,"dir":"오시이 마모루","country":"일본","lang":"ja","aisle":"drama","genres":["애니메이션","SF","철학"],"mood":"#14292e","tags":["사이버펑크","인공지능","일본","철학"]},{"id":"perfectblue","tmdbId":0,"ko":"퍼펙트 블루","en":"Perfect Blue","year":1997,"decade":1990,"dir":"곤 사토시","country":"일본","lang":"ja","aisle":"drama","genres":["애니메이션","스릴러","미스터리"],"mood":"#1d1b36","tags":["심리전","아이돌","일본","자아분열"]}],"cinephile":[{"id":"stalker","tmdbId":1398,"ko":"스토커","en":"Stalker","year":1979,"decade":1970,"dir":"안드레이 타르코프스키","country":"소련","lang":"ru","aisle":"sf","genres":["SF","아트하우스","고전"],"mood":"#24241c","tags":["슬로우시네마","존","철학","롱테이크","시적영화"]},{"id":"solaris","tmdbId":593,"ko":"솔라리스","en":"Solaris","year":1972,"decade":1970,"dir":"안드레이 타르코프스키","country":"소련","lang":"ru","aisle":"sf","genres":["SF","아트하우스","우주"],"mood":"#1b262e","tags":["슬로우시네마","우주","기억","바다","칸"]},{"id":"clockwork","tmdbId":0,"ko":"시계태엽 오렌지","en":"A Clockwork Orange","year":1971,"decade":1970,"dir":"스탠리 큐브릭","country":"영국","lang":"en","aisle":"sf","genres":["SF","범죄","고전"],"mood":"#382214","tags":["디스토피아","풍자","클래식음악","고전"]},{"id":"brazil","tmdbId":0,"ko":"브라질","en":"Brazil","year":1985,"decade":1980,"dir":"테리 길리엄","country":"영국","lang":"en","aisle":"sf","genres":["SF","코미디","디스토피아"],"mood":"#242830","tags":["관료주의","디스토피아","풍자","초현실"]},{"id":"monkeys12","tmdbId":0,"ko":"12 몽키즈","en":"Twelve Monkeys","year":1995,"decade":1990,"dir":"테리 길리엄","country":"미국","lang":"en","aisle":"sf","genres":["SF","스릴러","미스터리"],"mood":"#24211c","tags":["시간여행","바이러스","디스토피아","반전"]},{"id":"strangelove","tmdbId":0,"ko":"닥터 스트레인지러브","en":"Dr. Strangelove","year":1964,"decade":1960,"dir":"스탠리 큐브릭","country":"영국","lang":"en","aisle":"sf","genres":["코미디","전쟁","고전"],"mood":"#1e1e21","tags":["흑백","냉전","풍자","핵전쟁","고전"]},{"id":"metropolis","tmdbId":0,"ko":"메트로폴리스","en":"Metropolis","year":1927,"decade":1920,"dir":"프리츠 랑","country":"독일","lang":"de","aisle":"sf","genres":["SF","고전","무성영화"],"mood":"#212126","tags":["흑백","무성영화","독일표현주의","디스토피아","고전"]},{"id":"lajetee","tmdbId":0,"ko":"라 제테","en":"La Jetée","year":1962,"decade":1960,"dir":"크리스 마르케","country":"프랑스","lang":"fr","aisle":"sf","genres":["SF","아트하우스","고전"],"mood":"#212121","tags":["흑백","포토로망","시간여행","프랑스","기억"]},{"id":"undertheskin","tmdbId":0,"ko":"언더 더 스킨","en":"Under the Skin","year":2013,"decade":2010,"dir":"조나단 글레이저","country":"영국","lang":"en","aisle":"sf","genres":["SF","호러","아트하우스"],"mood":"#181d26","tags":["외계인","스코틀랜드","A24","미니멀"]},{"id":"melancholia","tmdbId":0,"ko":"멜랑콜리아","en":"Melancholia","year":2011,"decade":2010,"dir":"라스 폰 트리에","country":"덴마크","lang":"en","aisle":"sf","genres":["SF","드라마","아트하우스"],"mood":"#1b2230","tags":["종말","행성","우울","칸"]},{"id":"holymotors","tmdbId":0,"ko":"홀리 모터스","en":"Holy Motors","year":2012,"decade":2010,"dir":"레오 까락스","country":"프랑스","lang":"fr","aisle":"sf","genres":["드라마","판타지","아트하우스"],"mood":"#211926","tags":["프랑스","파리","리무진","초현실","칸"]},{"id":"videodrome","tmdbId":0,"ko":"비디오드롬","en":"Videodrome","year":1983,"decade":1980,"dir":"데이빗 크로넨버그","country":"캐나다","lang":"en","aisle":"sf","genres":["SF","호러","컬트"],"mood":"#2e1820","tags":["바디호러","비디오","미디어","컬트"]},{"id":"vertigo","tmdbId":426,"ko":"현기증","en":"Vertigo","year":1958,"decade":1950,"dir":"알프레드 히치콕","country":"미국","lang":"en","aisle":"horror","genres":["미스터리","스릴러","고전"],"mood":"#361c18","tags":["서스펜스","집착","고전","샌프란시스코","고소공포증"]},{"id":"rearwindow","tmdbId":567,"ko":"이창","en":"Rear Window","year":1954,"decade":1950,"dir":"알프레드 히치콕","country":"미국","lang":"en","aisle":"horror","genres":["미스터리","스릴러","고전"],"mood":"#2d251b","tags":["서스펜스","관음","사진작가","고전","아파트"]},{"id":"rosemary","tmdbId":805,"ko":"로즈메리의 아기","en":"Rosemary's Baby","year":1968,"decade":1960,"dir":"로만 폴란스키","country":"미국","lang":"en","aisle":"horror","genres":["호러","스릴러","고전"],"mood":"#2e1f1c","tags":["오컬트","아파트","불안","고전"]},{"id":"kane","tmdbId":15,"ko":"시민 케인","en":"Citizen Kane","year":1941,"decade":1940,"dir":"오슨 웰스","country":"미국","lang":"en","aisle":"horror","genres":["드라마","미스터리","고전"],"mood":"#1e1d1c","tags":["흑백","고전","언론","로즈버드","딥포커스"]},{"id":"mulholland","tmdbId":0,"ko":"멀홀랜드 드라이브","en":"Mulholland Drive","year":2001,"decade":2000,"dir":"데이빗 린치","country":"미국","lang":"en","aisle":"horror","genres":["미스터리","스릴러","아트하우스"],"mood":"#1a1f36","tags":["꿈","초현실","LA","칸","미스터리"]},{"id":"bluevelvet","tmdbId":0,"ko":"블루 벨벳","en":"Blue Velvet","year":1986,"decade":1980,"dir":"데이빗 린치","country":"미국","lang":"en","aisle":"horror","genres":["미스터리","스릴러","누아르"],"mood":"#191c33","tags":["초현실","소도시","귀","컬트"]},{"id":"suspiria77","tmdbId":0,"ko":"서스페리아 (1977)","en":"Suspiria","year":1977,"decade":1970,"dir":"다리오 아르젠토","country":"이탈리아","lang":"it","aisle":"horror","genres":["호러","미스터리","컬트"],"mood":"#42151f","tags":["발레","마녀","원색","이탈리아","지알로"]},{"id":"eyeswithout","tmdbId":0,"ko":"눈 없는 얼굴","en":"Eyes Without a Face","year":1960,"decade":1960,"dir":"조르주 프랑주","country":"프랑스","lang":"fr","aisle":"horror","genres":["호러","고전","아트하우스"],"mood":"#212124","tags":["흑백","가면","프랑스","고전"]},{"id":"dontlooknow","tmdbId":0,"ko":"지금 보면 안 돼","en":"Don't Look Now","year":1973,"decade":1970,"dir":"니콜라스 뢰그","country":"영국","lang":"en","aisle":"horror","genres":["호러","스릴러","미스터리"],"mood":"#2b191b","tags":["베니스","빨간코트","편집","고전"]},{"id":"repulsion","tmdbId":0,"ko":"혐오","en":"Repulsion","year":1965,"decade":1960,"dir":"로만 폴란스키","country":"영국","lang":"en","aisle":"horror","genres":["호러","심리","고전"],"mood":"#1f1f22","tags":["흑백","고립","런던","심리전","베를린"]},{"id":"funnygames","tmdbId":0,"ko":"퍼니 게임 (1997)","en":"Funny Games","year":1997,"decade":1990,"dir":"미하엘 하네케","country":"오스트리아","lang":"de","aisle":"horror","genres":["스릴러","호러","아트하우스"],"mood":"#262626","tags":["메타영화","제4의벽","별장","칸"]},{"id":"m1931","tmdbId":832,"ko":"M","en":"M","year":1931,"decade":1930,"dir":"프리츠 랑","country":"독일","lang":"de","aisle":"horror","genres":["범죄","스릴러","고전"],"mood":"#1c1c1e","tags":["흑백","휘파람","독일","고전","유성영화"]},{"id":"burning","tmdbId":491584,"ko":"버닝","en":"Burning","year":2018,"decade":2010,"dir":"이창동","country":"한국","lang":"ko","aisle":"kr","genres":["미스터리","드라마","스릴러"],"mood":"#301d19","tags":["비닐하우스","무라카미 하루키","한국","칸","여운"]},{"id":"oasis","tmdbId":0,"ko":"오아시스","en":"Oasis","year":2002,"decade":2000,"dir":"이창동","country":"한국","lang":"ko","aisle":"kr","genres":["드라마","로맨스"],"mood":"#262922","tags":["베니스","사랑","한국","작가주의"]},{"id":"peppermint","tmdbId":0,"ko":"박하사탕","en":"Peppermint Candy","year":1999,"decade":1990,"dir":"이창동","country":"한국","lang":"ko","aisle":"kr","genres":["드라마"],"mood":"#22292d","tags":["역순구성","현대사","기차","한국","칸"]},{"id":"poetry","tmdbId":0,"ko":"시","en":"Poetry","year":2010,"decade":2010,"dir":"이창동","country":"한국","lang":"ko","aisle":"kr","genres":["드라마"],"mood":"#242c24","tags":["시","강","한국","칸","각본상"]},{"id":"springgoes","tmdbId":0,"ko":"봄날은 간다","en":"One Fine Spring Day","year":2001,"decade":2000,"dir":"허진호","country":"한국","lang":"ko","aisle":"kr","genres":["로맨스","드라마"],"mood":"#222d26","tags":["라면","소리","이별","한국","여운"]},{"id":"augxmas","tmdbId":0,"ko":"8월의 크리스마스","en":"Christmas in August","year":1998,"decade":1990,"dir":"허진호","country":"한국","lang":"ko","aisle":"kr","genres":["로맨스","드라마"],"mood":"#2b2820","tags":["사진관","여운","여름","한국","고전"]},{"id":"housemaid60","tmdbId":0,"ko":"하녀 (1960)","en":"The Housemaid","year":1960,"decade":1960,"dir":"김기영","country":"한국","lang":"ko","aisle":"kr","genres":["스릴러","드라마","고전"],"mood":"#1e1e1f","tags":["흑백","계단","한국고전","걸작"]},{"id":"savegreen","tmdbId":0,"ko":"지구를 지켜라!","en":"Save the Green Planet!","year":2003,"decade":2000,"dir":"장준환","country":"한국","lang":"ko","aisle":"kr","genres":["SF","코미디","스릴러"],"mood":"#1d2b22","tags":["컬트","외계인","블랙코미디","한국"]},{"id":"sympathy","tmdbId":0,"ko":"복수는 나의 것","en":"Sympathy for Mr. Vengeance","year":2002,"decade":2000,"dir":"박찬욱","country":"한국","lang":"ko","aisle":"kr","genres":["범죄","스릴러","드라마"],"mood":"#1d2626","tags":["복수3부작","한국","냉혹"]},{"id":"bittersweet","tmdbId":0,"ko":"달콤한 인생","en":"A Bittersweet Life","year":2005,"decade":2000,"dir":"김지운","country":"한국","lang":"ko","aisle":"kr","genres":["누아르","액션","범죄"],"mood":"#241d26","tags":["느와르","호텔","한국","칸"]},{"id":"thirdman","tmdbId":0,"ko":"제3의 사나이","en":"The Third Man","year":1949,"decade":1940,"dir":"캐롤 리드","country":"영국","lang":"en","aisle":"kr","genres":["누아르","미스터리","고전"],"mood":"#1d1d21","tags":["흑백","비엔나","관람차","칸","황금종려상","고전"]},{"id":"samourai","tmdbId":0,"ko":"한밤의 암살자","en":"Le Samouraï","year":1967,"decade":1960,"dir":"장피에르 멜빌","country":"프랑스","lang":"fr","aisle":"kr","genres":["범죄","누아르","고전"],"mood":"#1d222b","tags":["프랑스","트렌치코트","고독","느와르","고전"]},{"id":"mirror","tmdbId":1396,"ko":"거울","en":"Mirror","year":1975,"decade":1970,"dir":"안드레이 타르코프스키","country":"소련","lang":"ru","aisle":"auteur","genres":["드라마","아트하우스","고전"],"mood":"#242622","tags":["슬로우시네마","기억","시적영화","롱테이크"]},{"id":"sacrifice","tmdbId":0,"ko":"희생","en":"The Sacrifice","year":1986,"decade":1980,"dir":"안드레이 타르코프스키","country":"스웨덴","lang":"sv","aisle":"auteur","genres":["드라마","아트하우스"],"mood":"#212629","tags":["슬로우시네마","유작","롱테이크","칸"]},{"id":"nostalghia","tmdbId":0,"ko":"노스탤지아","en":"Nostalghia","year":1983,"decade":1980,"dir":"안드레이 타르코프스키","country":"이탈리아","lang":"it","aisle":"auteur","genres":["드라마","아트하우스"],"mood":"#242422","tags":["슬로우시네마","촛불","롱테이크","칸"]},{"id":"coldwar","tmdbId":440298,"ko":"콜드 워","en":"Cold War","year":2018,"decade":2010,"dir":"파벨 파블리코프스키","country":"폴란드","lang":"pl","aisle":"auteur","genres":["로맨스","음악","아트하우스"],"mood":"#1d1d21","tags":["흑백","재즈","폴란드","칸","사랑","4:3"]},{"id":"ida","tmdbId":0,"ko":"이다","en":"Ida","year":2013,"decade":2010,"dir":"파벨 파블리코프스키","country":"폴란드","lang":"pl","aisle":"auteur","genres":["드라마","아트하우스"],"mood":"#1f1f22","tags":["흑백","폴란드","수녀","4:3","아카데미"]},{"id":"persona","tmdbId":0,"ko":"페르소나","en":"Persona","year":1966,"decade":1960,"dir":"잉마르 베리만","country":"스웨덴","lang":"sv","aisle":"auteur","genres":["드라마","심리","고전"],"mood":"#1c1c1f","tags":["흑백","스웨덴","자아","섬","고전"]},{"id":"seventhseal","tmdbId":0,"ko":"제7의 봉인","en":"The Seventh Seal","year":1957,"decade":1950,"dir":"잉마르 베리만","country":"스웨덴","lang":"sv","aisle":"auteur","genres":["판타지","드라마","고전"],"mood":"#1d1f21","tags":["흑백","체스","죽음","스웨덴","칸","고전"]},{"id":"eighthalf","tmdbId":0,"ko":"8과 1/2","en":"8½","year":1963,"decade":1960,"dir":"페데리코 펠리니","country":"이탈리아","lang":"it","aisle":"auteur","genres":["드라마","판타지","고전"],"mood":"#212020","tags":["흑백","영화감독","이탈리아","아카데미","고전"]},{"id":"dolcevita","tmdbId":0,"ko":"달콤한 인생 (1960)","en":"La Dolce Vita","year":1960,"decade":1960,"dir":"페데리코 펠리니","country":"이탈리아","lang":"it","aisle":"auteur","genres":["드라마","고전"],"mood":"#1f1e22","tags":["흑백","로마","트레비분수","칸","황금종려상","고전"]},{"id":"blows400","tmdbId":0,"ko":"400번의 구타","en":"The 400 Blows","year":1959,"decade":1950,"dir":"프랑수아 트뤼포","country":"프랑스","lang":"fr","aisle":"auteur","genres":["드라마","고전"],"mood":"#212429","tags":["흑백","누벨바그","프랑스","바다","칸","고전"]},{"id":"breathless","tmdbId":0,"ko":"네 멋대로 해라","en":"Breathless","year":1960,"decade":1960,"dir":"장뤽 고다르","country":"프랑스","lang":"fr","aisle":"auteur","genres":["범죄","드라마","고전"],"mood":"#212124","tags":["흑백","누벨바그","점프컷","프랑스","베를린","고전"]},{"id":"paristexas","tmdbId":0,"ko":"파리, 텍사스","en":"Paris, Texas","year":1984,"decade":1980,"dir":"빔 벤더스","country":"독일","lang":"en","aisle":"auteur","genres":["드라마","로드무비","아트하우스"],"mood":"#33221a","tags":["로드무비","사막","네온","칸","황금종려상"]},{"id":"itmfl","tmdbId":843,"ko":"화양연화","en":"In the Mood for Love","year":2000,"decade":2000,"dir":"왕가위","country":"홍콩","lang":"cn","aisle":"drama","genres":["로맨스","드라마","아트하우스"],"mood":"#3d1619","tags":["홍콩","치파오","여운","영상미","사랑","칸"]},{"id":"chungking","tmdbId":11104,"ko":"중경삼림","en":"Chungking Express","year":1994,"decade":1990,"dir":"왕가위","country":"홍콩","lang":"cn","aisle":"drama","genres":["로맨스","드라마","아트하우스"],"mood":"#1b2e2a","tags":["홍콩","파인애플","유통기한","네온","사랑"]},{"id":"happytog","tmdbId":0,"ko":"해피 투게더","en":"Happy Together","year":1997,"decade":1990,"dir":"왕가위","country":"홍콩","lang":"cn","aisle":"drama","genres":["로맨스","드라마","아트하우스"],"mood":"#212936","tags":["홍콩","아르헨티나","이과수폭포","칸","사랑"]},{"id":"yiyi","tmdbId":25538,"ko":"하나 그리고 둘","en":"Yi Yi","year":2000,"decade":2000,"dir":"에드워드 양","country":"대만","lang":"zh","aisle":"drama","genres":["드라마","아트하우스"],"mood":"#1b2633","tags":["대만","가족","타이베이","칸","사진"]},{"id":"brighter","tmdbId":0,"ko":"고령가 소년 살인사건","en":"A Brighter Summer Day","year":1991,"decade":1990,"dir":"에드워드 양","country":"대만","lang":"zh","aisle":"drama","genres":["범죄","드라마","아트하우스"],"mood":"#1e2429","tags":["대만","청춘","60년대","걸작"]},{"id":"tokyostory","tmdbId":18148,"ko":"동경 이야기","en":"Tokyo Story","year":1953,"decade":1950,"dir":"오즈 야스지로","country":"일본","lang":"ja","aisle":"drama","genres":["드라마","고전","아트하우스"],"mood":"#242320","tags":["흑백","일본","가족","다다미쇼트","고전"]},{"id":"sevensamurai","tmdbId":0,"ko":"7인의 사무라이","en":"Seven Samurai","year":1954,"decade":1950,"dir":"구로사와 아키라","country":"일본","lang":"ja","aisle":"drama","genres":["액션","드라마","고전"],"mood":"#21211e","tags":["흑백","사무라이","일본","베니스","고전"]},{"id":"shoplifters","tmdbId":505192,"ko":"어느 가족","en":"Shoplifters","year":2018,"decade":2010,"dir":"고레에다 히로카즈","country":"일본","lang":"ja","aisle":"drama","genres":["드라마","아트하우스"],"mood":"#29231d","tags":["일본","가족","칸","황금종려상","여운"]},{"id":"drivemycar","tmdbId":758866,"ko":"드라이브 마이 카","en":"Drive My Car","year":2021,"decade":2020,"dir":"하마구치 류스케","country":"일본","lang":"ja","aisle":"drama","genres":["드라마","아트하우스"],"mood":"#301c1c","tags":["일본","무라카미 하루키","연극","칸","아카데미","사브"]},{"id":"portrait","tmdbId":531428,"ko":"타오르는 여인의 초상","en":"Portrait of a Lady on Fire","year":2019,"decade":2010,"dir":"셀린 시아마","country":"프랑스","lang":"fr","aisle":"drama","genres":["로맨스","드라마","아트하우스"],"mood":"#33221d","tags":["프랑스","화가","바다","칸","시대극","사랑"]},{"id":"aftersun","tmdbId":0,"ko":"애프터썬","en":"Aftersun","year":2022,"decade":2020,"dir":"샬롯 웰스","country":"영국","lang":"en","aisle":"drama","genres":["드라마","아트하우스"],"mood":"#1d2e3b","tags":["캠코더","여름","튀르키예","A24","칸","여운"]},{"id":"pastlives","tmdbId":0,"ko":"패스트 라이브즈","en":"Past Lives","year":2023,"decade":2020,"dir":"셀린 송","country":"미국","lang":"en","aisle":"drama","genres":["로맨스","드라마","아트하우스"],"mood":"#212936","tags":["인연","뉴욕","서울","A24","여운"]}]};

const AISLE_META = {
  normal: [
    { key: "sf",     warp: "2 SF · 블록버스터", title: "SF · BLOCKBUSTER",       sub: "SF · 블록버스터",       pos: [-5.98, 0,  2.30], rotY:  Math.PI / 2 },
    { key: "horror", warp: "3 액션 · 판타지",   title: "ACTION · FANTASY",       sub: "액션 · 판타지 · 스릴러", pos: [-5.98, 0, -2.90], rotY:  Math.PI / 2 },
    { key: "kr",     warp: "4 한국 · 흥행",     title: "KOREAN HITS · CRIME",    sub: "한국 흥행 · 범죄",       pos: [ 0.00, 0, -6.58], rotY:  0 },
    { key: "auteur", warp: "5 현대 명작",       title: "MODERN CLASSICS",        sub: "현대 명작 · 드라마",     pos: [ 5.98, 0, -2.90], rotY: -Math.PI / 2 },
    { key: "drama",  warp: "6 로맨스 · 애니",   title: "ROMANCE · MUSIC · ANIME",sub: "로맨스 · 음악 · 애니",   pos: [ 5.98, 0,  2.30], rotY: -Math.PI / 2 },
  ],
  hard: [
    { key: "sf",     warp: "2 SF · 디스토피아", title: "SF · DYSTOPIA · CYBER",  sub: "SF · 디스토피아",        pos: [-5.98, 0,  2.30], rotY:  Math.PI / 2 },
    { key: "horror", warp: "3 서스펜스 · 호러", title: "SUSPENSE · HORROR",      sub: "서스펜스 · 호러 · 심리", pos: [-5.98, 0, -2.90], rotY:  Math.PI / 2 },
    { key: "kr",     warp: "4 누아르 · 범죄",   title: "KOREAN NOIR · CRIME",    sub: "한국 누아르 · 범죄",     pos: [ 0.00, 0, -6.58], rotY:  0 },
    { key: "auteur", warp: "5 거장 · 비평",     title: "ACCLAIMED AUTEURS",      sub: "거장 · 비평 걸작",       pos: [ 5.98, 0, -2.90], rotY: -Math.PI / 2 },
    { key: "drama",  warp: "6 감성 · 재패니",   title: "INDIE · JAPANIMATION",   sub: "감성 드라마 · 애니",     pos: [ 5.98, 0,  2.30], rotY: -Math.PI / 2 },
  ],
  cinephile: [
    { key: "sf",     warp: "2 모더니즘 · 컬트", title: "MODERNIST SF · CULT",    sub: "모더니즘 SF · 컬트",     pos: [-5.98, 0,  2.30], rotY:  Math.PI / 2 },
    { key: "horror", warp: "3 고전 · 린치",     title: "CLASSIC SUSPENSE · LYNCH",sub: "고전 서스펜스 · 린치",  pos: [-5.98, 0, -2.90], rotY:  Math.PI / 2 },
    { key: "kr",     warp: "4 한국 작가·누아르",title: "KOREAN AUTEUR · NOIR",   sub: "한국 작가 · 클래식 누아르",pos: [ 0.00, 0, -6.58], rotY:  0 },
    { key: "auteur", warp: "5 슬로우 · 유럽",   title: "SLOW CINEMA · EUROPE",   sub: "슬로우 시네마 · 유럽",   pos: [ 5.98, 0, -2.90], rotY: -Math.PI / 2 },
    { key: "drama",  warp: "6 아시아 거장",     title: "ASIAN MASTERS · ART",    sub: "아시아 거장 · 아트",     pos: [ 5.98, 0,  2.30], rotY: -Math.PI / 2 },
  ],
};

// 단계별 난이도(1단계 ~ 6단계)에서 출제되는 손님 요청 풀
// tier: 1(기본) | 2(장면·소품 추리 + 복합) | 3(블라인드·고난도)
// count: 2 -> 2편 세트(더블 피처) 주문 (서로 다른 2편을 건네야 완료)
const REQUESTS_BY_DIFF = {
  normal: [
    // ── Tier 1 (1단계 오픈 첫날: 좁은 조건·명확한 힌트) ──
    { tier: 1, quote: "봉준호 감독의 한국 영화 중 2019년 칸 황금종려상과 아카데미를 휩쓴 작품 주세요.",
      hint: "한국 흥행·범죄 코너의 2019년작입니다.",
      test: f => f.id === "parasite", reward: 22000 },
    { tier: 1, quote: "2014년 웜홀 너머로 떠나는 우주 가족 드라마 블루레이 찾고 있어요.",
      hint: "SF·블록버스터 코너, 한스 짐머 음악의 2014년작이에요.",
      test: f => f.id === "interstellar", reward: 22000 },
    { tier: 1, quote: "지브리 작품 중 2001년 온천 마을을 배경으로 한 아카데미 수상작 주세요.",
      hint: "로맨스·애니 코너의 미야자키 하야오 2001년작이에요.",
      test: f => f.id === "spirited", reward: 22000 },
    { tier: 1, quote: "멕시코의 죽은 자들의 날과 기타 선율이 어우러진 2017년 픽사 애니 있나요?",
      hint: "로맨스·애니 코너의 2017년 픽사 가족 영화예요.",
      test: f => f.id === "coco", reward: 22000 },
    { tier: 1, quote: "사막 한가운데를 미친 듯이 질주하는 2015년 호주 액션 영화 블루레이 주세요!",
      hint: "액션·판타지 코너의 조지 밀러 감독작이에요.",
      test: f => f.id === "madmax", reward: 22000 },
    { tier: 1, quote: "치킨집으로 위장 잠입한 형사들이 대박 나는 한국 천만 코미디 영화 주세요.",
      hint: "한국 흥행·범죄 코너의 2019년 코미디예요.",
      test: f => f.id === "extremejob", reward: 21000 },
    { tier: 1, quote: "1994년 감옥 안에서 20년간 희망을 잃지 않는 클래식 드라마 블루레이 있나요?",
      hint: "현대 명작 코너의 1994년 고전이에요.",
      test: f => f.id === "shawshank", reward: 22000 },
    { tier: 1, quote: "1985년 드로리안 자동차를 타고 과거로 돌아가는 시간여행 고전 주세요!",
      hint: "SF·블록버스터 코너의 80년대 클래식이에요.",
      test: f => f.id === "bttf", reward: 22000 },

    // ── Tier 2 (2단계 단골 응대: 장면/소품 추리 + 복합·제외 조건 + 2편 세트) ──
    { tier: 2, quote: "빨간 약과 파란 약 중 하나를 골라 가상현실에서 깨어나는 1999년 사이버펑크 SF 주세요.",
      hint: "SF·블록버스터 코너, 1990년대 후반 총격전 명작이에요.",
      test: f => f.id === "matrix", reward: 25000 },
    { tier: 2, quote: "크리스토퍼 놀란 감독이 아닌, 2015년 화성에 홀로 남아 감자를 키우는 SF 영화 주세요.",
      hint: "SF·블록버스터 코너의 리들리 스콧 작품이에요.",
      test: f => f.id === "martian", reward: 26000 },
    { tier: 2, quote: "팽이가 쓰러지는지 끝까지 지켜보게 만드는 꿈속의 하이스트 스릴러 주세요.",
      hint: "SF·블록버스터 코너, 2010년 무의식 소재 영화예요.",
      test: f => f.id === "inception", reward: 25000 },
    { tier: 2, quote: "소리 내면 죽는 세상에서 침묵 속에 가족을 지키는 2018년 호러 스릴러 있나요?",
      hint: "액션·판타지 코너의 침묵 생존 호러예요.",
      test: f => f.id === "quietplace", reward: 26000 },
    { tier: 2, quote: "1차 세계대전 전장을 끊김 없는 원테이크 카메라로 가로지르는 2019년 영국 전쟁 영화 주세요.",
      hint: "액션·판타지 코너의 샘 멘데스 감독작이에요.",
      test: f => f.id === "m1917", reward: 27000 },
    { tier: 2, quote: "풍수지리와 굿판이 얽히는 2024년 한국 천만 오컬트 미스터리 주세요.",
      hint: "한국 흥행·범죄 코너의 최신 2024년작이에요.",
      test: f => f.id === "exhuma", reward: 25000 },
    { tier: 2, quote: "자신의 인생 전체가 24시간 생중계되는 세트장인 줄 몰랐던 남자의 1998년 영화 주세요.",
      hint: "현대 명작 코너의 피터 위어 1998년작이에요.",
      test: f => f.id === "truman", reward: 26000 },
    { tier: 2, quote: "아이슬란드로 직접 사진을 찾으러 떠나며 껍질을 깨는 2013년 힐링 모험 영화 있나요?",
      hint: "현대 명작 코너의 여행·사진 테마 작품이에요.",
      test: f => f.id === "walter", reward: 26000 },
    { tier: 2, quote: "머릿속 다섯 감정이 본부에서 소녀의 성장을 돕는 2015년 픽사 애니 주세요.",
      hint: "로맨스·애니 코너의 2015년작이에요.",
      test: f => f.id === "insideout", reward: 25000 },
    { tier: 2, quote: "재즈 피아니스트가 사후 세계 직전에서 살아 숨 쉬는 순간의 의미를 깨닫는 2020년 애니 주세요.",
      hint: "로맨스·애니 코너의 2020년 뉴욕 재즈 애니예요.",
      test: f => f.id === "soul", reward: 26000 },
    { tier: 2, quote: "화투판과 찰진 대사로 전설이 된 2006년 한국 범죄 도박극 블루레이 있나요?",
      hint: "한국 흥행·범죄 코너의 최동훈 2006년작이에요.",
      test: f => f.id === "tazza", reward: 26000 },
    { tier: 2, quote: "장도리 복도 액션과 충격적인 반전으로 칸을 뒤흔든 2003년 한국 스릴러 주세요.",
      hint: "한국 흥행·범죄 코너의 2003년 복수극이에요.",
      test: f => f.id === "oldboy", reward: 26000 },
    { tier: 2, count: 2, quote: "【2편 세트】 서로 다른 감독의 한국 천만 관객 영화 2편을 묶어 주세요!",
      hint: "한국 흥행·범죄 코너에서 천만영화 2편을 서로 다른 감독으로 고르세요.",
      test: (f, picked) => f.tags.includes("천만영화") && (!picked.length || picked.every(p => p.dir !== f.dir)),
      reward: 36000 },
    { tier: 2, count: 2, quote: "【2편 세트】 영국 또는 일본 감독의 영화로 2편 세트 추천해 주세요!",
      hint: "액션·판타지, 현대 명작, 로맨스·애니 코너에서 영국·일본작 2편을 찾으세요.",
      test: (f) => f.country === "영국" || f.country === "일본",
      reward: 35000 },
  ],
  hard: [
    // ── Tier 2 (3단계 비평 컬렉션: 좁은 단서 + 2편 세트) ──
    { tier: 2, quote: "일곱 가지 대죄를 따라 비 내리는 도시의 연쇄살인을 쫓는 1995년 스릴러 주세요.",
      hint: "한국 누아르·범죄 코너의 1995년 충격 결말작이에요.",
      test: f => f.id === "se7en", reward: 28000 },
    { tier: 2, quote: "아기가 태어나지 않는 2027년 디스토피아 영국을 롱테이크로 담은 2006년 SF 주세요.",
      hint: "SF·디스토피아 코너의 알폰소 쿠아론 2006년작이에요.",
      test: f => f.id === "childrenofmen", reward: 30000 },
    { tier: 2, quote: "외계인의 원형 문자를 해독하며 시간의 개념이 바뀌는 2016년 언어학 SF 주세요.",
      hint: "SF·디스토피아 코너의 2016년 철학 SF예요.",
      test: f => f.id === "arrival", reward: 29000 },
    { tier: 2, quote: "백야의 스웨덴 시골 축제에서 대낮에 벌어지는 기묘한 민속 호러 주세요.",
      hint: "서스펜스·호러 코너의 2019년 A24 공포예요.",
      test: f => f.id === "midsommar", reward: 29000 },
    { tier: 2, quote: "남극 연구 기지에서 누가 괴물인지 서로 의심하는 1982년 고립 SF 호러 주세요.",
      hint: "서스펜스·호러 코너의 존 카펜터 1982년작이에요.",
      test: f => f.id === "thing", reward: 30000 },
    { tier: 2, quote: "배경음악 없이 동전 던지기로 생사를 가르는 2007년 사막 범죄 스릴러 주세요.",
      hint: "한국 누아르·범죄 코너의 2007년 아카데미 작품상작이에요.",
      test: f => f.id === "nocountry", reward: 30000 },
    { tier: 2, quote: "피가 튀도록 드럼 스틱을 쥐고 광기 어린 지휘자와 맞서는 2014년 음악 영화 주세요.",
      hint: "거장·비평 코너의 2014년 재즈 드럼 영화예요.",
      test: f => f.id === "whiplash", reward: 28000 },
    { tier: 2, quote: "파스텔 색감과 완벽한 대칭 구도로 동유럽 호텔의 추억을 그린 2014년 동화 코미디 주세요.",
      hint: "거장·비평 코너의 웨스 앤더슨 2014년작이에요.",
      test: f => f.id === "gbh", reward: 29000 },
    { tier: 2, quote: "헤어진 연인의 기억을 지우는 시술 도중 기억을 지키려 도망치는 2004년 겨울 로맨스 주세요.",
      hint: "감성·애니 코너의 2004년 SF 로맨스예요.",
      test: f => f.id === "eternal", reward: 28000 },
    { tier: 2, quote: "아이돌을 그만두고 배우로 전향한 소녀의 자아가 무너지는 1997년 일본 심리 스릴러 애니 주세요.",
      hint: "감성·애니 코너의 곤 사토시 1997년작이에요.",
      test: f => f.id === "perfectblue", reward: 30000 },
    { tier: 2, count: 2, quote: "【2편 세트】 1990년대 개봉작 중 서로 다른 감독의 명작 2편을 묶어 주세요!",
      hint: "1990~1999년 작품 2편을 서로 다른 감독으로 골라보세요.",
      test: (f, picked) => f.decade === 1990 && (!picked.length || picked.every(p => p.dir !== f.dir)),
      reward: 42000 },
    { tier: 2, count: 2, quote: "【2편 세트】 A24 제작 또는 배급 작품 2편을 세트로 담아 주세요!",
      hint: "SF·디스토피아, 서스펜스·호러, 감성·애니 코너에서 A24 작품 2편을 찾으세요.",
      test: f => f.tags.includes("A24"),
      reward: 44000 },

    // ── Tier 3 (4단계 주말 러시: 블라인드 장면·오브제 단서 + VIP) ──
    { tier: 3, quote: "빗속 옥상 독백과 종이접기 유니콘으로 기억되는 1982년 사이버펑크 원조작 주세요.",
      hint: "SF·디스토피아 코너, 1982년 리들리 스콧 걸작이에요.",
      test: f => f.id === "bladerunner", reward: 32000 },
    { tier: 3, quote: "검은 모노리스와 붉은 눈의 인공지능 HAL 9000이 등장하는 1968년 우주 서사 주세요.",
      hint: "SF·디스토피아 코너의 1968년 고전이에요.",
      test: f => f.id === "2001", reward: 32000 },
    { tier: 3, quote: "고립된 저택에서 인공지능 여성의 의식을 튜링 테스트로 검증하는 2014년 영국 SF 주세요.",
      hint: "SF·디스토피아 코너의 2014년 심리전 SF예요.",
      test: f => f.id === "exmachina", reward: 32000 },
    { tier: 3, quote: "폭설에 갇힌 거대한 호텔과 정원 미로 속에서 아버지가 광기에 물드는 1980년 공포 고전 주세요.",
      hint: "서스펜스·호러 코너의 1980년작이에요.",
      test: f => f.id === "shining", reward: 31000 },
    { tier: 3, quote: "사건 현장을 밤새 카메라로 찍어 방송국에 파는 LA의 냉혈한 프리랜서 스릴러(2014) 주세요.",
      hint: "서스펜스·호러 코너의 LA 밤거리 스릴러예요.",
      test: f => f.id === "nightcrawler", reward: 32000 },
    { tier: 3, quote: "안개 낀 바닷가와 산을 오가며 피의자에게 빠져드는 2022년 한국 수사 멜로 주세요.",
      hint: "한국 누아르·범죄 코너의 2022년 칸 감독상작이에요.",
      test: f => f.id === "decision", reward: 31000 },
    { tier: 3, quote: "석유 시추와 탐욕으로 영혼이 황폐해져 가는 2007년 사막의 인물 대서사극 주세요.",
      hint: "거장·비평 코너의 폴 토마스 앤더슨 2007년작이에요.",
      test: f => f.id === "twbb", reward: 33000 },
    { tier: 3, quote: "브로드웨이 연극 무대 뒤를 원테이크와 재즈 드럼으로 따라가는 2014년 작품상작 주세요.",
      hint: "거장·비평 코너의 2014년 원테이크 블랙코미디예요.",
      test: f => f.id === "birdman", reward: 32000 },
    { tier: 3, quote: "기차에서 우연히 만난 두 사람이 비엔나에서 해 뜰 때까지 걸으며 대화하는 1995년 로맨스 주세요.",
      hint: "감성·애니 코너의 1995년 유럽 여행 로맨스예요.",
      test: f => f.id === "beforesunrise", reward: 31000 },
    { tier: 3, quote: "빨간 오토바이로 네오 도쿄를 질주하는 1988년 사이버펑크 재패니메이션 전설 주세요.",
      hint: "감성·애니 코너의 1988년작이에요.",
      test: f => f.id === "akira", reward: 31000 },
    { tier: 3, count: 2, quote: "【2편 세트】 서로 다른 감독의 1970년대 고전 명작 2편을 세트로 묶어 주세요!",
      hint: "1970~1979년 고전 2편을 서로 다른 감독으로 찾으세요.",
      test: (f, picked) => f.decade === 1970 && (!picked.length || picked.every(p => p.dir !== f.dir)),
      reward: 46000 },
    { tier: 3, count: 2, quote: "【2편 세트】 2010년대 한국 스릴러·미스터리 2편을 서로 다른 감독으로 골라 주세요!",
      hint: "한국 누아르·범죄 코너에서 2010년대 감독이 다른 2편을 찾으세요.",
      test: (f, picked) => f.country === "한국" && f.decade === 2010 && (!picked.length || picked.every(p => p.dir !== f.dir)),
      reward: 45000 },
  ],
  cinephile: [
    // ── Tier 2 (5단계 시네필 아카이브: 힌트 없음 · 단판 승부) ──
    { tier: 2, quote: "안개 낀 금지 구역 '존'으로 안내인을 따라 들어가 욕망을 마주하는 1979년 소련 SF 주세요.",
      hint: "모더니즘 SF 코너의 1979년 슬로우 시네마예요.",
      test: f => f.id === "stalker", reward: 35000 },
    { tier: 2, quote: "정지 사진만으로 시간여행과 기억을 엮어낸 1962년 프랑스 흑백 포토로망 주세요.",
      hint: "모더니즘 SF 코너의 1962년 프랑스 작품이에요.",
      test: f => f.id === "lajetee", reward: 38000 },
    { tier: 2, quote: "1958년 샌프란시스코, 고소공포증 형사가 집착과 환상에 빠져드는 서스펜스 걸작 주세요.",
      hint: "고전 서스펜스 코너의 1958년작이에요.",
      test: f => f.id === "vertigo", reward: 34000 },
    { tier: 2, quote: "'로즈버드'라는 마지막 말과 딥 포커스 촬영으로 영화사를 바꾼 1941년 흑백 걸작 주세요.",
      hint: "고전 서스펜스 코너의 1941년작이에요.",
      test: f => f.id === "kane", reward: 34000 },
    { tier: 2, quote: "휘파람 소리로 살인마를 추적하는 1931년 독일 초기 유성 범죄 고전 주세요.",
      hint: "고전 서스펜스 코너의 1931년 독일 고전이에요.",
      test: f => f.id === "m1931", reward: 36000 },
    { tier: 2, quote: "계단과 쥐약, 중산층 가정의 욕망을 강렬한 흑백으로 그려낸 1960년 한국영화 고전 주세요.",
      hint: "한국 작가·누아르 코너의 1960년작이에요.",
      test: f => f.id === "housemaid60", reward: 35000 },
    { tier: 2, quote: "다다미 높이의 낮은 카메라로 전후 일본 노부부의 쓸쓸함을 담은 1953년 고전 주세요.",
      hint: "아시아 거장 코너의 1953년 일본 고전이에요.",
      test: f => f.id === "tokyostory", reward: 35000 },
    { tier: 2, quote: "해변에서 죽음의 사신과 흑백 체스를 두는 1957년 스웨덴 고전 걸작 주세요.",
      hint: "슬로우·유럽 코너의 1957년 스웨덴 고전이에요.",
      test: f => f.id === "seventhseal", reward: 35000 },
    { tier: 2, quote: "4:3 흑백 화면과 재즈 선율 위로 폴란드 현대사의 사랑을 담은 2018년 칸 감독상작 주세요.",
      hint: "슬로우·유럽 코너의 2018년 폴란드 작품이에요.",
      test: f => f.id === "coldwar", reward: 34000 },
    { tier: 2, quote: "치파오와 좁은 골목, 말하지 못한 감정이 스며드는 2000년 홍콩 멜로의 정점 주세요.",
      hint: "아시아 거장 코너의 2000년 홍콩 작품이에요.",
      test: f => f.id === "itmfl", reward: 34000 },
    { tier: 2, quote: "유통기한 5월 1일 파인애플 통조림과 네온 불빛이 떠오르는 1994년 홍콩 영화 주세요.",
      hint: "아시아 거장 코너의 1994년작이에요.",
      test: f => f.id === "chungking", reward: 34000 },
    { tier: 2, quote: "빛바랜 미니DV 캠코더 영상으로 튀르키예의 여름 휴가를 되짚는 2022년 영국 A24 걸작 주세요.",
      hint: "아시아 거장 코너의 2022년작이에요.",
      test: f => f.id === "aftersun", reward: 35000 },

    // ── Tier 3 (6단계 마스터 큐레이터: 초고난도 미장센/소품 블라인드 + 2편 세트) ──
    { tier: 3, quote: "바닷가로 끝없이 달려가다 카메라를 응시하는 마지막 프리즈 프레임의 1959년 프랑스 작품 주세요.",
      hint: "슬로우·유럽 코너의 1959년 누벨바그 시초작이에요.",
      test: f => f.id === "blows400", reward: 38000 },
    { tier: 3, quote: "점프컷 편집으로 파리 거리를 질주하며 영화 문법을 뒤엎은 1960년 프랑스 범죄 고전 주세요.",
      hint: "슬로우·유럽 코너의 1960년 누벨바그작이에요.",
      test: f => f.id === "breathless", reward: 38000 },
    { tier: 3, quote: "트레비 분수 앞의 밤과 로마의 공허한 화려함을 담은 1960년 칸 황금종려상작 주세요.",
      hint: "슬로우·유럽 코너의 1960년 이탈리아 고전이에요.",
      test: f => f.id === "dolcevita", reward: 38000 },
    { tier: 3, quote: "전후 비엔나의 거대한 관람차와 지터 선율, 빛과 그림자의 1949년 영국 누아르 주세요.",
      hint: "한국 작가·누아르 코너의 1949년 칸 황금종려상작이에요.",
      test: f => f.id === "thirdman", reward: 39000 },
    { tier: 3, quote: "트렌치코트와 중절모, 새장 속 작은 새와 고독을 나누는 1967년 프랑스 킬러 누아르 주세요.",
      hint: "한국 작가·누아르 코너의 1967년 프랑스 작품이에요.",
      test: f => f.id === "samourai", reward: 39000 },
    { tier: 3, quote: "물의 도시 베니스, 붉은 코트와 충격적인 교차 편집으로 유명한 1973년 영국 호러 주세요.",
      hint: "고전 서스펜스 코너의 1973년작이에요.",
      test: f => f.id === "dontlooknow", reward: 40000 },
    { tier: 3, quote: "강렬한 원색 조명과 발레 학교의 마녀를 그린 1977년 이탈리아 지알로 호러 걸작 주세요.",
      hint: "고전 서스펜스 코너의 1977년 이탈리아 작품이에요.",
      test: f => f.id === "suspiria77", reward: 39000 },
    { tier: 3, quote: "꺼지지 않게 촛불을 들고 온천 풀을 건너는 9분 롱테이크가 압권인 1983년 슬로우 시네마 주세요.",
      hint: "슬로우·유럽 코너의 1983년작이에요.",
      test: f => f.id === "nostalghia", reward: 40000 },
    { tier: 3, quote: "관객에게 말을 걸고 리모컨으로 시간을 되감아 제4의 벽을 부수는 1997년 오스트리아 스릴러 주세요.",
      hint: "고전 서스펜스 코너의 1997년작이에요.",
      test: f => f.id === "funnygames", reward: 40000 },
    { tier: 3, quote: "라면 먹고 갈래요라는 대사와 녹음기 속 자연의 소리가 남은 2001년 한국 멜로 주세요.",
      hint: "한국 작가·누아르 코너의 2001년작이에요.",
      test: f => f.id === "springgoes", reward: 36000 },
    { tier: 3, quote: "시간을 거꾸로 거슬러 기차 선로 위의 절규에서 시작하는 1999년 한국 현대사 걸작 주세요.",
      hint: "한국 작가·누아르 코너의 1999년작이에요.",
      test: f => f.id === "peppermint", reward: 37000 },
    { tier: 3, quote: "파리 시내를 흰 리무진으로 돌며 하루에 아홉 가지 삶을 연기하는 2012년 초현실 프랑스 영화 주세요.",
      hint: "모더니즘 SF 코너의 2012년작이에요.",
      test: f => f.id === "holymotors", reward: 40000 },
    { tier: 3, count: 2, quote: "【2편 세트】 1960년대 이전(1920~1959년) 제작된 흑백 고전 2편을 세트로 골라 주세요!",
      hint: "1960년보다 먼저 개봉한 흑백 고전 2편을 찾으세요.",
      test: f => f.year < 1960 && f.tags.includes("흑백"),
      reward: 56000 },
    { tier: 3, count: 2, quote: "【2편 세트】 서로 다른 국가의 칸 황금종려상 수상작 2편을 묶어 주세요!",
      hint: "황금종려상 수상작 2편을 서로 다른 국적으로 찾으세요.",
      test: (f, picked) => f.tags.includes("황금종려상") && (!picked.length || picked.every(p => p.country !== f.country)),
      reward: 58000 },
    { tier: 3, count: 2, quote: "【2편 세트】 일본과 대만 거장 감독의 작품으로 각 1편씩(총 2편) 세트를 만들어 주세요!",
      hint: "아시아 거장 코너에서 일본작 1편 + 대만작 1편을 고르세요.",
      test: (f, picked) => (f.country === "일본" || f.country === "대만") && (!picked.length || picked.every(p => p.country !== f.country)),
      reward: 56000 },
  ],
};

// ── 6단계 커리어 스테이지 정의 (1단계 → 6단계 점진적 난이도 상승) ──
const STAGES = [
  {
    stage: 1, key: "s1", catalogKey: "normal",
    label: "1단계 · 오픈 첫날", shortLabel: "1단계", badgeCls: "normal",
    mult: 1.0, dailyTarget: 5, patience: 48, minRating: 3.0,
    hintAllowed: true, hintCost: 3000, maxMistakes: 3, wrongTimePenalty: 5,
    hideHoverMeta: true, hideHeldGenres: false, hideHeldAll: false,
    tiers: [1, 2], vipChance: 0, doubleChance: 0,
    signSub: "STAGE 1 · OPENING DAY (60 CLASSICS)",
    note: "대중 명작 60편 · 손님 5명 · 48초 · 기회 3회 · 유료 힌트(-₩3,000) · 호버 단서 숨김 · 평점 ★3.0+ 클리어",
  },
  {
    stage: 2, key: "s2", catalogKey: "normal",
    label: "2단계 · 단골의 시험", shortLabel: "2단계", badgeCls: "normal",
    mult: 1.25, dailyTarget: 6, patience: 40, minRating: 3.2,
    hintAllowed: true, hintCost: 4000, maxMistakes: 2, wrongTimePenalty: 8,
    hideHoverMeta: true, hideHeldGenres: false, hideHeldAll: false,
    tiers: [2], vipChance: 0.18, doubleChance: 0.28,
    signSub: "STAGE 2 · REGULARS & DOUBLE FEATURES",
    note: "대중 60편 · 손님 6명 · 40초 · 기회 2회 · 장면 추리 + 2편 세트 주문 등장 · 평점 ★3.2+ 클리어",
  },
  {
    stage: 3, key: "s3", catalogKey: "hard",
    label: "3단계 · 비평 컬렉션", shortLabel: "3단계", badgeCls: "hard",
    mult: 1.5, dailyTarget: 7, patience: 38, minRating: 3.3,
    hintAllowed: true, hintCost: 5000, maxMistakes: 2, wrongTimePenalty: 10,
    hideHoverMeta: true, hideHeldGenres: false, hideHeldAll: false,
    tiers: [2, 3], vipChance: 0.22, doubleChance: 0.25,
    signSub: "STAGE 3 · CRITICS & NOIR ARCHIVE (60 GEMS)",
    note: "비평·누아르·SF 60편 교체 · 손님 7명 · 38초 · 기회 2회 · 오답 -10초 · 평점 ★3.3+ 클리어",
  },
  {
    stage: 4, key: "s4", catalogKey: "hard",
    label: "4단계 · 주말 러시", shortLabel: "4단계", badgeCls: "hard",
    mult: 1.8, dailyTarget: 8, patience: 32, minRating: 3.4,
    hintAllowed: true, hintCost: 6000, maxMistakes: 2, wrongTimePenalty: 10,
    hideHoverMeta: true, hideHeldGenres: true, hideHeldAll: false,
    tiers: [3, 2], vipChance: 0.35, doubleChance: 0.32,
    signSub: "STAGE 4 · WEEKEND RUSH HOUR",
    note: "비평 60편 · 손님 8명 · 32초 · VIP 성급 손님 + 블라인드 장면 단서 + 장르 숨김 · 평점 ★3.4+ 클리어",
  },
  {
    stage: 5, key: "s5", catalogKey: "cinephile",
    label: "5단계 · 시네필 아카이브", shortLabel: "5단계", badgeCls: "cinephile",
    mult: 2.2, dailyTarget: 8, patience: 30, minRating: 3.5,
    hintAllowed: false, hintCost: 0, maxMistakes: 1, wrongTimePenalty: 0,
    hideHoverMeta: true, hideHeldGenres: true, hideHeldAll: false,
    tiers: [2, 3], vipChance: 0.25, doubleChance: 0.25,
    signSub: "STAGE 5 · AUTEUR MASTERPIECES (60 CLASSICS)",
    note: "거장·고전·슬로우 60편 교체 · 손님 8명 · 30초 · 힌트 금지 · 1회 오답 즉시 퇴장 · 평점 ★3.5+ 클리어",
  },
  {
    stage: 6, key: "s6", catalogKey: "cinephile",
    label: "6단계 · 마스터 큐레이터", shortLabel: "6단계", badgeCls: "cinephile",
    mult: 3.0, dailyTarget: 10, patience: 26, minRating: 3.8,
    hintAllowed: false, hintCost: 0, maxMistakes: 1, wrongTimePenalty: 0,
    hideHoverMeta: true, hideHeldGenres: true, hideHeldAll: true,
    tiers: [3], vipChance: 0.42, doubleChance: 0.35,
    signSub: "STAGE 6 · MASTER CURATOR FINAL TRIAL",
    note: "거장 60편 · 손님 10명 · 26초 · 힌트 금지 · 단판 승부 · 감독/연도/장르 전부 숨김 · 평점 ★3.8+ 클리어",
  },
];

const DIFFICULTIES = {};
STAGES.forEach(s => { DIFFICULTIES[s.key] = s; });
const LEGACY_DIFF_TO_STAGE = { normal: "s1", hard: "s3", cinephile: "s5" };
const STAGE_UNLOCK_LS = "shop3d_max_stage_v1";

const PERSONAS = [
  { name: "지민", role: "영화과 학생", coat: 0x3b4d63, hair: 0x1a1512, skin: 0xe6be9e, badge: "#3b82f6" },
  { name: "현우", role: "퇴근길 직장인", coat: 0x2d3238, hair: 0x181614, skin: 0xdeb391, badge: "#64748b" },
  { name: "서연", role: "시네필 단골", coat: 0x6e2b36, hair: 0x261a14, skin: 0xebd0b8, badge: "#d9466a" },
  { name: "도윤", role: "사운드 엔지니어", coat: 0x27473c, hair: 0x171717, skin: 0xdcb08c, badge: "#10b981" },
  { name: "민서", role: "독립출판 편집자", coat: 0x7c5a3c, hair: 0x2e1f16, skin: 0xe8c7ac, badge: "#d9933b" },
  { name: "준호", role: "블루레이 수집가", coat: 0x453759, hair: 0x1e1916, skin: 0xd8ac88, badge: "#8b5cf6" },
  { name: "하은", role: "재즈 피아니스트", coat: 0x5c2d42, hair: 0x141212, skin: 0xecd2bc, badge: "#ec4899" },
  { name: "태현", role: "영화 평론가", coat: 0x334756, hair: 0x221b15, skin: 0xdba984, badge: "#0ea5e9" },
];

// ═══════════════════════════════════════════════════════════════════════════
// 4. Web Audio 사운드 (매장 종소리 · 케이스 클릭 · 계산 성공 · 은은한 재즈 코드)
// ═══════════════════════════════════════════════════════════════════════════
class ShopAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.bgmTimer = null;
    this.chordIdx = 0;
  }
  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
  }
  tone(freq, dur, type = "sine", vol = 0.08, delay = 0) {
    if (this.muted) return;
    this.ensure();
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }
  doorChime() {
    this.tone(1046.5, 0.38, "triangle", 0.065, 0);
    this.tone(1318.5, 0.55, "triangle", 0.055, 0.14);
  }
  pickCase() {
    this.tone(420, 0.07, "triangle", 0.05, 0);
    this.tone(640, 0.08, "sine", 0.04, 0.04);
  }
  putCase() {
    this.tone(360, 0.07, "triangle", 0.04, 0);
  }
  success() {
    this.tone(523.25, 0.18, "triangle", 0.08, 0);
    this.tone(659.25, 0.22, "triangle", 0.08, 0.09);
    this.tone(783.99, 0.24, "triangle", 0.08, 0.18);
    this.tone(1046.5, 0.48, "sine", 0.07, 0.27);
  }
  wrong() {
    this.tone(240, 0.18, "sawtooth", 0.045, 0);
    this.tone(190, 0.28, "sawtooth", 0.045, 0.13);
  }
  startBgm() {
    if (this.bgmTimer) return;
    const chords = [
      [174.61, 220.00, 261.63, 329.63],
      [146.83, 220.00, 261.63, 349.23],
      [196.00, 246.94, 293.66, 349.23],
      [130.81, 196.00, 246.94, 329.63],
    ];
    const playChord = () => {
      if (this.muted || !this.ctx || this.ctx.state !== "running") return;
      const c = chords[this.chordIdx++ % chords.length];
      c.forEach((f, i) => this.tone(f, 2.7, "sine", 0.013, i * 0.06));
    };
    this.bgmTimer = setInterval(playChord, 3000);
  }
  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// 5. 캔버스 간판 · 폴백 포스터 텍스처 헬퍼
// ═══════════════════════════════════════════════════════════════════════════
function makeSignTex(title, sub, opts = {}) {
  const c = document.createElement("canvas");
  c.width = opts.w || 1024;
  c.height = opts.h || 256;
  const ctx = c.getContext("2d");
  ctx.fillStyle = opts.bg || "#121318";
  ctx.fillRect(0, 0, c.width, c.height);

  ctx.strokeStyle = opts.border || "#c89b52";
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, c.width - 20, c.height - 20);

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = opts.fg || "#f6e6c2";
  ctx.font = `800 ${opts.titleSize || 66}px "Archivo","Noto Sans KR",sans-serif`;
  ctx.fillText(title, c.width / 2, sub ? c.height * 0.42 : c.height * 0.52);

  if (sub) {
    ctx.fillStyle = opts.subFg || "#9eb8e0";
    ctx.font = `600 ${opts.subSize || 30}px "Noto Sans KR",sans-serif`;
    ctx.fillText(sub, c.width / 2, c.height * 0.75);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFallbackPosterTex(film) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 384;
  const ctx = c.getContext("2d");
  const grad = ctx.createLinearGradient(0, 0, 0, 384);
  grad.addColorStop(0, film.mood || "#1d2738");
  grad.addColorStop(1, "#0b0c10");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 384);

  ctx.fillStyle = "#1650b5";
  ctx.fillRect(0, 0, 256, 38);
  ctx.fillStyle = "#dbeafe";
  ctx.font = '800 16px "Archivo",sans-serif';
  ctx.textAlign = "center";
  ctx.fillText("Blu-ray Disc", 128, 25);

  ctx.strokeStyle = "rgba(255,255,255,.22)";
  ctx.lineWidth = 2;
  ctx.strokeRect(16, 52, 224, 316);

  ctx.fillStyle = "#f5f5f7";
  ctx.font = '800 22px "Noto Sans KR",sans-serif';
  const words = film.ko.split(" ");
  let lines = [], cur = "";
  for (const w of words) {
    const nxt = cur ? cur + " " + w : w;
    if (ctx.measureText(nxt).width > 196 && cur) { lines.push(cur); cur = w; }
    else cur = nxt;
  }
  if (cur) lines.push(cur);
  lines.slice(0, 3).forEach((ln, i) => {
    ctx.fillText(ln, 128, 175 + i * 30);
  });

  ctx.fillStyle = "#a5b4cc";
  ctx.font = '600 14px "Noto Sans KR",sans-serif';
  ctx.fillText(film.dir, 128, 300);
  ctx.fillStyle = "#f0be62";
  ctx.font = '700 13px "Archivo",sans-serif';
  ctx.fillText(String(film.year) + " · " + film.genres[0], 128, 326);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ═══════════════════════════════════════════════════════════════════════════
// 6. 3D 블루레이 가게 메인 앱 (60편 5구역 + 3단계 난이도 + 전체화면 + FPS 시점)
// ═══════════════════════════════════════════════════════════════════════════
class BlurayShop3D {
  constructor() {
    this.canvas = document.getElementById("gl");
    this.isMobile = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) || window.innerWidth < 760;
    this.audio = new ShopAudio();

    // 난이도 & 게임 상태
    this.diffKey = "normal";
    this.diff = DIFFICULTIES.normal;
    this.mode = "daily";
    this.running = false;
    this.money = 0;
    this.served = 0;
    this.correct = 0;
    this.attempts = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.rating = 5.0;
    this.usedReqIdx = new Set();
    this.pseudoFullscreen = false;

    const qs = new URLSearchParams(window.location.search);
    const qDiff = qs.get("diff");
    const qMode = qs.get("mode") === "endless" ? "endless" : "daily";
    this.maxUnlockedStage = 1;
    try {
      const savedMax = parseInt(localStorage.getItem(STAGE_UNLOCK_LS) || "1", 10);
      if (savedMax >= 1 && savedMax <= STAGES.length) this.maxUnlockedStage = savedMax;
    } catch (_) {}
    const mapped = LEGACY_DIFF_TO_STAGE[qDiff] || qDiff;
    const initKey = DIFFICULTIES[mapped] ? mapped : ("s" + Math.min(this.maxUnlockedStage, STAGES.length));
    this.diffKey = initKey;
    this.diff = DIFFICULTIES[this.diffKey];
    this.builtDiffKey = null;
    this.loadGen = 0;
    this._spawnTimer = null;
    this._postersReadyPromise = Promise.resolve();
    this._postersLoaded = false;

    // 3D 오브젝트 & 상태
    this.shelfRoot = null;
    this.mainSignMesh = null;
    this.caseRecords = [];
    this.caseById = new Map();
    this.interactables = [];
    this.hoveredCase = null;
    this.heldCase = null;
    this.customer = null;
    this.doorPivot = null;
    this.doorAngle = 0;
    this.doorTarget = 0;

    // 1인칭 카메라 / 이동 상태 (theater.js 동일 YXZ 규약: yaw=PI => +Z 출입문 정면)
    this.camPos = new THREE.Vector3(0, 1.65, -1.85);
    this.camTargetPos = null;
    this.yaw = Math.PI;
    this.pitch = -0.06;
    this.targetYaw = null;
    this.targetPitch = null;
    this.fpsLook = false;
    this.keys = {};
    this.joy = { x: 0, y: 0, id: null };
    this.dragging = false;
    this.dragMoved = false;
    this.lastPtr = { x: 0, y: 0 };
    this.raycaster = new THREE.Raycaster();
    this.ptrNdc = new THREE.Vector2();
    this.posterSz = "w185";

    this._initScene();
    this._buildBoutique();
    this._initSharedShelfAssets();
    this._rebuildShelvesForDifficulty(this.diffKey);
    this._bindUI();
    this._bindControls();
    const isMobUa = /Android|iPhone|iPad|iPod|Mobi/i.test(navigator.userAgent || "");
    const isCoarsePrimary = () => !!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
    const detectTouch = () => {
      document.body.classList.toggle("is-touch", isMobUa || isCoarsePrimary());
    };
    detectTouch();
    window.addEventListener("resize", detectTouch);
    window.addEventListener("touchstart", () => document.body.classList.add("is-touch"), { passive: true });
    window.addEventListener("pointermove", (e) => {
      if (e.pointerType === "mouse" && !isMobUa && !isCoarsePrimary()) {
        document.body.classList.remove("is-touch");
      }
    }, { passive: true });

    this._selectDifficulty(this.diffKey);
    if (qs.get("autostart") === "1") {
      this._startGame(qMode);
    } else {
      // 모달로 진입한 경우 모달 뒤에서 포스터 로딩이 진행되도록 커튼은 바로 걷고, 게임 시작 시 완료를 보장
      this._hideCurtain();
      document.body.classList.add("modal-open");
    }
    this._clock = new THREE.Clock();
    this._animate();
  }

  _initScene() {
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: !this.isMobile, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.isMobile ? 1.5 : 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = !this.isMobile;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b0b10);
    this.scene.fog = new THREE.FogExp2(0x0d0d13, 0.024);

    this.camera = new THREE.PerspectiveCamera(this.isMobile ? 64 : 56, window.innerWidth / window.innerHeight, 0.1, 65);
    this.camera.rotation.order = "YXZ";
    this.camera.position.copy(this.camPos);

    this.texLoader = new THREE.TextureLoader();

    // ── 따뜻한 재즈 바 + 5구역 블루레이 갤러리 조명 ──
    const hemi = new THREE.HemisphereLight(0xffe7c2, 0x1a1e2e, 0.78);
    this.scene.add(hemi);

    const keyLight = new THREE.PointLight(0xffd699, 24, 22, 1.5);
    keyLight.position.set(0, 3.9, -0.8);
    if (!this.isMobile) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.bias = -0.001;
    }
    this.scene.add(keyLight);

    const frontLight = new THREE.PointLight(0xffdfad, 20, 20, 1.5);
    frontLight.position.set(0, 3.9, 3.2);
    this.scene.add(frontLight);

    // 5개 진열대 전용 스포트 액센트
    [
      [-3.8, 3.3,  2.3, 0xffe4bc, 12],
      [-3.8, 3.3, -2.9, 0xffe4bc, 12],
      [ 0.0, 3.3, -4.6, 0x9bc4ff, 12],
      [ 3.8, 3.3, -2.9, 0xffe4bc, 12],
      [ 3.8, 3.3,  2.3, 0xffe4bc, 12],
    ].forEach(([lx, ly, lz, col, inten]) => {
      const pl = new THREE.PointLight(col, inten, 11, 1.6);
      pl.position.set(lx, ly, lz);
      this.scene.add(pl);
    });

    const streetGlow = new THREE.PointLight(0x4b7be5, 18, 18, 1.5);
    streetGlow.position.set(0, 2.8, 9.4);
    this.scene.add(streetGlow);
  }

  _loadPbr(path, repeat, isColor = true) {
    const t = this.texLoader.load(path);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (repeat) t.repeat.set(repeat[0], repeat[1]);
    t.anisotropy = this.maxAniso;
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  _buildBoutique() {
    const W = 12.8, H = 4.6, D = 14.0; // X: -6.4..+6.4, Z: -7.0..+7.0
    const S = "/watchroom/textures/shop/";

    // 1단계(즉시): 초경량 512px WebP 알베도 5장만 먼저 로드 (총 ~75KB, 첫 프레임 즉각 렌더)
    const matWoodFloor = new THREE.MeshStandardMaterial({
      map: this._loadPbr(S + "walnut_albedo.webp", [5, 5], true),
      color: 0xd8c6b4, roughness: 0.62, metalness: 0.05,
    });
    const matBrick = new THREE.MeshStandardMaterial({
      map: this._loadPbr(S + "brick_albedo.webp", [5, 2], true),
      color: 0xb8a397, roughness: 0.85,
    });
    const matDarkWood = new THREE.MeshStandardMaterial({
      map: this._loadPbr(S + "dark_wood_albedo.webp", [2, 2], true),
      color: 0x9c7b60, roughness: 0.55,
    });
    const matMarble = new THREE.MeshStandardMaterial({
      map: this._loadPbr(S + "marble_albedo.webp", [2, 1], true),
      roughness: 0.28, metalness: 0.08,
    });
    const matBrass = new THREE.MeshStandardMaterial({
      color: 0xd4a957, roughness: 0.28, metalness: 0.85,
    });
    const matCeil = new THREE.MeshStandardMaterial({ color: 0x131317, roughness: 0.92 });
    const matCarpet = new THREE.MeshStandardMaterial({
      map: this._loadPbr(S + "carpet_albedo.webp", [4, 4], true),
      color: 0x263044, roughness: 0.9,
    });

    // 2단계(지연): 첫 화면이 뜬 뒤 256px WebP 노멀·러프니스 맵을 비동기로 덧붙여 질감 완성
    setTimeout(() => {
      const attachNR = (mat, base, rep) => {
        mat.normalMap = this._loadPbr(S + base + "_normal.webp", rep, false);
        mat.roughnessMap = this._loadPbr(S + base + "_rough.webp", rep, false);
        mat.needsUpdate = true;
      };
      attachNR(matWoodFloor, "walnut", [5, 5]);
      attachNR(matBrick, "brick", [5, 2]);
      attachNR(matDarkWood, "dark_wood", [2, 2]);
      attachNR(matMarble, "marble", [2, 1]);
    }, 350);

    this.matDarkWood = matDarkWood;
    this.matBrass = matBrass;

    // 1. 바닥 & 중앙 러그 & 천장
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), matWoodFloor);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    const rug = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 6.2), matCarpet);
    rug.rotation.x = -Math.PI / 2;
    rug.position.set(0, 0.006, 2.4);
    rug.receiveShadow = true;
    this.scene.add(rug);

    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), matCeil);
    ceil.rotation.x = Math.PI / 2;
    ceil.position.y = H;
    this.scene.add(ceil);

    // 2. 좌/우/뒤 벽
    const wallL = new THREE.Mesh(new THREE.PlaneGeometry(D, H), matBrick);
    wallL.rotation.y = Math.PI / 2;
    wallL.position.set(-W / 2, H / 2, 0);
    this.scene.add(wallL);

    const wallR = new THREE.Mesh(new THREE.PlaneGeometry(D, H), matBrick);
    wallR.rotation.y = -Math.PI / 2;
    wallR.position.set(W / 2, H / 2, 0);
    this.scene.add(wallR);

    const wallBack = new THREE.Mesh(new THREE.PlaneGeometry(W, H), matBrick);
    wallBack.position.set(0, H / 2, -D / 2);
    this.scene.add(wallBack);

    // 좌/우 중앙 브라스 벽등 기둥 (전면/후면 진열대 구분)
    [-W / 2 + 0.14, W / 2 - 0.14].forEach(px => {
      const pil = new THREE.Mesh(new THREE.BoxGeometry(0.28, H, 0.34), matDarkWood);
      pil.position.set(px, H / 2, -0.30);
      this.scene.add(pil);
      const sconce = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.10, 0.34, 12),
        new THREE.MeshBasicMaterial({ color: 0xffe4b3 })
      );
      sconce.position.set(px + (px < 0 ? 0.18 : -0.18), 2.55, -0.30);
      this.scene.add(sconce);
    });

    // 3. 전면 유리 쇼윈도 + 여닫이 출입문 (Z = +7.0)
    const fz = D / 2;
    const matFrame = new THREE.MeshStandardMaterial({ color: 0x16171d, roughness: 0.4, metalness: 0.65 });
    const matGlass = new THREE.MeshPhysicalMaterial({
      color: 0xaad0ff, roughness: 0.08, metalness: 0.05, transparent: true, opacity: 0.16,
    });
    [-3.7, 3.7].forEach(x => {
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 3.4), matGlass);
      pane.rotation.y = Math.PI;
      pane.position.set(x, 2.2, fz - 0.02);
      this.scene.add(pane);
      const sill = new THREE.Mesh(new THREE.BoxGeometry(5.3, 0.52, 0.24), matDarkWood);
      sill.position.set(x, 0.26, fz);
      this.scene.add(sill);
    });
    const transom = new THREE.Mesh(new THREE.BoxGeometry(W, 0.72, 0.26), matFrame);
    transom.position.set(0, H - 0.36, fz);
    this.scene.add(transom);
    [-1.08, 1.08].forEach(x => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, H, 0.26), matFrame);
      post.position.set(x, H / 2, fz);
      this.scene.add(post);
    });

    this.doorPivot = new THREE.Group();
    this.doorPivot.position.set(-1.0, 0, fz);
    const doorGlass = new THREE.Mesh(new THREE.BoxGeometry(1.96, 3.15, 0.05), matGlass);
    doorGlass.position.set(0.98, 1.58, 0);
    const doorFrameT = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.12, 0.08), matFrame);
    doorFrameT.position.set(0.98, 3.18, 0);
    const doorFrameB = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.22, 0.08), matFrame);
    doorFrameB.position.set(0.98, 0.11, 0);
    const doorFrameL = new THREE.Mesh(new THREE.BoxGeometry(0.10, 3.22, 0.08), matFrame);
    doorFrameL.position.set(0.05, 1.61, 0);
    const doorFrameR = new THREE.Mesh(new THREE.BoxGeometry(0.10, 3.22, 0.08), matFrame);
    doorFrameR.position.set(1.93, 1.61, 0);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.65, 10), matBrass);
    handle.position.set(1.78, 1.28, -0.08);
    const openSign = new THREE.Mesh(
      new THREE.PlaneGeometry(0.56, 0.20),
      new THREE.MeshBasicMaterial({ map: makeSignTex("OPEN", "", { w: 256, h: 96, bg: "#0d1b33", border: "#4e95ff", fg: "#93c5fd", titleSize: 44 }) })
    );
    openSign.rotation.y = Math.PI;
    openSign.position.set(0.98, 2.08, -0.04);
    this.doorPivot.add(doorGlass, doorFrameT, doorFrameB, doorFrameL, doorFrameR, handle, openSign);
    this.scene.add(this.doorPivot);

    const street = new THREE.Mesh(
      new THREE.PlaneGeometry(28, 16),
      new THREE.MeshStandardMaterial({ color: 0x101218, roughness: 0.78 })
    );
    street.rotation.x = -Math.PI / 2;
    street.position.set(0, -0.02, fz + 8);
    this.scene.add(street);

    // 4. 대리석 체크아웃 카운터 (Z = -0.60, 플레이어는 Z = -1.85, 손님은 Z = +0.40)
    const counterGrp = new THREE.Group();
    const cz = -0.60;
    const cBody = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.02, 0.84), matDarkWood);
    cBody.position.set(0, 0.51, cz);
    cBody.castShadow = true; cBody.receiveShadow = true;
    const cTop = new THREE.Mesh(new THREE.BoxGeometry(3.56, 0.08, 1.00), matMarble);
    cTop.position.set(0, 1.05, cz);
    cTop.receiveShadow = true;
    const cTrim = new THREE.Mesh(new THREE.BoxGeometry(3.44, 0.04, 0.88), matBrass);
    cTrim.position.set(0, 0.08, cz);
    const posBase = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.06, 0.24), matFrame);
    posBase.position.set(1.20, 1.12, cz + 0.03);
    const posScr = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.28, 0.04),
      new THREE.MeshStandardMaterial({ color: 0x141926, emissive: 0x1c3a6e, emissiveIntensity: 0.65, roughness: 0.2 })
    );
    posScr.position.set(1.20, 1.32, cz + 0.05);
    posScr.rotation.y = -0.35;
    const lampStem = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.03, 0.42, 10), matBrass);
    lampStem.position.set(-1.30, 1.30, cz);
    const lampShade = new THREE.Mesh(
      new THREE.ConeGeometry(0.18, 0.14, 16, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x1d5b42, emissive: 0x3b2a10, emissiveIntensity: 0.4, side: THREE.DoubleSide })
    );
    lampShade.position.set(-1.30, 1.52, cz);
    counterGrp.add(cBody, cTop, cTrim, posBase, posScr, lampStem, lampShade);
    this.scene.add(counterGrp);

    // 5. 매장 메인 브라스 간판 (뒤쪽 벽 최상단)
    const mainSign = new THREE.Mesh(
      new THREE.PlaneGeometry(5.2, 0.86),
      new THREE.MeshBasicMaterial({
        map: makeSignTex("FILM ARCHIVE · BLU-RAY", "60 CURATED PHYSICAL MEDIA EDITIONS", {
          w: 1024, h: 192, bg: "#10131c", border: "#d4a957", fg: "#f7e8c6", subFg: "#7eb4ff", titleSize: 54, subSize: 22,
        }),
      })
    );
    mainSign.position.set(0, 4.02, -D / 2 + 0.04);
    this.mainSignMesh = mainSign;
    this.scene.add(mainSign);

    // 6. 천장 펜던트 조명 5구
    [[-3.0, 2.3], [3.0, 2.3], [0, -0.6], [-3.0, -2.9], [3.0, -2.9]].forEach(([px, pz]) => {
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1.0, 6), matFrame);
      cord.position.set(px, H - 0.50, pz);
      const shade = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.18, 18, 1, true), matBrass);
      shade.position.set(px, H - 1.02, pz);
      const bulb = new THREE.Mesh(
        new THREE.SphereGeometry(0.07, 12, 12),
        new THREE.MeshBasicMaterial({ color: 0xffe4b3 })
      );
      bulb.position.set(px, H - 1.08, pz);
      this.scene.add(cord, shade, bulb);
    });
  }

  _initSharedShelfAssets() {
    const bdFrameTex = this.texLoader.load("/shelf-bd-frame-m.webp");
    bdFrameTex.colorSpace = THREE.SRGBColorSpace;
    const phCv = document.createElement("canvas");
    phCv.width = 64; phCv.height = 96;
    const phCtx = phCv.getContext("2d");
    const phG = phCtx.createLinearGradient(0, 0, 0, 96);
    phG.addColorStop(0, "#1c2638"); phG.addColorStop(1, "#0d0f15");
    phCtx.fillStyle = phG; phCtx.fillRect(0, 0, 64, 96);
    phCtx.fillStyle = "#1650b5"; phCtx.fillRect(0, 0, 64, 11);
    const sharedPh = new THREE.CanvasTexture(phCv);
    sharedPh.colorSpace = THREE.SRGBColorSpace;

    const caseW = 0.56, caseH = 0.76, caseD = 0.072;
    this._shelfAssets = {
      caseW, caseH, caseD,
      sharedPlaceholderTex: sharedPh,
      matBdFrame: new THREE.MeshStandardMaterial({ map: bdFrameTex, transparent: true, alphaTest: 0.04, roughness: 0.25, metalness: 0.08 }),
      matBdPlastic: new THREE.MeshStandardMaterial({ color: 0x0d47a1, roughness: 0.26, metalness: 0.08 }),
      geoBody: new THREE.BoxGeometry(caseW, caseH, caseD),
      geoArt:  new THREE.PlaneGeometry(caseW * 0.90, caseH * 0.83),
      geoFrm:  new THREE.PlaneGeometry(caseW, caseH),
      geoHl:   new THREE.PlaneGeometry(caseW + 0.07, caseH + 0.07),
      geoRackBack:  new THREE.BoxGeometry(4.2, 3.06, 0.06),
      geoRackSide:  new THREE.BoxGeometry(0.10, 3.06, 0.42),
      geoRackPlank: new THREE.BoxGeometry(4.2, 0.065, 0.42),
      geoRackBar:   new THREE.BoxGeometry(4.04, 0.016, 0.016),
      geoPlaque:    new THREE.PlaneGeometry(3.4, 0.44),
    };
  }

  _disposeShelves() {
    if (!this.shelfRoot) return;
    const phTex = this._shelfAssets.sharedPlaceholderTex;
    for (const rec of this.caseRecords) {
      if (rec.artMat) {
        if (rec.artMat.map && rec.artMat.map !== phTex) rec.artMat.map.dispose();
        rec.artMat.dispose();
      }
      if (rec.hlMat) rec.hlMat.dispose();
    }
    this.shelfRoot.traverse((obj) => {
      if (obj.userData && obj.userData.isPlaque && obj.material) {
        if (obj.material.map) obj.material.map.dispose();
        obj.material.dispose();
      }
    });
    this.scene.remove(this.shelfRoot);
    this.shelfRoot = null;
    this.caseRecords = [];
    this.caseById.clear();
    this.interactables = [];
    this.hoveredCase = null;
    this.heldCase = null;
    const hp = document.getElementById("heldPanel");
    if (hp) hp.classList.remove("show");
  }

  _rebuildShelvesForDifficulty(diffKey) {
    const diffMeta = DIFFICULTIES[diffKey] || STAGES[0];
    const dk = CATALOGS[diffMeta.catalogKey] ? diffMeta.catalogKey : "normal";

    if (this.mainSignMesh && this.mainSignMesh.material) {
      if (this.mainSignMesh.material.map) this.mainSignMesh.material.map.dispose();
      this.mainSignMesh.material.map = makeSignTex("FILM ARCHIVE · BLU-RAY", diffMeta.signSub, {
        w: 1024, h: 192, bg: "#10131c", border: "#d4a957", fg: "#f7e8c6", subFg: "#7eb4ff", titleSize: 54, subSize: 22,
      });
      this.mainSignMesh.material.needsUpdate = true;
    }

    if (this.builtDiffKey === dk && this.shelfRoot) return;
    this._disposeShelves();
    this.builtDiffKey = dk;

    const shelfDefs = AISLE_META[dk] || AISLE_META.normal;
    const activeCatalog = CATALOGS[dk] || CATALOGS.normal;
    const A = this._shelfAssets;

    shelfDefs.forEach((def) => {
      const btn = document.querySelector(`.warp-btn[data-warp="${def.key}"]`);
      if (btn) btn.textContent = def.warp;
    });

    const rootGrp = new THREE.Group();
    const rowBaseYs = [2.14, 1.26, 0.38];

    shelfDefs.forEach(def => {
      const rack = new THREE.Group();
      rack.position.set(def.pos[0], def.pos[1], def.pos[2]);
      rack.rotation.y = def.rotY;

      const rackW = 4.2, rackH = 3.06, rackD = 0.42;
      const back = new THREE.Mesh(A.geoRackBack, this.matDarkWood);
      back.position.set(0, rackH / 2, -rackD / 2 + 0.03);
      rack.add(back);

      [-rackW / 2 + 0.05, rackW / 2 - 0.05].forEach(sx => {
        const side = new THREE.Mesh(A.geoRackSide, this.matDarkWood);
        side.position.set(sx, rackH / 2, 0);
        rack.add(side);
      });

      const shelfYs = [0.34, 1.22, 2.10, rackH - 0.04];
      shelfYs.forEach(sy => {
        const plank = new THREE.Mesh(A.geoRackPlank, this.matDarkWood);
        plank.position.set(0, sy, 0);
        plank.receiveShadow = true;
        rack.add(plank);
        const bar = new THREE.Mesh(A.geoRackBar, this.matBrass);
        bar.position.set(0, sy + 0.01, rackD / 2 + 0.005);
        rack.add(bar);
      });

      const plaque = new THREE.Mesh(
        A.geoPlaque,
        new THREE.MeshBasicMaterial({
          map: makeSignTex(def.sub, def.title, {
            w: 768, h: 120, bg: "#14161e", border: "#c89b52", fg: "#f7e6c4", subFg: "#80b3ff", titleSize: 40, subSize: 18,
          }),
        })
      );
      plaque.userData.isPlaque = true;
      plaque.position.set(0, rackH + 0.28, -0.04);
      rack.add(plaque);

      const films = activeCatalog.filter(f => f.aisle === def.key);
      films.forEach((film, idx) => {
        const row = Math.floor(idx / 4);
        const col = idx % 4;
        const localX = -1.41 + col * 0.94;
        const localY = rowBaseYs[row] + A.caseH / 2 + 0.006;
        const localZ = 0.05;

        const grp = new THREE.Group();
        grp.position.set(localX, localY, localZ);
        grp.rotation.x = -0.08;

        const body = new THREE.Mesh(A.geoBody, A.matBdPlastic);
        body.castShadow = !this.isMobile;
        grp.add(body);

        const artMat = new THREE.MeshStandardMaterial({
          map: A.sharedPlaceholderTex, emissive: 0xffffff, emissiveMap: A.sharedPlaceholderTex, emissiveIntensity: 0.12,
          roughness: 0.48, metalness: 0.02,
        });
        const art = new THREE.Mesh(A.geoArt, artMat);
        art.position.set(0, -A.caseH * 0.045, A.caseD / 2 + 0.002);
        grp.add(art);

        const frm = new THREE.Mesh(A.geoFrm, A.matBdFrame);
        frm.position.set(0, 0, A.caseD / 2 + 0.005);
        grp.add(frm);

        const hlMat = new THREE.MeshBasicMaterial({ color: 0x60a5fa, transparent: true, opacity: 0.0, side: THREE.DoubleSide });
        const hl = new THREE.Mesh(A.geoHl, hlMat);
        hl.position.set(0, 0, -A.caseD / 2 - 0.004);
        grp.add(hl);

        rack.add(grp);

        const rec = {
          film, rack, grp, artMat, hlMat,
          basePos: new THREE.Vector3(localX, localY, localZ),
          baseRotX: -0.08,
          pulled: 0,
          posterUrl: `/api/watch/shop-poster/${encodeURIComponent(film.id)}?sz=${this.posterSz}`,
          posterDataUrl: "",
        };
        body.userData.caseRec = rec;
        art.userData.caseRec = rec;
        frm.userData.caseRec = rec;
        this.caseRecords.push(rec);
        this.caseById.set(film.id, rec);
        this.interactables.push(body, art, frm);
      });

      rootGrp.add(rack);
    });

    this.shelfRoot = rootGrp;
    this.scene.add(rootGrp);
    if (this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.needsUpdate = true;
    }

    this._loadAllShopPostersFast(dk);
  }

  _showCurtain(diffLabel) {
    const el = document.getElementById("shopCurtain");
    if (!el) return;
    const t = document.getElementById("scTitle");
    if (t) t.textContent = `${diffLabel || this.diff.label} 블루레이 진열 중`;
    el.classList.remove("done");
  }

  _hideCurtain() {
    const el = document.getElementById("shopCurtain");
    if (el) el.classList.add("done");
  }

  _updateCurtainProgress(done, total) {
    const pct = total ? Math.min(100, Math.round((done / total) * 100)) : 100;
    const bar = document.getElementById("scBarFill");
    if (bar) bar.style.width = pct + "%";
    const txt = document.getElementById("scPct");
    if (txt) txt.textContent = `${done} / ${total} (${pct}%)`;
    const progEl = document.getElementById("posterProg");
    if (progEl) {
      if (done >= total) {
        progEl.style.display = "none";
      } else {
        progEl.style.display = "inline-flex";
        progEl.textContent = `포스터 ${done}/${total}`;
      }
    }
  }

  _decodePosterUri(rec, uri, gen) {
    return new Promise((resolve) => {
      if (!rec || !uri) { resolve(null); return; }
      const img = new Image();
      img.decoding = "async";
      const finish = (ok) => {
        if (!ok || gen !== this.loadGen) { resolve(null); return; }
        const tex = new THREE.Texture(img);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = this.maxAniso;
        tex.needsUpdate = true;
        rec.artMat.map = tex;
        rec.artMat.emissiveMap = tex;
        rec.artMat.needsUpdate = true;
        rec.posterDataUrl = uri;
        if (this.heldCase === rec) {
          const hp = document.getElementById("heldPoster");
          if (hp) hp.src = uri;
        }
        try { if (this.renderer && this.renderer.initTexture) this.renderer.initTexture(tex); } catch (_) {}
        resolve(tex);
      };
      img.onload = () => finish(true);
      img.onerror = () => finish(false);
      img.src = uri;
    });
  }

  _loadAllShopPostersFast(diffKey) {
    const gen = ++this.loadGen;
    const dk = CATALOGS[diffKey] ? diffKey : "normal";
    const activeCatalog = CATALOGS[dk];
    const total = activeCatalog.length;
    const aisles = ["sf", "horror", "kr", "auteur", "drama"];
    this._postersLoaded = false;
    this._updateCurtainProgress(0, total);

    const runLoad = async () => {
      let loaded = 0;
      const bump = () => {
        if (gen !== this.loadGen) return;
        loaded = Math.min(total, loaded + 1);
        this._updateCurtainProgress(loaded, total);
      };

      let cache = null;
      try { if ("caches" in window) cache = await caches.open("fa-shop3d-posters-v3"); } catch (_) {}

      const loadSingleFallback = (rec) => new Promise((resolve) => {
        this.texLoader.load(
          rec.posterUrl,
          (tex) => {
            if (gen !== this.loadGen) { tex.dispose(); resolve(); return; }
            tex.colorSpace = THREE.SRGBColorSpace;
            tex.anisotropy = this.maxAniso;
            rec.artMat.map = tex;
            rec.artMat.emissiveMap = tex;
            rec.artMat.needsUpdate = true;
            try { if (this.renderer && this.renderer.initTexture) this.renderer.initTexture(tex); } catch (_) {}
            bump();
            resolve();
          },
          undefined,
          () => {
            if (gen !== this.loadGen) { resolve(); return; }
            const fb = makeFallbackPosterTex(rec.film);
            rec.artMat.map = fb;
            rec.artMat.emissiveMap = fb;
            rec.artMat.needsUpdate = true;
            bump();
            resolve();
          }
        );
      });

      const loadAisle = async (aisle) => {
        const url = `/api/watch/shop-posters?diff=${encodeURIComponent(dk)}&sz=${this.posterSz}&aisle=${aisle}`;
        let bundle = null;
        try {
          if (cache) {
            const hit = await cache.match(url);
            if (hit) {
              const cachedBundle = await hit.json();
              if (cachedBundle && cachedBundle.posters && Object.keys(cachedBundle.posters).length >= 8) {
                bundle = cachedBundle;
              }
            }
          }
          if (!bundle) {
            const res = await fetch(url);
            if (res.ok) {
              const clone = res.clone();
              const parsed = await res.json();
              if (cache && parsed && parsed.posters && Object.keys(parsed.posters).length >= 8) {
                cache.put(url, clone).catch(() => {});
              }
              bundle = parsed;
            }
          }
        } catch (_) {}

        if (gen !== this.loadGen) return;
        const map = (bundle && bundle.posters) || {};
        const films = activeCatalog.filter(f => f.aisle === aisle);
        await Promise.all(films.map(async (f) => {
          const rec = this.caseById.get(f.id);
          if (!rec) return;
          const uri = map[f.id];
          if (uri) {
            const tex = await this._decodePosterUri(rec, uri, gen);
            if (tex) { bump(); return; }
          }
          await loadSingleFallback(rec);
        }));
      };

      await Promise.all(aisles.map(loadAisle));
      if (gen === this.loadGen) {
        this._postersLoaded = true;
        this._updateCurtainProgress(total, total);
        // 커튼을 걷기 직전 1프레임 선렌더하여 60개 텍스처 GPU 업로드를 깔끔하게 완료
        try { this.renderer.render(this.scene, this.camera); } catch (_) {}
      }
    };

    // 최대 8.5초 안전 캡을 두어 외부 TMDB 지연 시에도 무한 대기가 발생하지 않게 보장
    const p = runLoad();
    this._postersReadyPromise = Promise.race([
      p,
      new Promise((resolve) => setTimeout(resolve, 8500)),
    ]);
    return this._postersReadyPromise;
  }

  // ═════════════════════════════════════════════════════════════════════════
  // 7. 3D 애니메이션 손님 생성 & 행동 머신
  // ═════════════════════════════════════════════════════════════════════════
  _buildCustomerMesh(persona) {
    const grp = new THREE.Group();
    const matCoat  = new THREE.MeshStandardMaterial({ color: persona.coat, roughness: 0.72 });
    const matPants = new THREE.MeshStandardMaterial({ color: 0x1c1e26, roughness: 0.85 });
    const matSkin  = new THREE.MeshStandardMaterial({ color: persona.skin, roughness: 0.55 });
    const matHair  = new THREE.MeshStandardMaterial({ color: persona.hair, roughness: 0.78 });
    const matShoe  = new THREE.MeshStandardMaterial({ color: 0x111114, roughness: 0.5 });

    const legGeo = new THREE.CylinderGeometry(0.085, 0.075, 0.76, 10);
    const legL = new THREE.Group(); legL.position.set(-0.13, 0.76, 0);
    const legLM = new THREE.Mesh(legGeo, matPants); legLM.position.y = -0.38;
    const shoeL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.24), matShoe); shoeL.position.set(0, -0.74, 0.04);
    legL.add(legLM, shoeL);

    const legR = new THREE.Group(); legR.position.set(0.13, 0.76, 0);
    const legRM = new THREE.Mesh(legGeo, matPants); legRM.position.y = -0.38;
    const shoeR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.24), matShoe); shoeR.position.set(0, -0.74, 0.04);
    legR.add(legRM, shoeR);

    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.27, 0.78, 12), matCoat);
    torso.position.y = 1.13;
    torso.castShadow = !this.isMobile;

    const armGeo = new THREE.CylinderGeometry(0.065, 0.058, 0.62, 10);
    const armL = new THREE.Group(); armL.position.set(-0.29, 1.44, 0);
    const armLM = new THREE.Mesh(armGeo, matCoat); armLM.position.y = -0.28;
    armL.add(armLM);

    const armR = new THREE.Group(); armR.position.set(0.29, 1.44, 0);
    const armRM = new THREE.Mesh(armGeo, matCoat); armRM.position.y = -0.28;
    armR.add(armRM);

    const head = new THREE.Group();
    head.position.set(0, 1.68, 0);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.185, 16, 14), matSkin);
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.196, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58), matHair);
    hair.position.y = 0.02;
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x16161a });
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), eyeMat); eyeL.position.set(-0.065, 0.02, 0.165);
    const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), eyeMat); eyeR.position.set(0.065, 0.02, 0.165);
    head.add(skull, hair, eyeL, eyeR);

    const carried = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.32, 0.03),
      new THREE.MeshStandardMaterial({ color: 0x1e64d6, roughness: 0.25 })
    );
    carried.position.set(0.12, -0.46, 0.18);
    carried.rotation.x = -0.4;
    carried.visible = false;
    armR.add(carried);

    grp.add(legL, legR, torso, armL, armR, head);

    const hit = new THREE.Mesh(
      new THREE.CylinderGeometry(0.46, 0.46, 1.95, 8),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hit.position.y = 0.98;
    hit.userData.isCustomer = true;
    grp.add(hit);

    return { grp, head, armL, armR, legL, legR, carried, hit };
  }

  _spawnNextCustomer() {
    if (!this.running) return;
    if (this.mode === "daily" && this.served >= this.diff.dailyTarget) {
      this._finishDaily();
      return;
    }
    if (this.customer) {
      this.scene.remove(this.customer.grp);
      this.customer = null;
    }

    // 현재 난이도 전용 60편 진열대에 딱 맞는 요청 풀에서 출제
    const catKey = this.diff.catalogKey || "normal";
    const reqList = REQUESTS_BY_DIFF[catKey] || REQUESTS_BY_DIFF.normal;
    const allowedTiers = this.diff.tiers || [1, 2, 3];
    const wantDouble = (this.diff.doubleChance || 0) > 0 && Math.random() < this.diff.doubleChance;

    let eligible = reqList
      .map((r, i) => ({ r, i }))
      .filter(x => allowedTiers.includes(x.r.tier || 1) && (wantDouble ? (x.r.count === 2) : (x.r.count !== 2)));
    if (!eligible.length) {
      eligible = reqList.map((r, i) => ({ r, i })).filter(x => allowedTiers.includes(x.r.tier || 1));
    }
    if (!eligible.length) eligible = reqList.map((r, i) => ({ r, i }));

    let pool = eligible.filter(x => !this.usedReqIdx.has(x.i));
    if (!pool.length) { this.usedReqIdx.clear(); pool = eligible; }
    const pick = pool[Math.floor(Math.random() * pool.length)];
    this.usedReqIdx.add(pick.i);

    const isVip = !!(this.diff.vipChance && Math.random() < this.diff.vipChance);
    const needCount = pick.r.count || 1;
    let basePat = this.diff.patience * (needCount > 1 ? 1.38 : 1.0) * (isVip ? 0.78 : 1.0);
    if (this.mode === "endless" && this.served > 0) {
      basePat = Math.max(18, basePat * Math.pow(0.97, Math.min(18, this.served)));
    }
    basePat = Math.round(basePat);

    const persona = PERSONAS[Math.floor(Math.random() * PERSONAS.length)];
    const rig = this._buildCustomerMesh(persona);
    rig.grp.position.set(0, 0, 8.9);
    rig.grp.rotation.y = Math.PI;
    this.scene.add(rig.grp);

    this.customer = {
      ...rig,
      persona,
      req: pick.r,
      isVip,
      needCount,
      pickedFilms: [],
      state: "entering",
      animT: 0,
      reactT: 0,
      reactType: "",
      patience: basePat,
      maxPatience: basePat,
      mistakes: 0,
      hintUsed: false,
      chimePlayed: false,
    };

    this._setOrderVisible(false);
  }

  _updateCustomer(dt) {
    if (!this.running) return;
    const c = this.customer;
    if (!c) {
      this.doorTarget = 0;
      return;
    }
    c.animT += dt;

    const nearDoor = c.grp.position.z > 5.3 && c.grp.position.z < 8.5;
    this.doorTarget = nearDoor ? 1.25 : 0;

    if (c.state === "entering") {
      if (!c.chimePlayed && c.grp.position.z < 7.3) {
        c.chimePlayed = true;
        this.audio.doorChime();
      }
      const targetZ = 0.40;
      const speed = 3.1;
      c.grp.position.z = Math.max(targetZ, c.grp.position.z - speed * dt);
      const sw = Math.sin(c.animT * 9.5) * 0.45;
      c.legL.rotation.x = sw;  c.legR.rotation.x = -sw;
      c.armL.rotation.x = -sw * 0.6; c.armR.rotation.x = sw * 0.6;
      c.grp.position.y = Math.abs(Math.sin(c.animT * 9.5)) * 0.04;

      if (c.grp.position.z <= targetZ + 0.01) {
        c.state = "waiting";
        c.legL.rotation.x = c.legR.rotation.x = 0;
        c.armL.rotation.x = c.armR.rotation.x = 0;
        c.grp.position.y = 0;
        this._showCustomerOrder(c);
      }
    } else if (c.state === "waiting") {
      c.head.rotation.y = Math.sin(c.animT * 1.1) * 0.16;
      c.head.rotation.x = Math.sin(c.animT * 0.8) * 0.05;

      if (c.reactT > 0) {
        c.reactT = Math.max(0, c.reactT - dt);
        if (c.reactType === "no") c.head.rotation.y = Math.sin(c.reactT * 26) * 0.45;
      }

      // 일일 모드 또는 어려움/시네필 난이도에서는 인내심 타이머 작동
      const timed = true;
      if (timed) {
        c.patience = Math.max(0, c.patience - dt);
        const pct = (c.patience / c.maxPatience) * 100;
        const pf = document.getElementById("patFill");
        if (pf) {
          pf.style.width = pct + "%";
          pf.classList.toggle("low", pct < 25);
        }
        if (c.patience <= 0) {
          this.audio.wrong();
          this.streak = 0;
          this.rating = Math.max(1.0, +(this.rating - 0.45).toFixed(1));
          this.served++;
          this._updateStatsHUD();
          this._showToast("시간 초과! 손님이 그냥 돌아갔습니다.", "다음 손님이 곧 입장합니다.", "bad");
          this._sendCustomerOut(false);
        }
      }
    } else if (c.state === "leaving") {
      if (c.reactT > 0) {
        c.reactT = Math.max(0, c.reactT - dt);
        if (c.reactType === "yes") {
          c.grp.position.y = Math.abs(Math.sin(c.reactT * 12)) * 0.22;
          c.armL.rotation.x = -0.9;
          c.armR.rotation.x = -1.1;
        }
        return;
      }
      c.grp.rotation.y = 0;
      c.grp.position.z += 3.2 * dt;
      const sw = Math.sin(c.animT * 10) * 0.45;
      c.legL.rotation.x = sw; c.legR.rotation.x = -sw;
      c.armL.rotation.x = -sw * 0.5;
      c.armR.rotation.x = c.carried.visible ? -0.55 : sw * 0.5;
      c.grp.position.y = Math.abs(Math.sin(c.animT * 10)) * 0.04;

      if (c.grp.position.z > 9.1) {
        this.scene.remove(c.grp);
        this.customer = null;
        clearTimeout(this._spawnTimer);
        this._spawnTimer = setTimeout(() => this._spawnNextCustomer(), 600);
      }
    }
  }

  _sendCustomerOut(happy) {
    if (!this.customer) return;
    this.customer.state = "leaving";
    this.customer.reactType = happy ? "yes" : "no";
    this.customer.reactT = happy ? 0.65 : 0.25;
    this.customer.carried.visible = !!happy;
    this._setOrderVisible(false);
  }

  // ═════════════════════════════════════════════════════════════════════════
  // 8. 블루레이 선택 & 손님에게 건네기 로직
  // ═════════════════════════════════════════════════════════════════════════
  _pickCase(rec) {
    if (!rec) return;
    if (this.heldCase === rec) {
      this._putBackCase();
      return;
    }
    this.heldCase = rec;
    this.audio.pickCase();

    const f = rec.film;
    document.getElementById("heldPoster").src = rec.posterDataUrl || rec.posterUrl;
    document.getElementById("heldTitle").textContent = f.ko;
    if (this.diff.hideHeldAll) {
      document.getElementById("heldSub").textContent = f.en || "";
      document.getElementById("heldChips").innerHTML = `<span class="held-chip">마스터 모드 · 모든 메타 숨김</span>`;
    } else if (this.diff.hideHeldGenres) {
      document.getElementById("heldSub").textContent = `${f.en} · ${f.year}`;
      document.getElementById("heldChips").innerHTML = `<span class="held-chip">${this.diff.shortLabel} · 장르/감독 숨김</span>`;
    } else {
      document.getElementById("heldSub").textContent = `${f.dir} · ${f.year} · ${f.country}`;
      document.getElementById("heldChips").innerHTML = f.genres.map(g => `<span class="held-chip">${g}</span>`).join("");
    }
    document.getElementById("heldPanel").classList.add("show");
  }

  _putBackCase() {
    if (!this.heldCase) return;
    this.heldCase = null;
    this.audio.putCase();
    document.getElementById("heldPanel").classList.remove("show");
  }

  _giveHeldToCustomer() {
    if (!this.heldCase) {
      this._showToast("먼저 진열대에서 블루레이를 꺼내주세요!", "원하는 블루레이 케이스를 클릭하면 손에 들 수 있어요.", "bad");
      return;
    }
    if (!this.customer || this.customer.state !== "waiting") {
      this._showToast("아직 손님이 카운터에 도착하지 않았어요.", "잠시만 기다려 주세요.", "bad");
      return;
    }

    const film = this.heldCase.film;
    const req = this.customer.req;
    this.attempts++;

    const pickedSoFar = this.customer.pickedFilms || [];
    const alreadyPicked = pickedSoFar.some(p => p.id === film.id);
    if (alreadyPicked) {
      this.audio.wrong();
      this._showToast(`《${film.ko}》는 이미 세트에 담았어요!`, "서로 다른 2편을 골라주세요.", "bad");
      return;
    }

    if (req.test(film, pickedSoFar)) {
      pickedSoFar.push(film);
      this.customer.pickedFilms = pickedSoFar;
      const needN = this.customer.needCount || 1;
      if (pickedSoFar.length < needN) {
        this.audio.pickCase();
        this.heldCase = null;
        document.getElementById("heldPanel").classList.remove("show");
        this._updateOrderQuoteText();
        this._showToast(`세트 ${pickedSoFar.length}/${needN} 확보! 《${film.ko}》`, `나머지 ${needN - pickedSoFar.length}편을 마저 찾아 건네주세요!`, "ok");
        return;
      }

      this.correct++;
      this.served++;
      this.streak++;
      this.bestStreak = Math.max(this.bestStreak, this.streak);
      const vipMult = this.customer.isVip ? 1.8 : 1.0;
      const base = Math.round(req.reward * this.diff.mult * vipMult);
      const bonus = this.streak >= 2 ? Math.round((this.streak - 1) * 3500 * this.diff.mult) : 0;
      const earned = base + bonus;
      this.money += earned;
      this.rating = Math.min(5.0, +(this.rating + (this.customer.isVip ? 0.2 : 0.1)).toFixed(1));
      this.audio.success();
      this._updateStatsHUD();

      const vipTxt = this.customer.isVip ? " · VIP 1.8×" : "";
      const bonusTxt = bonus > 0 ? ` · 콤보 +₩${bonus.toLocaleString()}` : "";
      const soldNames = pickedSoFar.map(x => `《${x.ko}》`).join(" + ");
      this._showToast(`완벽한 추천! ${soldNames} +₩${earned.toLocaleString()}`, `${this.customer.persona.name} 손님이 매우 만족하며 돌아갑니다${vipTxt}${bonusTxt}`, "ok");

      this.heldCase = null;
      document.getElementById("heldPanel").classList.remove("show");
      this._sendCustomerOut(true);
      this._warpTo("counter");
    } else {
      this.streak = 0;
      this.customer.mistakes++;
      const ratDrop = this.diff.stage >= 5 ? 0.55 : (this.diff.stage >= 3 ? 0.4 : 0.3);
      this.rating = Math.max(1.0, +(this.rating - ratDrop).toFixed(1));
      if (this.diff.wrongTimePenalty > 0) {
        this.customer.patience = Math.max(1, this.customer.patience - this.diff.wrongTimePenalty);
      }
      this.customer.reactType = "no";
      this.customer.reactT = 0.7;
      this.audio.wrong();
      this._updateStatsHUD();
      this._updateTriesPill();

      if (this.customer.mistakes >= this.diff.maxMistakes) {
        this.served++;
        this._updateStatsHUD();
        this.heldCase = null;
        document.getElementById("heldPanel").classList.remove("show");
        this._showToast(`《${film.ko}》는 요청과 달랐어요!`, `${this.customer.persona.name} 손님이 실망하며 가게를 나갑니다.`, "bad");
        this._sendCustomerOut(false);
        this._warpTo("counter");
      } else {
        const rem = this.diff.maxMistakes - this.customer.mistakes;
        const extra = this.diff.maxMistakes < 50 ? ` · 남은 기회 ${rem}회` : "";
        this._showToast(`《${film.ko}》는 요청과 조금 달라요!`, `${film.dir} · ${film.year} (${film.genres.join(", ")})${extra}`, "bad");
      }
    }
  }

  // ═════════════════════════════════════════════════════════════════════════
  // 9. 난이도 · 전체화면 · 시점 워프 · UI 바인딩
  // ═════════════════════════════════════════════════════════════════════════
  _paintStageCards() {
    document.querySelectorAll(".diff-card").forEach(b => {
      const k = b.dataset.diff;
      const st = DIFFICULTIES[k];
      if (!st) return;
      const locked = st.stage > this.maxUnlockedStage;
      b.disabled = locked;
      b.classList.toggle("locked", locked);
      b.setAttribute("aria-pressed", String(k === this.diffKey));
    });
  }

  _selectDifficulty(key) {
    if (!DIFFICULTIES[key]) return;
    if (DIFFICULTIES[key].stage > this.maxUnlockedStage) return;
    this.diffKey = key;
    this.diff = DIFFICULTIES[key];
    this._paintStageCards();
    const noteEl = document.getElementById("diffNote");
    if (noteEl) noteEl.textContent = this.diff.note;
    const startBtn = document.getElementById("btnStartDaily");
    if (startBtn) startBtn.textContent = `${this.diff.label} 시작 (손님 ${this.diff.dailyTarget}명)`;

    const chip = document.getElementById("diffChip");
    if (chip) {
      chip.className = "diff-chip " + (this.diff.badgeCls || "normal");
      chip.textContent = `${this.diff.shortLabel} · ${this.diff.mult.toFixed(1)}×`;
    }
    this._rebuildShelvesForDifficulty(key);
  }

  _isFullscreenNow() {
    return !!(document.fullscreenElement || document.webkitFullscreenElement || this.pseudoFullscreen);
  }

  _syncFullscreenUi() {
    const on = this._isFullscreenNow();
    document.body.classList.toggle("is-fullscreen", on);
    const btn = document.getElementById("btnFull");
    if (btn) {
      btn.classList.toggle("on", on);
      btn.setAttribute("aria-pressed", String(on));
      btn.title = on ? "전체 화면 나가기 (F)" : "전체 화면 (F)";
    }
    setTimeout(() => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    }, 60);
  }

  async _toggleFullscreen() {
    const on = this._isFullscreenNow();
    if (on) {
      this.pseudoFullscreen = false;
      try {
        if (document.fullscreenElement && document.exitFullscreen) await document.exitFullscreen();
        else if (document.webkitFullscreenElement && document.webkitExitFullscreen) document.webkitExitFullscreen();
      } catch (_) {}
      try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (_) {}
      this._syncFullscreenUi();
      return;
    }
    const el = document.documentElement;
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    let enteredNative = false;
    if (req) {
      try {
        const p = req.call(el);
        if (p && typeof p.then === "function") await p;
        enteredNative = !!(document.fullscreenElement || document.webkitFullscreenElement);
      } catch (_) {}
    }
    if (!enteredNative) {
      this.pseudoFullscreen = true;
      this._showToast("전체 화면 모드로 전환했어요", "다시 F 키나 전체화면 버튼을 누르면 돌아갑니다.", "");
    }
    try {
      if (this.isMobile && screen.orientation && screen.orientation.lock) {
        await screen.orientation.lock("landscape");
      }
    } catch (_) {}
    this._syncFullscreenUi();
  }

  _warpTo(zone) {
    // YXZ 규약: yaw=PI(+Z 출입문), yaw=+PI/2(-X 서쪽), yaw=0(-Z 북쪽), yaw=-PI/2(+X 동쪽)
    const presets = {
      counter: { pos: [ 0.00, 1.65, -1.85], yaw:  Math.PI,     pitch: -0.06 },
      sf:      { pos: [-3.35, 1.62,  2.30], yaw:  Math.PI / 2, pitch: -0.03 },
      horror:  { pos: [-3.35, 1.62, -2.90], yaw:  Math.PI / 2, pitch: -0.03 },
      kr:      { pos: [ 0.00, 1.62, -3.95], yaw:  0,           pitch: -0.03 },
      auteur:  { pos: [ 3.35, 1.62, -2.90], yaw: -Math.PI / 2, pitch: -0.03 },
      drama:   { pos: [ 3.35, 1.62,  2.30], yaw: -Math.PI / 2, pitch: -0.03 },
    };
    const p = presets[zone];
    if (!p) return;
    this.camTargetPos = new THREE.Vector3(p.pos[0], p.pos[1], p.pos[2]);
    this.targetYaw = p.yaw;
    this.targetPitch = p.pitch;
    document.querySelectorAll(".warp-btn").forEach(b => b.classList.toggle("active", b.dataset.warp === zone));
  }

  _setOrderVisible(show) {
    document.getElementById("orderWrap").classList.toggle("hidden", !show);
  }

  _updateTriesPill() {
    const el = document.getElementById("triesPill");
    if (!el || !this.customer) return;
    if (this.diff.maxMistakes >= 50) {
      el.hidden = true;
      return;
    }
    const rem = Math.max(0, this.diff.maxMistakes - this.customer.mistakes);
    el.hidden = false;
    el.textContent = rem === 1 ? "마지막 기회!" : `기회 ${rem}회`;
    el.classList.toggle("warn", rem <= 1);
  }

  _updateOrderQuoteText() {
    const c = this.customer;
    if (!c) return;
    const need = c.needCount || 1;
    const got = (c.pickedFilms || []).length;
    const prog = need > 1 ? ` [${got}/${need}편 확보]` : "";
    document.getElementById("orderQuote").textContent = `“${c.req.quote}”${prog}`;
  }

  _showCustomerOrder(c) {
    const ava = document.getElementById("custAva");
    ava.textContent = c.persona.name.slice(0, 1);
    ava.style.background = c.persona.badge;
    document.getElementById("custName").textContent = (c.isVip ? "⚡ VIP " : "") + c.persona.name + " 손님";
    document.getElementById("custRole").textContent = c.isVip ? `${c.persona.role} · 성급함 (보상 1.8×)` : c.persona.role;
    this._updateOrderQuoteText();
    const hintEl = document.getElementById("orderHint");
    hintEl.textContent = "💡 " + c.req.hint;
    hintEl.classList.remove("show");

    const hbtn = document.getElementById("btnHint");
    if (hbtn) {
      hbtn.hidden = !this.diff.hintAllowed;
      hbtn.textContent = this.diff.hintCost > 0 ? `힌트 (-₩${this.diff.hintCost.toLocaleString()})` : "힌트 보기";
    }
    this._updateTriesPill();

    const pf = document.getElementById("patFill");
    pf.style.width = "100%";
    pf.classList.remove("low");
    const timed = true;
    pf.parentElement.style.display = timed ? "block" : "none";
    this._setOrderVisible(true);
  }

  _updateStatsHUD() {
    document.getElementById("stMoney").textContent = "₩" + this.money.toLocaleString();
    document.getElementById("stServed").textContent = this.mode === "daily" ? `${this.served}/${this.diff.dailyTarget}` : `${this.served}명`;
    document.getElementById("stStreak").textContent = String(this.streak);
    document.getElementById("stRating").textContent = this.rating.toFixed(1);
  }

  _showToast(title, sub, kind) {
    const el = document.getElementById("toast");
    el.className = "toast show " + (kind || "");
    el.innerHTML = `${title}${sub ? `<small>${sub}</small>` : ""}`;
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
  }

  async _startGame(mode) {
    clearTimeout(this._spawnTimer);
    this._spawnTimer = null;
    this.mode = mode;
    this.running = false;
    this.money = 0;
    this.served = 0;
    this.correct = 0;
    this.attempts = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.rating = 5.0;
    this.usedReqIdx.clear();
    this.heldCase = null;
    if (this.customer) {
      this.scene.remove(this.customer.grp);
      this.customer = null;
    }
    this._setOrderVisible(false);
    document.getElementById("heldPanel").classList.remove("show");
    document.getElementById("modalBg").classList.add("hidden");
    document.body.classList.remove("modal-open");
    this.audio.ensure();
    this.audio.startBgm();
    this._updateStatsHUD();
    this._warpTo("counter");

    // 60편 포스터가 아직 준비 중이면 커튼 뒤에서 모두 채운 뒤 한 번에 오픈!
    const myGen = this.loadGen;
    if (!this._postersLoaded) {
      this._showCurtain(this.diff.label);
      await this._postersReadyPromise;
      if (myGen !== this.loadGen) return;
    }
    this._hideCurtain();
    this.running = true;
    this._spawnNextCustomer();
  }

  _openDifficultyModal() {
    clearTimeout(this._spawnTimer);
    this._spawnTimer = null;
    this._exitFpsLook();
    this._hideCurtain();
    this.running = false;
    this._setOrderVisible(false);
    document.getElementById("modalTitle").textContent = "난이도 · 영업 설정";
    document.getElementById("modalDesc").textContent = "난이도를 바꾼 뒤 영업을 다시 시작할 수 있습니다.";
    document.getElementById("modalStats").style.display = "none";
    document.getElementById("modalBg").classList.remove("hidden");
    document.body.classList.add("modal-open");
  }

  _finishDaily() {
    clearTimeout(this._spawnTimer);
    this._spawnTimer = null;
    this.running = false;
    this._exitFpsLook();
    this._setOrderVisible(false);
    const acc = this.attempts ? Math.round((this.correct / this.attempts) * 100) : 100;
    const reqRat = this.diff.minRating || 3.0;
    const passed = this.rating >= reqRat;
    const nextStageObj = STAGES[this.diff.stage] || null;

    if (passed && nextStageObj && nextStageObj.stage > this.maxUnlockedStage) {
      this.maxUnlockedStage = nextStageObj.stage;
      try { localStorage.setItem(STAGE_UNLOCK_LS, String(this.maxUnlockedStage)); } catch (_) {}
    }

    if (passed && nextStageObj) {
      document.getElementById("modalTitle").textContent = `${this.diff.shortLabel} 클리어!`;
      document.getElementById("modalDesc").textContent = `평점 ★${this.rating.toFixed(1)} (기준 ★${reqRat.toFixed(1)}) 달성! ${nextStageObj.label}이(가) 해금되었습니다.`;
      this._selectDifficulty(nextStageObj.key);
      document.getElementById("btnStartDaily").textContent = `다음 단계 도전 (${nextStageObj.label} →)`;
    } else if (passed && !nextStageObj) {
      document.getElementById("modalTitle").textContent = `전 6단계 마스터 달성!`;
      document.getElementById("modalDesc").textContent = `최종 6단계까지 평점 ★${this.rating.toFixed(1)}로 완주했습니다. 진정한 블루레이 큐레이터입니다!`;
      this._paintStageCards();
      document.getElementById("btnStartDaily").textContent = `6단계 다시 도전 (손님 ${this.diff.dailyTarget}명)`;
    } else {
      document.getElementById("modalTitle").textContent = `${this.diff.shortLabel} 승급 실패 (평점 미달)`;
      document.getElementById("modalDesc").textContent = `가게 평점 ★${this.rating.toFixed(1)} — 다음 단계로 넘어가려면 평점 ★${reqRat.toFixed(1)} 이상을 유지해야 합니다.`;
      this._paintStageCards();
      document.getElementById("btnStartDaily").textContent = `${this.diff.shortLabel} 다시 도전`;
    }

    document.getElementById("msMoney").textContent = "₩" + this.money.toLocaleString();
    document.getElementById("msAcc").textContent = acc + "%";
    document.getElementById("msStreak").textContent = this.bestStreak + "연속";
    document.getElementById("modalStats").style.display = "grid";
    document.getElementById("btnStartEndless").textContent = `무한 타임어택 (${this.diff.shortLabel} 카탈로그)`;
    document.getElementById("modalBg").classList.remove("hidden");
    document.body.classList.add("modal-open");
  }

  _bindUI() {
    document.getElementById("btnBack").addEventListener("click", () => {
      window.location.href = "/#shop";
    });
    document.getElementById("diffChip").addEventListener("click", () => this._openDifficultyModal());
    document.getElementById("btnFull").addEventListener("click", () => this._toggleFullscreen());
    document.addEventListener("fullscreenchange", () => {
      if (!document.fullscreenElement) {
        this.pseudoFullscreen = false;
        try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (_) {}
      }
      this._syncFullscreenUi();
    });
    document.addEventListener("webkitfullscreenchange", () => this._syncFullscreenUi());

    document.getElementById("btnAudio").addEventListener("click", (e) => {
      const m = this.audio.toggleMute();
      e.currentTarget.textContent = m ? "🔇 음소거" : "🔊 사운드";
    });
    document.getElementById("btnHint").addEventListener("click", () => {
      if (!this.diff.hintAllowed || !this.customer) return;
      const hintEl = document.getElementById("orderHint");
      if (hintEl.classList.contains("show")) {
        hintEl.classList.remove("show");
        return;
      }
      if (!this.customer.hintUsed && this.diff.hintCost > 0) {
        this.customer.hintUsed = true;
        this.money = Math.max(0, this.money - this.diff.hintCost);
        this._updateStatsHUD();
        this._showToast(`힌트 비용 ₩${this.diff.hintCost.toLocaleString()} 차감`, "힌트가 요청 카드 아래에 표시됩니다.", "");
      }
      hintEl.classList.add("show");
    });

    document.querySelectorAll(".diff-card").forEach(btn => {
      btn.addEventListener("click", () => this._selectDifficulty(btn.dataset.diff));
    });

    document.getElementById("btnGive").addEventListener("click", () => this._giveHeldToCustomer());
    document.getElementById("btnPut").addEventListener("click", () => this._putBackCase());
    document.getElementById("btnStartDaily").addEventListener("click", () => this._startGame("daily"));
    document.getElementById("btnStartEndless").addEventListener("click", () => this._startGame("endless"));

    document.querySelectorAll(".warp-btn").forEach(btn => {
      btn.addEventListener("click", () => this._warpTo(btn.dataset.warp));
    });
    const fpsBtn = document.getElementById("btnFpsLook");
    if (fpsBtn) fpsBtn.addEventListener("click", () => this._toggleFpsLook());
  }

  _toggleFpsLook() {
    const cv = this.canvas;
    if (document.pointerLockElement === cv) {
      if (document.exitPointerLock) document.exitPointerLock();
    } else if (cv.requestPointerLock) {
      try {
        const p = cv.requestPointerLock();
        if (p && typeof p.catch === "function") p.catch(() => {});
      } catch (_) {}
    }
  }

  _exitFpsLook() {
    if (document.pointerLockElement === this.canvas && document.exitPointerLock) {
      document.exitPointerLock();
    }
  }

  _look(dyaw, dpitch) {
    this.targetYaw = null;
    this.targetPitch = null;
    this.yaw = ((this.yaw + dyaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
    this.pitch = Math.max(-0.78, Math.min(0.68, this.pitch + dpitch));
  }

  _bindControls() {
    const cv = this.canvas;
    window.addEventListener("resize", () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });

    window.addEventListener("keydown", (e) => {
      this.keys[e.code] = true;
      const modalOpen = !document.getElementById("modalBg").classList.contains("hidden");
      if (e.code === "KeyF" && !modalOpen) {
        e.preventDefault();
        this._toggleFullscreen();
        return;
      }
      if (e.code === "KeyE") {
        if (this.heldCase) this._giveHeldToCustomer();
        else if (this.hoveredCase) this._pickCase(this.hoveredCase);
      }
      if ((e.code === "KeyR" || (e.code === "Escape" && !this.fpsLook)) && this.heldCase) {
        this._putBackCase();
      }
      if (e.code === "Digit1") this._warpTo("counter");
      if (e.code === "Digit2") this._warpTo("sf");
      if (e.code === "Digit3") this._warpTo("horror");
      if (e.code === "Digit4") this._warpTo("kr");
      if (e.code === "Digit5") this._warpTo("auteur");
      if (e.code === "Digit6") this._warpTo("drama");
    });
    window.addEventListener("keyup", (e) => { this.keys[e.code] = false; });
    window.addEventListener("blur", () => { this.keys = {}; });

    cv.addEventListener("dblclick", (e) => {
      if (this.isMobile) return;
      e.preventDefault();
      this._toggleFpsLook();
    });

    document.addEventListener("pointerlockchange", () => {
      const on = document.pointerLockElement === cv;
      if (on === this.fpsLook) return;
      this.fpsLook = on;
      this.dragging = false;
      document.body.classList.toggle("fps-look", on);
      const fpsBtn = document.getElementById("btnFpsLook");
      if (fpsBtn) fpsBtn.classList.toggle("on", on);
      if (on) {
        this._showToast("마우스 시점 조작 켜짐", "마우스 이동으로 회전 · 클릭으로 블루레이 꺼내기 · ESC 또는 더블클릭 해제", "");
        this._updateHover(window.innerWidth / 2, window.innerHeight / 2);
      } else {
        this._showToast("마우스 시점 조작 해제", "다시 더블클릭하면 마우스 시점 조작으로 돌아갑니다", "");
        const tip = document.getElementById("hoverTip");
        if (tip) tip.classList.remove("show");
        const ch = document.getElementById("crosshair");
        if (ch) ch.classList.remove("aim");
      }
    });

    document.addEventListener("mousemove", (e) => {
      if (!this.fpsLook) return;
      const dx = e.movementX || 0, dy = e.movementY || 0;
      if (Math.abs(dx) > 300 || Math.abs(dy) > 300) return;
      const sens = (this.camera.fov / 72) * 0.0022;
      this._look(-dx * sens, -dy * sens);
    });

    cv.addEventListener("mousedown", (e) => {
      if (!this.fpsLook) return;
      if (e.button === 0) {
        this._handleClick(window.innerWidth / 2, window.innerHeight / 2);
      } else if (e.button === 2 && this.heldCase) {
        this._putBackCase();
      }
    });
    cv.addEventListener("contextmenu", (e) => { if (this.fpsLook) e.preventDefault(); });

    // ── 데스크톱 마우스 드래그 · 클릭 (pointerType === "mouse" 전용) ──
    cv.addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "mouse" || this.fpsLook) return;
      this.dragging = true;
      this.dragMoved = false;
      this.lastPtr.x = e.clientX;
      this.lastPtr.y = e.clientY;
    });

    window.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse" || this.fpsLook) return;
      if (this.dragging) {
        const dx = e.clientX - this.lastPtr.x;
        const dy = e.clientY - this.lastPtr.y;
        if (Math.hypot(dx, dy) > 4) this.dragMoved = true;
        this.lastPtr.x = e.clientX;
        this.lastPtr.y = e.clientY;
        const sens = (this.camera.fov / 72) * 0.0042;
        this._look(-dx * sens, -dy * sens);
        return;
      }
      this._updateHover(e.clientX, e.clientY);
    });

    window.addEventListener("pointerup", (e) => {
      if (e.pointerType !== "mouse" || this.fpsLook || !this.dragging) return;
      this.dragging = false;
      if (!this.dragMoved && e.target === cv) {
        this._handleClick(e.clientX, e.clientY);
      }
    });
    window.addEventListener("pointercancel", (e) => {
      if (e.pointerType === "mouse") this.dragging = false;
    });

    // ── 모바일 네이티브 멀티터치 (좌측 조이스틱 + 우측 시점 회전 동시 지원 + 탭으로 블루레이 꺼내기) ──
    let touchLook = null; // { id, x, y, moved }
    cv.addEventListener("touchstart", (e) => {
      if (this.fpsLook) return;
      e.preventDefault();
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (this.joy.id === t.identifier) continue;
        if (!touchLook) {
          touchLook = { id: t.identifier, x: t.clientX, y: t.clientY, moved: 0 };
        }
      }
    }, { passive: false });

    window.addEventListener("touchmove", (e) => {
      if (!touchLook) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === touchLook.id) {
          e.preventDefault();
          const dx = t.clientX - touchLook.x;
          const dy = t.clientY - touchLook.y;
          touchLook.x = t.clientX;
          touchLook.y = t.clientY;
          touchLook.moved += Math.abs(dx) + Math.abs(dy);
          const sens = (this.camera.fov / 72) * 0.0056;
          this._look(-dx * sens, -dy * sens);
          break;
        }
      }
    }, { passive: false });

    const endTouchLook = (e) => {
      if (!touchLook) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === touchLook.id) {
          const d = touchLook;
          touchLook = null;
          if (d.moved < 18) this._handleClick(t.clientX, t.clientY);
          break;
        }
      }
    };
    window.addEventListener("touchend", endTouchLook, { passive: true });
    window.addEventListener("touchcancel", endTouchLook, { passive: true });

    // ── 모바일 가상 조이스틱 (#shopJoy, window 전역 추적) ──
    const jEl = document.getElementById("shopJoy");
    if (jEl) {
      const knob = jEl.querySelector(".knob");
      let jc = { x: 0, y: 0, R: 40 };
      const calcC = () => {
        const r = jEl.getBoundingClientRect();
        jc.x = r.left + r.width / 2;
        jc.y = r.top + r.height / 2;
        jc.R = Math.max(30, r.width * 0.42);
      };
      const applyJoy = (cx, cy) => {
        let dx = cx - jc.x, dy = cy - jc.y;
        const len = Math.hypot(dx, dy);
        if (len > jc.R) { dx = (dx / len) * jc.R; dy = (dy / len) * jc.R; }
        const dead = 4;
        this.joy.x = len < dead ? 0 : dx / jc.R;
        this.joy.y = len < dead ? 0 : dy / jc.R;
        if (knob) knob.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
      };
      const resetJoy = () => {
        this.joy.id = null;
        this.joy.x = 0;
        this.joy.y = 0;
        if (knob) knob.style.transform = "";
        document.body.classList.remove("joy-active");
      };

      jEl.addEventListener("touchstart", (e) => {
        if (this.joy.id !== null) return;
        const t = e.changedTouches && e.changedTouches[0];
        if (!t) return;
        e.preventDefault(); e.stopPropagation();
        this.joy.id = t.identifier;
        calcC();
        document.body.classList.add("joy-active");
        applyJoy(t.clientX, t.clientY);
      }, { passive: false });

      window.addEventListener("touchmove", (e) => {
        if (this.joy.id === null) return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (t.identifier === this.joy.id) {
            e.preventDefault();
            applyJoy(t.clientX, t.clientY);
            break;
          }
        }
      }, { passive: false });

      const endJoy = (e) => {
        if (this.joy.id === null) return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          if (e.changedTouches[i].identifier === this.joy.id) { resetJoy(); break; }
        }
      };
      window.addEventListener("touchend", endJoy, { passive: true });
      window.addEventListener("touchcancel", endJoy, { passive: true });

      let jmDown = false;
      jEl.addEventListener("mousedown", (e) => {
        e.preventDefault(); e.stopPropagation();
        jmDown = true; calcC();
        document.body.classList.add("joy-active");
        applyJoy(e.clientX, e.clientY);
      });
      window.addEventListener("mousemove", (e) => { if (jmDown) applyJoy(e.clientX, e.clientY); });
      window.addEventListener("mouseup", () => { if (jmDown) { jmDown = false; resetJoy(); } });
    }

    cv.addEventListener("wheel", (e) => {
      e.preventDefault();
      this.camera.fov = Math.max(30, Math.min(78, this.camera.fov + e.deltaY * 0.025));
      this.camera.updateProjectionMatrix();
    }, { passive: false });
  }

  _raycast(cx, cy) {
    this.ptrNdc.x = (cx / window.innerWidth) * 2 - 1;
    this.ptrNdc.y = -(cy / window.innerHeight) * 2 + 1;
    this.raycaster.setFromCamera(this.ptrNdc, this.camera);
    const targets = this.customer ? [...this.interactables, this.customer.hit] : this.interactables;
    return this.raycaster.intersectObjects(targets, false);
  }

  _updateHover(cx, cy) {
    const hits = this._raycast(cx, cy);
    const tip = document.getElementById("hoverTip");
    const ch = document.getElementById("crosshair");
    let foundCase = null;
    let foundCust = false;
    if (hits.length) {
      const ud = hits[0].object.userData;
      if (ud.caseRec) foundCase = ud.caseRec;
      else if (ud.isCustomer) foundCust = true;
    }
    this.hoveredCase = foundCase;
    if (ch) ch.classList.toggle("aim", !!(foundCase || (foundCust && this.heldCase)));
    if (foundCase) {
      if (!this.fpsLook) this.canvas.style.cursor = "pointer";
      tip.innerHTML = this.diff.hideHoverMeta
        ? `${foundCase.film.ko}<span>클릭해 꺼내기</span>`
        : `${foundCase.film.ko}<span>${foundCase.film.dir} · ${foundCase.film.year}</span>`;
      tip.style.left = (this.fpsLook ? window.innerWidth / 2 : cx) + "px";
      tip.style.top  = (this.fpsLook ? window.innerHeight / 2 : cy) + "px";
      tip.classList.add("show");
    } else if (foundCust && this.heldCase && this.customer && this.customer.state === "waiting") {
      if (!this.fpsLook) this.canvas.style.cursor = "pointer";
      tip.innerHTML = `${this.customer.persona.name} 손님에게 건네주기<span>클릭 또는 E</span>`;
      tip.style.left = (this.fpsLook ? window.innerWidth / 2 : cx) + "px";
      tip.style.top  = (this.fpsLook ? window.innerHeight / 2 : cy) + "px";
      tip.classList.add("show");
    } else {
      if (!this.fpsLook) this.canvas.style.cursor = this.dragging ? "grabbing" : "grab";
      tip.classList.remove("show");
    }
  }

  _handleClick(cx, cy) {
    const hits = this._raycast(cx, cy);
    if (!hits.length) return;
    const ud = hits[0].object.userData;
    if (ud.caseRec) {
      this._pickCase(ud.caseRec);
    } else if (ud.isCustomer && this.heldCase) {
      this._giveHeldToCustomer();
    }
  }

  _updateMovement(dt) {
    let fwd = 0, str = 0;
    if (this.keys.KeyW || this.keys.ArrowUp) fwd += 1;
    if (this.keys.KeyS || this.keys.ArrowDown) fwd -= 1;
    if (this.keys.KeyA || this.keys.ArrowLeft) str -= 1;
    if (this.keys.KeyD || this.keys.ArrowRight) str += 1;
    fwd += -this.joy.y;
    str +=  this.joy.x;

    const mag = Math.hypot(fwd, str);
    if (mag > 0.04) {
      this.camTargetPos = null;
      const spd = (this.keys.ShiftLeft || this.keys.ShiftRight ? 5.8 : 4.2) * dt;
      const scale = mag > 1 ? 1 / mag : 1;
      const nf = fwd * scale, ns = str * scale;
      const sinY = Math.sin(this.yaw), cosY = Math.cos(this.yaw);
      let nx = this.camPos.x + (-sinY * nf + cosY * ns) * spd;
      let nz = this.camPos.z + (-cosY * nf - sinY * ns) * spd;
      nx = Math.max(-4.8, Math.min(4.8, nx));
      nz = Math.max(-5.4, Math.min(5.6, nz));
      // 대리석 카운터 충돌 회피 (X: -2.05..+2.05, Z: -1.30..+0.10)
      const inCounterX = nx > -2.05 && nx < 2.05;
      const inCounterZ = nz > -1.30 && nz < 0.10;
      if (inCounterX && inCounterZ) {
        if (!(this.camPos.x > -2.05 && this.camPos.x < 2.05)) nx = this.camPos.x;
        else nz = this.camPos.z;
      }
      this.camPos.x = nx;
      this.camPos.z = nz;
    }

    if (this.camTargetPos) {
      this.camPos.lerp(this.camTargetPos, Math.min(1, dt * 6.5));
      if (this.camPos.distanceTo(this.camTargetPos) < 0.02) {
        this.camPos.copy(this.camTargetPos);
        this.camTargetPos = null;
      }
    }
    if (this.targetYaw !== null) {
      let diff = this.targetYaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.yaw += diff * Math.min(1, dt * 7.5);
      if (Math.abs(diff) < 0.005) { this.yaw = this.targetYaw; this.targetYaw = null; }
    }
    if (this.targetPitch !== null) {
      this.pitch += (this.targetPitch - this.pitch) * Math.min(1, dt * 7.5);
      if (Math.abs(this.targetPitch - this.pitch) < 0.004) { this.pitch = this.targetPitch; this.targetPitch = null; }
    }

    this.camera.position.copy(this.camPos);
    this.camera.rotation.set(this.pitch, this.yaw, 0, "YXZ");

    if (this.fpsLook) {
      this._updateHover(window.innerWidth / 2, window.innerHeight / 2);
    }
  }

  _animate() {
    requestAnimationFrame(() => this._animate());
    const dt = Math.min(0.05, this._clock.getDelta());

    this._updateMovement(dt);
    this._updateCustomer(dt);

    this.doorAngle += (this.doorTarget - this.doorAngle) * Math.min(1, dt * 6.0);
    if (this.doorPivot) this.doorPivot.rotation.y = this.doorAngle;

    for (const rec of this.caseRecords) {
      const isHeld = rec === this.heldCase;
      const isHov  = rec === this.hoveredCase;
      const tgtPull = isHeld ? 0.34 : (isHov ? 0.14 : 0);
      rec.pulled += (tgtPull - rec.pulled) * Math.min(1, dt * 11);
      rec.grp.position.set(rec.basePos.x, rec.basePos.y + (isHeld ? 0.04 : 0), rec.basePos.z + rec.pulled);
      rec.grp.rotation.x = rec.baseRotX * (1 - Math.min(1, rec.pulled * 3));
      const tgtHl = isHeld ? 0.55 : (isHov ? 0.32 : 0.0);
      rec.hlMat.opacity += (tgtHl - rec.hlMat.opacity) * Math.min(1, dt * 12);
    }

    this.renderer.render(this.scene, this.camera);
  }
}

// ── 3D 블루레이 가게 버튼 클릭 씹힘 방지 (Click Rescue) ──
(function bindShopClickRescue() {
  let el = null, pid = null, sx = 0, sy = 0, st = 0, didClick = false;
  document.addEventListener("click", () => { didClick = true; }, true);
  document.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const b = e.target && e.target.closest && e.target.closest("button");
    if (!b || b.disabled) return;
    el = b; pid = e.pointerId; sx = e.clientX; sy = e.clientY; st = Date.now(); didClick = false;
  }, { passive: true });
  document.addEventListener("pointermove", (e) => {
    if (!el || e.pointerId !== pid) return;
    if (Math.hypot(e.clientX - sx, e.clientY - sy) > 14) { el = null; pid = null; }
  }, { passive: true });
  document.addEventListener("pointerup", (e) => {
    if (!el || e.pointerId !== pid) return;
    const cur = el, moved = Math.hypot(e.clientX - sx, e.clientY - sy), dur = Date.now() - st;
    el = null; pid = null;
    if (e.pointerType === "mouse" && moved <= 10 && dur < 500 && cur.isConnected && !cur.disabled) {
      const hit = document.elementFromPoint(e.clientX, e.clientY);
      if (hit && (hit === cur || cur.contains(hit))) {
        setTimeout(() => { if (!didClick && cur.isConnected && !cur.disabled) { didClick = true; cur.click(); } }, 40);
      }
    }
  }, { passive: true });
  document.addEventListener("pointercancel", () => { el = null; pid = null; }, { passive: true });
})();

try {
  new BlurayShop3D();
} catch (err) {
  console.error("BlurayShop3D init failed:", err);
  const t = document.getElementById("scTitle");
  const s = document.getElementById("scSub");
  const p = document.getElementById("scPct");
  if (t) t.textContent = "3D 매장을 열지 못했습니다";
  if (s) s.textContent = (err && err.message) ? err.message : "잠시 후 새로고침해 주세요.";
  if (p) p.innerHTML = '<button type="button" class="pill-btn" onclick="location.reload()">새로고침</button>';
}
