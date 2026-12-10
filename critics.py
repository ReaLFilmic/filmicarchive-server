# critics.py — IMDb · 메타크리틱 · 로튼토마토 초고속 5중 아키텍처 (v5)
#
# 핵심 혁신:
#   1) db.pooled_connect() 영구 SSL 커넥션 풀 (~250ms -> ~8ms)
#   2) 서버 기동 시 DB critics_cache 전체 -> RAM 일괄 프리로드 (재시작 후에도 0ms RAM 히트)
#   3) GET /api/critics/snapshot 경량 스냅샷(ETag + 304, ~15KB gzip) — 브라우저 진입 시 전체 기조회 평점 즉시 적재 (클릭 시 0.000초 표시!)
#   4) 신규 미캐시 작품 "단일 진정한 병렬 레이스(True 1-Pass Parallel Race)":
#      t=0에 TMDB + IMDb 데이터셋 + OMDb + GraphQL + RT + MC를 한꺼번에 병렬 발사하고,
#      3종 모두 확보되면 즉시(~0.3초) 반환, 아니면 1.15초 시점에 확보분 반환 + 실행 중인 RT/MC 퓨처 그대로 인계!
#   5) 유휴 시간 백그라운드 자동 축적 워커 (OMDb 쿼터 0 소모, 사용자 요청 시 즉시 양보)

import array
import bisect
import concurrent.futures
import gzip
import hashlib
import zlib
import html as _html
import json
import os
import re
import struct
import threading
import time
import unicodedata
from datetime import datetime, timedelta, timezone
from urllib.parse import quote_plus

import requests
from requests.adapters import HTTPAdapter
from flask import Blueprint, Response, jsonify, request

import db

bp = Blueprint("critics", __name__)

DEFAULT_MDBLIST_KEY = (os.environ.get("MDBLIST_API_KEY") or "gzjskss5fuhraqfqvhr81p5y6").strip()
DEFAULT_RAPIDAPI_KEY = (os.environ.get("RAPIDAPI_KEY") or "dbc33dfe62msh531744d18463ea8p143760jsndfde79618a3c").strip()
DEFAULT_RAPIDAPI_HOST = (os.environ.get("RAPIDAPI_HOST") or "movies-ratings2.p.rapidapi.com").strip()
DEFAULT_OMDB_KEY = (os.environ.get("OMDB_API_KEY") or "b81b71a0").strip()
DEFAULT_TMDB_KEY = (os.environ.get("TMDB_API_KEY") or "03d13268fd8493feaf306767a3791f7a").strip()

_CACHE_VER = "v3"
_IMDB_BIN_PATH = "/tmp/fa_imdb_ratings_v1.bin"
_CURATED_SEED_LIST = [(496243, '기생충', 'Parasite', 2019, 'ko'), (705996, '헤어질 결심', 'Decision to Leave', 2022, 'ko'), (758866, '드라이브 마이 카', 'Drive My Car', 2021, 'ja'), (0, '멀홀랜드 드라이브', 'Mulholland Drive', 2001, ''), (531428, '타오르는 여인의 초상', 'Portrait of a Lady on Fire', 2019, 'fr'), (0, '로마', 'Roma', 2018, 'es'), (0, '아노라', 'Anora', 2024, ''), (0, '노매드랜드', 'Nomadland', 2020, ''), (440298, '콜드 워', 'Cold War', 2018, 'pl'), (0, '보이후드', 'Boyhood', 2014, ''), (0, '이다', 'Ida', 2013, 'pl'), (0, '씨민과 나데르의 별거', 'A Separation', 2011, 'fa'), (843, '화양연화', 'In the Mood for Love', 2000, 'cn'), (0, '8과 1/2', '8½', 1963, 'it'), (0, '브루탈리스트', 'The Brutalist', 2024, ''), (872585, '오펜하이머', 'Oppenheimer', 2023, ''), (0, '존 오브 인터레스트', 'The Zone of Interest', 2023, 'de'), (0, '에브리씽 에브리웨어 올 앳 원스', 'Everything Everywhere All at Once', 2022, ''), (491584, '버닝', 'Burning', 2018, 'ko'), (0, '문라이트', 'Moonlight', 2016, ''), (290098, '아가씨', 'The Handmaiden', 2016, 'ko'), (313369, '라라랜드', 'La La Land', 2016, ''), (0, '버드맨', 'Birdman', 2014, ''), (0, '데어 윌 비 블러드', 'There Will Be Blood', 2007, ''), (0, '미스 리틀 선샤인', 'Little Miss Sunshine', 2006, ''), (38, '이터널 선샤인', 'Eternal Sunshine of the Spotless Mind', 2004, ''), (670, '올드보이', 'Oldboy', 2003, 'ko'), (11423, '살인의 추억', 'Memories of Murder', 2003, 'ko'), (0, '피아니스트', 'The Pianist', 2002, ''), (0, '페르소나', 'Persona', 1966, 'sv'), (0, '추락의 해부', 'Anatomy of a Fall', 2023, 'fr'), (0, '이니셰린의 밴시', 'The Banshees of Inisherin', 2022, ''), (0, '애프터썬', 'Aftersun', 2022, ''), (0, '자산어보', 'The Book of Fish', 2021, 'ko'), (505192, '어느 가족', 'Shoplifters', 2018, 'ja'), (0, '더 페이버릿: 여왕의 여자', 'The Favourite', 2018, ''), (0, '셰이프 오브 워터', 'The Shape of Water', 2017, ''), (335984, '블레이드 러너 2049', 'Blade Runner 2049', 2017, ''), (0, '팬텀 스레드', 'Phantom Thread', 2017, ''), (0, '스포트라이트', 'Spotlight', 2015, ''), (120467, '그랜드 부다페스트 호텔', 'The Grand Budapest Hotel', 2014, ''), (0, '인사이드 르윈', 'Inside Llewyn Davis', 2013, ''), (0, '아무르', 'Amour', 2012, 'fr'), (0, '엉클 분미', 'Uncle Boonmee Who Can Recall His Past Lives', 2010, 'th'), (6977, '노인을 위한 나라는 없다', 'No Country for Old Men', 2007, ''), (0, '밀양', 'Secret Sunshine', 2007, 'ko'), (0, '브로크백 마운틴', 'Brokeback Mountain', 2005, ''), (129, '센과 치히로의 행방불명', 'Spirited Away', 2001, 'ja'), (25538, '하나 그리고 둘', 'Yi Yi', 2000, 'zh'), (0, '메멘토', 'Memento', 2000, ''), (0, '8월의 크리스마스', 'Christmas in August', 1998, 'ko'), (0, '돼지가 우물에 빠진 날', 'The Day a Pig Fell into the Well', 1996, 'ko'), (0, '클로즈 업', 'Close-Up', 1990, 'fa'), (11216, '시네마 천국', 'Cinema Paradiso', 1988, 'it'), (18148, '동경 이야기', 'Tokyo Story', 1953, 'ja'), (0, '가여운 것들', 'Poor Things', 2023, ''), (0, '패스트 라이브즈', 'Past Lives', 2023, ''), (0, '괴물', 'Monster', 2023, 'ja'), (0, '악은 존재하지 않는다', 'Evil Does Not Exist', 2023, 'ja'), (0, '슬픔의 삼각형', 'Triangle of Sadness', 2022, ''), (0, '파벨만스', 'The Fabelmans', 2022, ''), (0, '타르', 'Tár', 2022, ''), (0, '파워 오브 도그', 'The Power of the Dog', 2021, ''), (0, '사랑할 땐 누구나 최악이 된다', 'The Worst Person in the World', 2021, 'no'), (0, '어나더 라운드', 'Another Round', 2020, 'da'), (508442, '소울', 'Soul', 2020, ''), (293670, '곡성', 'The Wailing', 2016, 'ko'), (0, '맨체스터 바이 더 씨', 'Manchester by the Sea', 2016, ''), (329865, '컨택트', 'Arrival', 2016, ''), (244786, '위플래쉬', 'Whiplash', 2014, ''), (0, '엑스 마키나', 'Ex Machina', 2014, ''), (0, '나를 찾아줘', 'Gone Girl', 2014, 'en'), (0, '노예 12년', '12 Years a Slave', 2013, ''), (49047, '그래비티', 'Gravity', 2013, ''), (0, '설국열차', 'Snowpiercer', 2013, ''), (123377, '피에타', 'Pieta', 2012, 'ko'), (0, '마스터', 'The Master', 2012, ''), (0, '문라이즈 킹덤', 'Moonrise Kingdom', 2012, ''), (0, '소셜 네트워크', 'The Social Network', 2010, ''), (0, '시', 'Poetry', 2010, 'ko'), (0, '블랙 스완', 'Black Swan', 2010, ''), (0, '셔터 아일랜드', 'Shutter Island', 2010, 'en'), (0, '그을린 사랑', 'Incendies', 2010, 'fr'), (0, '마더', 'Mother', 2009, 'ko'), (2062, '라따뚜이', 'Ratatouille', 2007, ''), (0, '조디악', 'Zodiac', 2007, 'en'), (0, '괴물', 'The Host', 2006, 'ko'), (0, '아무도 모른다', 'Nobody Knows', 2004, 'ja'), (0, '공동경비구역 J.S.A', 'Joint Security Area', 2000, 'ko'), (0, '박하사탕', 'Peppermint Candy', 1999, 'ko'), (0, '초록 물고기', 'Green Fish', 1997, 'ko'), (0, '파고', 'Fargo', 1996, ''), (807, '세븐', 'Se7en', 1995, 'en'), (11104, '중경삼림', 'Chungking Express', 1994, 'cn'), (0, '쉰들러 리스트', "Schindler's List", 1993, ''), (0, '고령가 소년 살인사건', 'A Brighter Summer Day', 1991, 'zh'), (1398, '잠입자', 'Stalker', 1979, 'ru'), (103, '택시 드라이버', 'Taxi Driver', 1976, ''), (0, '배리 린든', 'Barry Lyndon', 1975, ''), (238, '대부', 'The Godfather', 1972, ''), (0, '휴일', 'A Day Off', 1968, 'ko'), (0, '하녀', 'The Housemaid', 1960, 'ko'), (0, '네 멋대로 해라', 'Breathless', 1960, 'fr'), (426, '현기증', 'Vertigo', 1958, 'en'), (0, '12명의 성난 사람들', '12 Angry Men', 1957, ''), (0, '7인의 사무라이', 'Seven Samurai', 1954, 'ja'), (567, '이창', 'Rear Window', 1954, 'en'), (0, '사랑은 비를 타고', "Singin' in the Rain", 1952, ''), (15, '시민 케인', 'Citizen Kane', 1941, ''), (0, '그저 사고였을 뿐', 'It Was Just an Accident', 2025, 'fa'), (0, '어쩔수가없다', 'No Other Choice', 2025, 'ko'), (0, '하얼빈', 'Harbin', 2024, 'ko'), (0, '파묘', 'Exhuma', 2024, 'ko'), (0, '룸 넥스트 도어', 'The Room Next Door', 2024, ''), (0, '콘클라베', 'Conclave', 2024, ''), (0, '서브스턴스', 'The Substance', 2024, ''), (0, '여행자의 필요', "A Traveler's Needs", 2024, 'ko'), (0, '서울의 봄', '12.12: The Day', 2023, 'ko'), (0, '그대들은 어떻게 살 것인가', 'The Boy and the Heron', 2023, 'ja'), (0, '퍼펙트 데이즈', 'Perfect Days', 2023, 'ja'), (466420, '플라워 킬링 문', 'Killers of the Flower Moon', 2023, ''), (0, '사랑은 낙엽을 타고', 'Fallen Leaves', 2023, 'fi'), (0, '올빼미', 'The Night Owl', 2022, 'ko'), (0, '브로커', 'Broker', 2022, 'ko'), (0, '소설가의 영화', "The Novelist's Film", 2022, 'ko'), (0, '티탄', 'Titane', 2021, 'fr'), (0, '모가디슈', 'Escape from Mogadishu', 2021, 'ko'), (0, '코다', 'CODA', 2021, ''), (0, '레벤느망', 'Happening', 2021, 'fr'), (438631, '듄', 'Dune', 2021, ''), (0, '쁘띠 마망', 'Petite Maman', 2021, 'fr'), (0, '틱, 틱... 붐!', 'tick, tick... BOOM!', 2021, ''), (0, '리코리쉬 피자', 'Licorice Pizza', 2021, ''), (0, '미나리', 'Minari', 2020, ''), (0, '도망친 여자', 'The Woman Who Ran', 2020, 'ko'), (0, '퍼스트 카우', 'First Cow', 2020, ''), (577922, '테넷', 'Tenet', 2020, ''), (0, '남매의 여름밤', 'Moving On', 2019, 'ko'), (0, '윤희에게', 'Moonlit Winter', 2019, 'ko'), (530915, '1917', '1917', 2019, ''), (0, '페인 앤 글로리', 'Pain and Glory', 2019, 'es'), (398978, '아이리시맨', 'The Irishman', 2019, ''), (0, '라이트하우스', 'The Lighthouse', 2019, ''), (0, '원스 어폰 어 타임... 인 할리우드', 'Once Upon a Time... in Hollywood', 2019, ''), (0, '그린 북', 'Green Book', 2018, ''), (0, '블랙클랜스맨', 'BlacKkKlansman', 2018, ''), (0, '벌새', 'House of Hummingbird', 2018, 'ko'), (0, '개들의 섬', 'Isle of Dogs', 2018, ''), (0, '1987', '1987: When the Day Comes', 2017, 'ko'), (0, '콜 미 바이 유어 네임', 'Call Me by Your Name', 2017, ''), (0, '쓰리 빌보드', 'Three Billboards Outside Ebbing, Missouri', 2017, ''), (419430, '겟 아웃', 'Get Out', 2017, ''), (354912, '코코', 'Coco', 2017, ''), (0, '킬링 디어', 'The Killing of a Sacred Deer', 2017, ''), (0, '밤의 해변에서 혼자', 'On the Beach at Night Alone', 2017, 'ko'), (0, '레이디 버드', 'Lady Bird', 2017, ''), (0, '플로리다 프로젝트', 'The Florida Project', 2017, ''), (0, '고스트 스토리', 'A Ghost Story', 2017, ''), (0, '동주', 'DongJu: The Portrait of a Poet', 2016, 'ko'), (0, '우리들', 'The World of Us', 2016, 'ko'), (0, '세일즈맨', 'The Salesman', 2016, 'fa'), (0, '암살', 'Assassination', 2015, 'ko'), (0, '택시', 'Taxi', 2015, 'fa'), (0, '사울의 아들', 'Son of Saul', 2015, 'hu'), (0, '지금은맞고그때는틀리다', 'Right Now, Wrong Then', 2015, 'ko'), (281957, '레버넌트: 죽음에서 돌아온 자', 'The Revenant', 2015, ''), (150540, '인사이드 아웃', 'Inside Out', 2015, ''), (0, '45년 후', '45 Years', 2015, ''), (0, '자객 섭은낭', 'The Assassin', 2015, 'zh'), (0, '캐롤', 'Carol', 2015, ''), (0, '더 랍스터', 'The Lobster', 2015, ''), (76341, '매드 맥스: 분노의 도로', 'Mad Max: Fury Road', 2015, ''), (0, '시카리오: 암살자의 도시', 'Sicario', 2015, 'en'), (0, '헤이트풀 8', 'The Hateful Eight', 2015, ''), (0, '바닷마을 다이어리', 'Our Little Sister', 2015, 'ja'), (157336, '인터스텔라', 'Interstellar', 2014, ''), (0, '변호인', 'The Attorney', 2013, 'ko'), (152601, '그녀', 'Her', 2013, ''), (0, '프리즈너스', 'Prisoners', 2013, 'en'), (0, '어바웃 타임', 'About Time', 2013, ''), (0, '로크', 'Locke', 2013, ''), (0, '지슬: 끝나지 않은 세월 2', 'Jiseul', 2012, 'ko'), (87827, '라이프 오브 파이', 'Life of Pi', 2012, ''), (68718, '장고: 분노의 추적자', 'Django Unchained', 2012, ''), (0, '더 헌트', 'The Hunt', 2012, 'da'), (0, '프란시스 하', 'Frances Ha', 2012, ''), (0, '트리 오브 라이프', 'The Tree of Life', 2011, ''), (0, '아티스트', 'The Artist', 2011, ''), (0, '미드나잇 인 파리', 'Midnight in Paris', 2011, ''), (0, '토리노의 말', 'The Turin Horse', 2011, 'hu'), (44826, '휴고', 'Hugo', 2011, ''), (27205, '인셉션', 'Inception', 2010, ''), (10193, '토이 스토리 3', 'Toy Story 3', 2010, ''), (0, '예언자', 'A Prophet', 2009, 'fr'), (14160, '업', 'Up', 2009, ''), (0, '박쥐', 'Thirst', 2009, 'ko'), (0, '레슬러', 'The Wrestler', 2008, ''), (10681, '월-E', 'WALL·E', 2008, ''), (0, '걸어도 걸어도', 'Still Walking', 2008, 'ja'), (0, '어톤먼트', 'Atonement', 2007, ''), (0, '디파티드', 'The Departed', 2006, ''), (0, '타인의 삶', 'The Lives of Others', 2006, 'de'), (0, '귀향', 'Volver', 2006, 'es'), (0, '칠드런 오브 맨', 'Children of Men', 2006, ''), (0, '프레스티지', 'The Prestige', 2006, ''), (0, '시간을 달리는 소녀', 'The Girl Who Leapt Through Time', 2006, 'ja'), (0, '친절한 금자씨', 'Lady Vengeance', 2005, 'ko'), (0, '프라이머', 'Primer', 2004, ''), (0, '인크레더블', 'The Incredibles', 2004, ''), (0, '열대병', 'Tropical Malady', 2004, 'th'), (0, '사랑도 통역이 되나요?', 'Lost in Translation', 2003, ''), (0, '니모를 찾아서', 'Finding Nemo', 2003, ''), (0, '그녀에게', 'Talk to Her', 2002, 'es'), (0, '오아시스', 'Oasis', 2002, 'ko'), (0, '복수는 나의 것', 'Sympathy for Mr. Vengeance', 2002, 'ko'), (0, '펀치 드렁크 러브', 'Punch-Drunk Love', 2002, ''), (0, '봄날은 간다', 'One Fine Spring Day', 2001, 'ko'), (0, '고양이를 부탁해', 'Take Care of My Cat', 2001, 'ko'), (0, '어둠 속의 댄서', 'Dancer in the Dark', 2000, ''), (0, '매그놀리아', 'Magnolia', 1999, ''), (0, '내 어머니의 모든 것', 'All About My Mother', 1999, 'es'), (0, '인정사정 볼것 없다', 'Nowhere to Hide', 1999, 'ko'), (0, '파이트 클럽', 'Fight Club', 1999, ''), (0, '스트레이트 스토리', 'The Straight Story', 1999, ''), (0, '라이언 일병 구하기', 'Saving Private Ryan', 1998, ''), (0, '강원도의 힘', 'The Power of Kangwon Province', 1998, 'ko'), (0, '큐어', 'Cure', 1997, 'ja'), (0, '브레이킹 더 웨이브', 'Breaking the Waves', 1996, ''), (0, '증오', 'La Haine', 1995, 'fr'), (680, '펄프 픽션', 'Pulp Fiction', 1994, ''), (278, '쇼생크 탈출', 'The Shawshank Redemption', 1994, ''), (0, '음식남녀', 'Eat Drink Man Woman', 1994, 'zh'), (0, '서편제', 'Sopyonje', 1993, 'ko'), (0, '저수지의 개들', 'Reservoir Dogs', 1992, ''), (0, '좋은 친구들', 'GoodFellas', 1990, ''), (0, '달마가 동쪽으로 간 까닭은?', 'Why Has Bodhi-Dharma Left for the East?', 1989, 'ko'), (0, '비정성시', 'A City of Sadness', 1989, 'zh'), (0, '이웃집 토토로', 'My Neighbor Totoro', 1988, 'ja'), (0, '녹색 광선', 'The Green Ray', 1986, 'fr'), (0, '스탠 바이 미', 'Stand by Me', 1986, ''), (0, '길소뜸', 'Gilsoddeum', 1985, 'ko'), (0, '블러드 심플', 'Blood Simple', 1984, ''), (0, '파리, 텍사스', 'Paris, Texas', 1984, ''), (0, '아마데우스', 'Amadeus', 1984, ''), (0, '화니와 알렉산더', 'Fanny and Alexander', 1982, 'sv'), (0, '블레이드 러너', 'Blade Runner', 1982, ''), (0, '만다라', 'Mandala', 1981, 'ko'), (0, '분노의 주먹', 'Raging Bull', 1980, ''), (0, '지옥의 묵시록', 'Apocalypse Now', 1979, ''), (0, '천국의 나날들', 'Days of Heaven', 1978, ''), (0, '바보들의 행진', 'The March of Fools', 1975, 'ko'), (1396, '거울', 'Mirror', 1975, 'ru'), (0, '잔느 딜망', 'Jeanne Dielman, 23, quai du Commerce, 1080 Bruxelles', 1975, 'fr'), (0, '대부 2', 'The Godfather Part II', 1974, ''), (0, '차이나타운', 'Chinatown', 1974, ''), (0, '아메리칸 나이트', 'Day for Night', 1973, 'fr'), (593, '솔라리스', 'Solaris', 1972, 'ru'), (62, '2001: 스페이스 오디세이', '2001: A Space Odyssey', 1968, ''), (0, '쉘부르의 우산', 'The Umbrellas of Cherbourg', 1964, 'fr'), (0, '경멸', 'Contempt', 1963, 'fr'), (0, '5시부터 7시까지의 클레오', 'Cléo from 5 to 7', 1962, 'fr'), (0, '오발탄', 'Aimless Bullet', 1961, 'ko'), (0, '사랑방 손님과 어머니', 'The Houseguest and My Mother', 1961, 'ko'), (0, '마부', 'The Coachman', 1961, 'ko'), (539, '사이코', 'Psycho', 1960, 'en'), (0, '400번의 구타', 'The 400 Blows', 1959, 'fr'), (0, '소매치기', 'Pickpocket', 1959, 'fr'), (0, '사형대의 엘리베이터', 'Elevator to the Gallows', 1958, 'fr'), (0, '제7의 봉인', 'The Seventh Seal', 1957, 'sv'), (0, '영광의 길', 'Paths of Glory', 1957, ''), (0, '길', 'La Strada', 1954, 'it'), (0, '선셋 대로', 'Sunset Boulevard', 1950, ''), (0, '라쇼몽', 'Rashomon', 1950, 'ja'), (0, '자전거 도둑', 'Bicycle Thieves', 1948, 'it'), (0, '로프', 'Rope', 1948, 'en'), (0, '게임의 규칙', 'The Rules of the Game', 1939, 'fr'), (0, '파더 마더 시스터 브라더', 'Father Mother Sister Brother', 2025, ''), (696506, '미키 17', 'Mickey 17', 2025, ''), (0, '드림스', 'Dreams', 2024, 'no'), (0, '다호메이', 'Dahomey', 2024, 'fr'), (0, '아임 스틸 히어', "I'm Still Here", 2024, 'pt'), (0, '플로우', 'Flow', 2024, ''), (0, '시빌 워: 분열의 시대', 'Civil War', 2024, ''), (1022789, '인사이드 아웃 2', 'Inside Out 2', 2024, ''), (693134, '듄: 파트 2', 'Dune: Part Two', 2024, ''), (0, '카인즈 오브 카인드니스', 'Kinds of Kindness', 2024, ''), (0, '추락의 해부', "Anatomie d'une chute", 2023, 'fr'), (0, '밀수', 'Smugglers', 2023, 'ko'), (0, '콘크리트 유토피아', 'Concrete Utopia', 2023, 'ko'), (0, '파리 아다망에서 만난 사람들', 'On the Adamant', 2023, 'fr'), (0, '어파이어', 'Afire', 2023, 'de'), (0, '트렌케 라우켄', 'Trenque Lauquen', 2023, 'es'), (0, '키메라', 'La Chimera', 2023, 'it'), (0, '블루 자이언트', 'Blue Giant', 2023, 'ja'), (0, '바튼 아카데미', 'The Holdovers', 2023, ''), (800158, '더 킬러', 'The Killer', 2023, ''), (0, '애스터로이드 시티', 'Asteroid City', 2023, ''), (0, '프렌치 수프', 'The Taste of Things', 2023, 'fr'), (0, '알카라스의 여름', 'Alcarràs', 2022, 'ca'), (0, '클로즈', 'Close', 2022, 'fr'), (0, '서부 전선 이상 없다', 'All Quiet on the Western Front', 2022, 'de'), (0, '같은 속옷을 입는 두 여자', 'The Apartment with Two Women', 2022, 'ko'), (0, '기예르모 델토로의 피노키오', "Guillermo del Toro's Pinocchio", 2022, ''), (0, '본즈 앤 올', 'Bones and All', 2022, ''), (0, '퍼시피케이션', 'Pacifiction', 2022, 'fr'), (0, '노 베어스', 'No Bears', 2022, 'fa'), (0, '바빌론', 'Babylon', 2022, ''), (508947, '메이의 새빨간 비밀', 'Turning Red', 2022, ''), (0, '더 메뉴', 'The Menu', 2022, ''), (0, '배드 럭 뱅잉', 'Bad Luck Banging or Loony Porn', 2021, 'ro'), (0, '아네트', 'Annette', 2021, ''), (0, '혼자 사는 사람들', 'Aloners', 2021, 'ko'), (0, '벨파스트', 'Belfast', 2021, ''), (568124, '엔칸토: 마법의 세계', 'Encanto', 2021, ''), (0, '우연과 상상', 'Wheel of Fortune and Fantasy', 2021, 'ja'), (0, '퍼스트 카우', 'First Cow', 2021, ''), (0, '로스트 도터', 'The Lost Daughter', 2021, ''), (0, '그린 나이트', 'The Green Knight', 2021, ''), (508943, '루카', 'Luca', 2021, ''), (0, '프렌치 디스패치', 'The French Dispatch', 2021, ''), (0, '패러렐 마더스', 'Parallel Mothers', 2021, 'es'), (0, '남산의 부장들', 'The Man Standing Next', 2020, 'ko'), (0, '사탄은 없다', 'There Is No Evil', 2020, 'fa'), (0, '소리도 없이', 'Voice of Silence', 2020, 'ko'), (0, '프라미싱 영 우먼', 'Promising Young Woman', 2020, ''), (0, '스파이의 아내', 'Wife of a Spy', 2020, 'ja'), (0, '전혀아니다', 'Never Rarely Sometimes Always', 2020, ''), (0, '시티 홀', 'City Hall', 2020, 'en'), (0, '맹크', 'Mank', 2020, ''), (0, '트라이얼 오브 더 시카고 7', 'The Trial of the Chicago 7', 2020, ''), (0, '팜 스프링스', 'Palm Springs', 2020, ''), (0, '조커', 'Joker', 2019, ''), (0, '시너님', 'Synonyms', 2019, 'fr'), (0, '비탈리나 바렐라', 'Vitalina Varela', 2019, 'pt'), (586863, '레 미제라블', 'Les Misérables', 2019, 'fr'), (0, '찬실이는 복도 많지', 'Lucky Chan-sil', 2019, 'ko'), (0, '신의 은총으로', 'By the Grace of God', 2019, 'fr'), (0, '페어웰', 'The Farewell', 2019, ''), (530385, '미드소마', 'Midsommar', 2019, ''), (0, '언컷 젬스', 'Uncut Gems', 2019, ''), (0, '아호, 나의 아들', 'A Sun', 2019, 'zh'), (0, '조조 래빗', 'Jojo Rabbit', 2019, ''), (0, '다크 워터스', 'Dark Waters', 2019, ''), (0, '공작', 'The Spy Gone North', 2018, 'ko'), (0, '증인', 'Innocent Witness', 2018, 'ko'), (0, '환토', 'A Land Imagined', 2018, 'zh'), (0, '메기', 'Maggie', 2018, 'ko'), (0, '스파이더맨: 뉴 유니버스', 'Spider-Man: Into the Spider-Verse', 2018, ''), (0, '빌 스트리트가 말할 수 있다면', 'If Beale Street Could Talk', 2018, ''), (493922, '유전', 'Hereditary', 2018, ''), (0, '리틀 포레스트', 'Little Forest', 2018, 'ko'), (0, '더 스퀘어', 'The Square', 2017, 'sv'), (0, '택시운전사', 'A Taxi Driver', 2017, 'ko'), (0, '우리는 같은 꿈을 꾼다', 'On Body and Soul', 2017, 'hu'), (0, '남한산성', 'The Fortress', 2017, 'ko'), (0, '120 BPM', 'BPM (Beats per Minute)', 2017, 'fr'), (0, '소공녀', 'Microhabitat', 2017, 'ko'), (0, '죄 많은 소녀', 'After My Death', 2017, 'ko'), (0, '와일드 보이즈', 'The Wild Boys', 2017, 'fr'), (0, '옥자', 'Okja', 2017, ''), (0, '그 후', 'The Day After', 2017, 'ko'), (374720, '덩케르크', 'Dunkirk', 2017, ''), (0, '러빙 빈센트', 'Loving Vincent', 2017, ''), (0, '나, 다니엘 블레이크', 'I, Daniel Blake', 2016, ''), (0, '화염의 바다', 'Fire at Sea', 2016, 'it'), (0, '엘르', 'Elle', 2016, 'fr'), (269149, '주토피아', 'Zootopia', 2016, ''), (0, '녹터널 애니멀스', 'Nocturnal Animals', 2016, ''), (0, '토니 에드만', 'Toni Erdmann', 2016, 'de'), (0, '비밀은 없다', 'The Truth Beneath', 2016, 'ko'), (0, '부산행', 'Train to Busan', 2016, 'ko'), (0, '싱 스트리트', 'Sing Street', 2016, ''), (0, '사일런스', 'Silence', 2016, ''), (0, '태풍이 지나가고', 'After the Storm', 2016, 'ja'), (0, '클로버필드 10번지', '10 Cloverfield Lane', 2016, ''), (0, '인비저블 게스트', 'The Invisible Guest', 2016, 'es'), (0, '내부자들', 'Inside Men', 2015, 'ko'), (0, '더 위치', 'The Witch', 2015, ''), (0, '4등', 'Fourth Place', 2015, 'ko'), (0, '아노말리사', 'Anomalisa', 2015, ''), (0, '미아 마드레', 'Mia Madre', 2015, 'it'), (0, '룸', 'Room', 2015, ''), (0, '앙: 단팥 인생 이야기', 'Sweet Bean', 2015, 'ja'), (0, '윈터 슬립', 'Winter Sleep', 2014, 'tr'), (0, '비둘기, 가지에 앉아 존재를 성찰하다', 'A Pigeon Sat on a Branch Reflecting on Existence', 2014, 'sv'), (0, '백일염화', 'Black Coal, Thin Ice', 2014, 'zh'), (0, '이전의 것들로부터', 'From What Is Before', 2014, 'tl'), (0, '리바이어던', 'Leviathan', 2014, 'ru'), (0, '도희야', 'A Girl at My Door', 2014, 'ko'), (0, '나이트크롤러', 'Nightcrawler', 2014, 'en'), (0, '인히어런트 바이스', 'Inherent Vice', 2014, ''), (0, '와일드', 'Wild', 2014, ''), (0, '아메리칸 셰프', 'Chef', 2014, ''), (137113, '엣지 오브 투모로우', 'Edge of Tomorrow', 2014, ''), (0, '가장 따뜻한 색, 블루', 'Blue Is the Warmest Color', 2013, 'fr'), (0, '오스카 그랜트의 어떤 하루', 'Fruitvale Station', 2013, ''), (0, '한공주', 'Han Gong-ju', 2013, 'ko'), (0, '족구왕', 'The King of Jokgu', 2013, 'ko'), (109445, '겨울왕국', 'Frozen', 2013, ''), (0, '천주정', 'A Touch of Sin', 2013, 'zh'), (0, '일대종사', 'The Grandmaster', 2013, 'cn'), (0, '호수의 이방인', 'Stranger by the Lake', 2013, 'fr'), (0, '바람이 분다', 'The Wind Rises', 2013, 'ja'), (0, '가구야 공주 이야기', 'The Tale of the Princess Kaguya', 2013, 'ja'), (0, '스토커', 'Stoker', 2013, ''), (0, '우리 선희', 'Our Sunhi', 2013, 'ko'), (106646, '더 울프 오브 월 스트리트', 'The Wolf of Wall Street', 2013, ''), (0, '에너미', 'Enemy', 2013, ''), (0, '그렇게 아버지가 된다', 'Like Father, Like Son', 2013, 'ja'), (0, '언어의 정원', 'The Garden of Words', 2013, 'ja'), (0, '월터의 상상은 현실이 된다', 'The Secret Life of Walter Mitty', 2013, ''), (0, '코히어런스', 'Coherence', 2013, ''), (0, '아르고', 'Argo', 2012, ''), (0, '비스트', 'Beasts of the Southern Wild', 2012, ''), (0, '홀리 모터스', 'Holy Motors', 2012, 'fr'), (0, '사랑에 빠진 것처럼', 'Like Someone in Love', 2012, 'ja'), (0, '패션, 위험한 열정', 'Passion', 2012, 'en'), (49026, '다크 나이트 라이즈', 'The Dark Knight Rises', 2012, ''), (0, '루퍼', 'Looper', 2012, ''), (0, '파우스트', 'Faust', 2011, 'de'), (0, '드라이브', 'Drive', 2011, ''), (0, '무산일기', 'The Journals of Musan', 2011, 'ko'), (0, '돼지의 왕', 'The King of Pigs', 2011, 'ko'), (0, '두 개의 문', 'Two Doors', 2011, 'ko'), (0, '멜랑콜리아', 'Melancholia', 2011, ''), (0, '북촌방향', 'The Day He Arrives', 2011, 'ko'), (0, '밀레니엄: 여자를 증오한 남자들', 'The Girl with the Dragon Tattoo', 2011, ''), (0, '내가 사는 피부', 'The Skin I Live In', 2011, 'es'), (0, '킹스 스피치', "The King's Speech", 2010, ''), (0, '썸웨어', 'Somewhere', 2010, ''), (0, '윈터스 본', "Winter's Bone", 2010, ''), (0, '파수꾼', 'Bleak Night', 2010, 'ko'), (0, '무산일기', 'The Journals of Musan', 2010, 'ko'), (0, '유령 작가', 'The Ghost Writer', 2010, ''), (0, '사랑을 카피하다', 'Certified Copy', 2010, 'fr'), (0, '마루 밑 아리에티', 'Arrietty', 2010, 'ja'), (0, '하하하', 'Hahaha', 2010, 'ko'), (0, '더 브레이브', 'True Grit', 2010, ''), (0, '베리드', 'Buried', 2010, ''), (0, '하얀 리본', 'The White Ribbon', 2009, 'de'), (0, '똥파리', 'Breathless', 2009, 'ko'), (0, '잡초', 'Wild Grass', 2009, 'fr'), (0, '어바웃 엘리', 'About Elly', 2009, 'fa'), (0, '500일의 썸머', '500 Days of Summer', 2009, ''), (0, '바스터즈: 거친 녀석들', 'Inglourious Basterds', 2009, ''), (0, '시리어스 맨', 'A Serious Man', 2009, ''), (0, '판타스틱 Mr. 폭스', 'Fantastic Mr. Fox', 2009, ''), (0, '송곳니', 'Dogtooth', 2009, 'el'), (0, '썸머 워즈', 'Summer Wars', 2009, 'ja'), (0, '줄리 & 줄리아', 'Julie & Julia', 2009, ''), (0, '똥파리', 'Breathless', 2008, 'ko'), (0, '데어 윌 비 블러드', 'There Will Be Blood', 2008, ''), (0, '도쿄 소나타', 'Tokyo Sonata', 2008, 'ja'), (0, '추격자', 'The Chaser', 2008, 'ko'), (0, '렛 미 인', 'Let the Right One In', 2008, 'sv'), (0, '벼랑 위의 포뇨', 'Ponyo', 2008, 'ja'), (0, '슬럼독 밀리어네어', 'Slumdog Millionaire', 2008, ''), (155, '다크 나이트', 'The Dark Knight', 2008, ''), (4922, '벤자민 버튼의 시간은 거꾸로 간다', 'The Curious Case of Benjamin Button', 2008, ''), (0, '4개월, 3주… 그리고 2일', '4 Months, 3 Weeks and 2 Days', 2007, 'ro'), (0, '색, 계', 'Lust, Caution', 2007, 'zh'), (0, '엘리트 부대', 'Elite Squad', 2007, 'pt'), (0, '아임 낫 데어', "I'm Not There", 2007, ''), (0, '데쓰 프루프', 'Death Proof', 2007, ''), (0, '원스', 'Once', 2007, ''), (0, '다즐링 주식회사', 'The Darjeeling Limited', 2007, ''), (0, '인투 더 와일드', 'Into the Wild', 2007, ''), (0, '스틸 라이프', 'Still Life', 2006, 'zh'), (0, '판의 미로: 오필리아와 세 개의 열쇠', "Pan's Labyrinth", 2006, 'es'), (0, '타짜', 'Tazza: The High Rollers', 2006, 'ko'), (0, '파산의 기술', 'The Technique of Bankruptcy', 2006, 'ko'), (0, '가족의 탄생', 'Family Ties', 2006, 'ko'), (0, '익사일', 'Exiled', 2006, 'cn'), (0, '싸이보그지만 괜찮아', "I'm a Cyborg, But That's OK", 2006, 'ko'), (0, '카모메 식당', 'Kamome Diner', 2006, 'ja'), (0, '폭력의 역사', 'A History of Violence', 2005, ''), (0, '그때 그사람들', "The President's Last Bang", 2005, 'ko'), (0, '왕의 남자', 'The King and the Clown', 2005, 'ko'), (0, '흑사회', 'Election', 2005, 'cn'), (0, '히든', 'Caché', 2005, 'fr'), (0, '오만과 편견', 'Pride & Prejudice', 2005, ''), (272, '배트맨 비긴즈', 'Batman Begins', 2005, ''), (0, '뮌헨', 'Munich', 2005, ''), (0, '브이 포 벤데타', 'V for Vendetta', 2005, ''), (0, '미치고 싶을 때', 'Head-On', 2004, 'de'), (0, '거북이도 날 수 있다', 'Turtles Can Fly', 2004, 'ku'), (0, '빈 집', '3-Iron', 2004, 'ko'), (0, '사이드웨이', 'Sideways', 2004, ''), (0, '2046', '2046', 2004, 'cn'), (0, '하울의 움직이는 성', "Howl's Moving Castle", 2004, 'ja'), (0, '킬 빌: 2부', 'Kill Bill: Vol. 2', 2004, ''), (0, '스티브 지소와의 해저 생활', 'The Life Aquatic with Steve Zissou', 2004, ''), (0, '모터싸이클 다이어리', 'The Motorcycle Diaries', 2004, 'es'), (0, '비포 선셋', 'Before Sunset', 2004, ''), (0, '반지의 제왕: 왕의 귀환', 'The Lord of the Rings: The Return of the King', 2003, ''), (0, '리턴', 'The Return', 2003, 'ru'), (0, '봄 여름 가을 겨울 그리고 봄', 'Spring, Summer, Fall, Winter... and Spring', 2003, 'ko'), (0, '자토이치', 'Zatoichi', 2003, 'ja'), (0, '엘리펀트', 'Elephant', 2003, ''), (0, '송환', 'Repatriation', 2003, 'ko'), (0, '지구를 지켜라!', 'Save the Green Planet!', 2003, 'ko'), (0, '도그빌', 'Dogville', 2003, ''), (0, '킬 빌: 1부', 'Kill Bill: Vol. 1', 2003, ''), (0, '무간도', 'Infernal Affairs', 2002, 'cn'), (0, '과거가 없는 남자', 'The Man Without a Past', 2002, 'fi'), (0, '파 프롬 헤븐', 'Far from Heaven', 2002, ''), (0, '생활의 발견', 'On the Occasion of Remembering the Turning Gate', 2002, 'ko'), (0, '인썸니아', 'Insomnia', 2002, ''), (0, '패닉 룸', 'Panic Room', 2002, ''), (0, '캐치 미 이프 유 캔', 'Catch Me If You Can', 2002, ''), (180, '마이너리티 리포트', 'Minority Report', 2002, ''), (0, '폰 부스', 'Phone Booth', 2002, ''), (0, '도니 다코', 'Donnie Darko', 2001, ''), (0, '아멜리에', 'Amélie', 2001, 'fr'), (0, '슈렉', 'Shrek', 2001, ''), (0, '와이키키 브라더스', 'Waikiki Brothers', 2001, 'ko'), (0, '소름', 'Sorum', 2001, 'ko'), (0, '밀레니엄 맘보', 'Millennium Mambo', 2001, 'zh'), (585, '몬스터 주식회사', 'Monsters, Inc.', 2001, ''), (0, '로얄 테넌바움', 'The Royal Tenenbaums', 2001, ''), (644, 'A.I.', 'A.I. Artificial Intelligence', 2001, ''), (0, '이 투 마마', 'Y Tu Mamá También', 2001, 'es'), (0, '디 아더스', 'The Others', 2001, ''), (0, '와호장룡', 'Crouching Tiger, Hidden Dragon', 2000, 'zh'), (0, '죽거나 혹은 나쁘거나', 'Die Bad', 2000, 'ko'), (0, '춘향뎐', 'Chunhyang', 2000, 'ko'), (0, '반칙왕', 'The Foul King', 2000, 'ko'), (0, '플란다스의 개', 'Barking Dogs Never Bite', 2000, 'ko'), (0, '오 형제여 어디에 있는가', 'O Brother, Where Art Thou?', 2000, ''), (0, '아메리칸 뷰티', 'American Beauty', 1999, ''), (0, '여고괴담 두번째 이야기', 'Memento Mori', 1999, 'ko'), (0, '쉬리', 'Shiri', 1999, 'ko'), (0, '아름다운 직업', 'Beau Travail', 1999, 'fr'), (0, '바람이 우리를 데려다 주리라', 'The Wind Will Carry Us', 1999, 'fa'), (0, '부에나 비스타 소셜 클럽', 'Buena Vista Social Club', 1999, ''), (0, '아이즈 와이드 샷', 'Eyes Wide Shut', 1999, ''), (0, '기쿠지로의 여름', 'Kikujiro', 1999, 'ja'), (0, '식스 센스', 'The Sixth Sense', 1999, ''), (603, '매트릭스', 'The Matrix', 1999, ''), (0, '해상화', 'Flowers of Shanghai', 1998, 'zh'), (0, '구멍', 'The Hole', 1998, 'zh'), (0, '피아니스트의 전설', 'The Legend of 1900', 1998, ''), (0, '미행', 'Following', 1998, ''), (0, '위대한 레보스키', 'The Big Lebowski', 1998, ''), (0, '맥스군 사랑에 빠지다', 'Rushmore', 1998, ''), (0, '원더풀 라이프', 'After Life', 1998, 'ja'), (0, '롤라 런', 'Run Lola Run', 1998, 'de'), (0, '거울', 'The Mirror', 1997, 'fa'), (0, '접속', 'The Contact', 1997, 'ko'), (0, '넘버 3', 'No. 3', 1997, 'ko'), (0, '해피 투게더', 'Happy Together', 1997, 'cn'), (0, '메이드 인 홍콩', 'Made in Hong Kong', 1997, 'cn'), (0, '체리 향기', 'Taste of Cherry', 1997, 'fa'), (0, '천국의 아이들', 'Children of Heaven', 1997, 'fa'), (128, '모노노케 히메', 'Princess Mononoke', 1997, 'ja'), (0, '더 게임', 'The Game', 1997, ''), (0, '재키 브라운', 'Jackie Brown', 1997, ''), (0, '부기 나이트', 'Boogie Nights', 1997, ''), (0, '로스트 하이웨이', 'Lost Highway', 1997, ''), (0, '큐브', 'Cube', 1997, ''), (0, '가타카', 'Gattaca', 1997, ''), (0, '꽃잎', 'A Petal', 1996, 'ko'), (0, '첨밀밀', 'Comrades: Almost a Love Story', 1996, 'cn'), (0, '빅 나이트', 'Big Night', 1996, ''), (0, '트레인스포팅', 'Trainspotting', 1996, ''), (76, '비포 선라이즈', 'Before Sunrise', 1995, ''), (0, '낮은 목소리 - 아시아에서 여성으로 산다는 것', 'The Murmuring', 1995, 'ko'), (0, '검으나 땅에 희나 백성', 'The People in White', 1995, 'ko'), (0, '타락천사', 'Fallen Angels', 1995, 'cn'), (0, '하얀 풍선', 'The White Balloon', 1995, 'fa'), (0, '러브레터', 'Love Letter', 1995, 'ja'), (0, '귀를 기울이면', 'Whisper of the Heart', 1995, 'ja'), (0, '토이 스토리', 'Toy Story', 1995, ''), (0, '카지노', 'Casino', 1995, ''), (0, '환상의 빛', 'Maborosi', 1995, 'ja'), (0, '유주얼 서스펙트', 'The Usual Suspects', 1995, ''), (0, '12 몽키즈', '12 Monkeys', 1995, ''), (0, '공각기동대', 'Ghost in the Shell', 1995, 'ja'), (0, '청경', 'Ermo', 1994, 'zh'), (0, '사탄탱고', 'Satantango', 1994, 'hu'), (0, '사탄탱고', 'Sátántangó', 1994, 'hu'), (0, '애정만세', "Vive L'Amour", 1994, 'zh'), (0, '동사서독', 'Ashes of Time', 1994, 'cn'), (0, '올리브 나무 사이로', 'Through the Olive Trees', 1994, 'fa'), (0, '에드 우드', 'Ed Wood', 1994, ''), (0, '피아노', 'The Piano', 1993, ''), (0, '첫사랑', 'First Love', 1993, 'ko'), (0, '희몽인생', 'The Puppetmaster', 1993, 'zh'), (0, '결혼 피로연', 'The Wedding Banquet', 1993, 'zh'), (0, '칼리토', "Carlito's Way", 1993, 'en'), (0, '순수의 시대', 'The Age of Innocence', 1993, ''), (0, '쥬라기 공원', 'Jurassic Park', 1993, ''), (0, '필라델피아', 'Philadelphia', 1993, ''), (0, '사랑의 블랙홀', 'Groundhog Day', 1993, ''), (0, '첩혈속집', 'Hard Boiled', 1992, 'cn'), (0, '그리고 삶은 계속된다', 'Life, and Nothing More...', 1992, 'fa'), (0, '플레이어', 'The Player', 1992, ''), (0, '붉은 돼지', 'Porco Rosso', 1992, 'ja'), (0, '트윈 픽스', 'Twin Peaks: Fire Walk with Me', 1992, ''), (0, '어 퓨 굿 맨', 'A Few Good Men', 1992, ''), (0, '경마장 가는 길', 'The Road to Racetrack', 1991, 'ko'), (0, '베로니카의 이중생활', 'The Double Life of Veronique', 1991, 'fr'), (274, '양들의 침묵', 'The Silence of the Lambs', 1991, 'en'), (0, '추억은 방울방울', 'Only Yesterday', 1991, 'ja'), (0, '바톤 핑크', 'Barton Fink', 1991, ''), (0, '델마와 루이스', 'Thelma & Louise', 1991, ''), (0, '우묵배미의 사랑', 'Lovers in Woomuk-baemi', 1990, 'ko'), (0, '파업전야', 'The Night Before the Strike', 1990, 'ko'), (0, '그들도 우리처럼', 'Black Republic', 1990, 'ko'), (0, '남부군', 'North Korean Partisan in South Korea', 1990, 'ko'), (0, '아비정전', 'Days of Being Wild', 1990, 'cn'), (0, '밀러스 크로싱', "Miller's Crossing", 1990, ''), (0, '광란의 사랑', 'Wild at Heart', 1990, ''), (0, '섹스, 거짓말 그리고 비디오테이프', 'Sex, Lies, and Videotape', 1989, ''), (0, '첩혈쌍웅', 'The Killer', 1989, 'cn'), (0, '마녀 배달부 키키', "Kiki's Delivery Service", 1989, 'ja'), (0, '상계동 올림픽', 'Sanggyedong Olympic', 1988, 'ko'), (0, '칠수와 만수', 'Chilsu and Mansu', 1988, 'ko'), (0, '개그맨', 'Gagman', 1988, 'ko'), (0, '열혈남아', 'As Tears Go By', 1988, 'cn'), (0, '버드', 'Bird', 1988, ''), (0, '안개 속의 풍경', 'Landscape in the Mist', 1988, 'el'), (0, '반딧불이의 묘', 'Grave of the Fireflies', 1988, 'ja'), (0, '신경쇠약 직전의 여자', 'Women on the Verge of a Nervous Breakdown', 1988, 'es'), (0, '아키라', 'Akira', 1988, 'ja'), (0, '기쁜 우리 젊은 날', 'Our Joyful Young Days', 1987, 'ko'), (0, '베를린 천사의 시', 'Wings of Desire', 1987, 'de'), (0, '내 친구의 집은 어디인가', "Where Is the Friend's House?", 1987, 'fa'), (0, '언터처블', 'The Untouchables', 1987, 'en'), (0, '풀 메탈 재킷', 'Full Metal Jacket', 1987, ''), (0, '바베트의 만찬', "Babette's Feast", 1987, 'da'), (0, '씨받이', 'The Surrogate Woman', 1986, 'ko'), (0, '공포분자', 'Terrorizers', 1986, 'zh'), (0, '연연풍진', 'Dust in the Wind', 1986, 'zh'), (0, '영웅본색', 'A Better Tomorrow', 1986, 'cn'), (0, '라운드 미드나잇', 'Round Midnight', 1986, ''), (0, '천공의 성 라퓨타', 'Castle in the Sky', 1986, 'ja'), (0, '블루 벨벳', 'Blue Velvet', 1986, ''), (0, '깊고 푸른 밤', 'Deep Blue Night', 1985, 'ko'), (0, '타이페이 스토리', 'Taipei Story', 1985, 'zh'), (0, '란', 'Ran', 1985, 'ja'), (0, '특근', 'After Hours', 1985, ''), (0, '담뽀뽀', 'Tampopo', 1985, 'ja'), (0, '백 투 더 퓨처', 'Back to the Future', 1985, ''), (0, '브라질', 'Brazil', 1985, ''), (0, '천국보다 낯선', 'Stranger Than Paradise', 1984, ''), (0, '고래사냥', 'Whale Hunting', 1984, 'ko'), (0, '동동적 가기', "A Summer at Grandpa's", 1984, 'zh'), (0, '바디 더블', 'Body Double', 1984, 'en'), (0, '바람계곡의 나우시카', 'Nausicaä of the Valley of the Wind', 1984, 'ja'), (0, '바보선언', 'Declaration of Fools', 1983, 'ko'), (0, '스카페이스', 'Scarface', 1983, 'en'), (0, '꼬방동네 사람들', 'People of Kkobang Neighborhood', 1982, 'ko'), (0, '코미디의 왕', 'The King of Comedy', 1982, ''), (0, 'E.T.', 'E.T. the Extra-Terrestrial', 1982, ''), (1091, '괴물', 'The Thing', 1982, ''), (0, '필사의 추적', 'Blow Out', 1981, 'en'), (0, '레이더스', 'Raiders of the Lost Ark', 1981, ''), (0, '마지막 지하철', 'The Last Metro', 1980, 'fr'), (0, '바람불어 좋은날', 'A Fine, Windy Day', 1980, 'ko'), (0, '최후의 증인', 'The Last Witness', 1980, 'ko'), (0, '짝코', 'Pursuit of Death', 1980, 'ko'), (0, '피막', 'The Hut', 1980, 'ko'), (0, '드레스드 투 킬', 'Dressed to Kill', 1980, 'en'), (694, '샤이닝', 'The Shining', 1980, ''), (0, '엘리펀트 맨', 'The Elephant Man', 1980, ''), (348, '에이리언', 'Alien', 1979, ''), (0, '살인나비를 쫓는 여자', 'Killer Butterfly', 1978, 'ko'), (0, '디어 헌터', 'The Deer Hunter', 1978, ''), (0, '가을 소나타', 'Autumn Sonata', 1978, 'sv'), (0, '이어도', 'Iodo', 1977, 'ko'), (0, '이레이저헤드', 'Eraserhead', 1977, ''), (0, '미지와의 조우', 'Close Encounters of the Third Kind', 1977, ''), (0, '캐리', 'Carrie', 1976, 'en'), (0, '네트워크', 'Network', 1976, ''), (0, '모두가 대통령의 사람들', "All the President's Men", 1976, ''), (0, '삼포가는 길', 'The Road to Sampo', 1975, 'ko'), (0, '영자의 전성시대', "Yeong-ja's Heydays", 1975, 'ko'), (0, '뻐꾸기 둥지 위로 날아간 새', "One Flew Over the Cuckoo's Nest", 1975, ''), (0, '뜨거운 오후', 'Dog Day Afternoon', 1975, ''), (0, '내슈빌', 'Nashville', 1975, ''), (0, '죠스', 'Jaws', 1975, ''), (0, '셀린느와 줄리 배 타러 가다', 'Celine and Julie Go Boating', 1974, 'fr'), (0, '별들의 고향', 'Heavenly Homecoming to Stars', 1974, 'ko'), (0, '컨버세이션', 'The Conversation', 1974, ''), (0, '도시의 앨리스', 'Alice in the Cities', 1974, 'de'), (0, '황무지', 'Badlands', 1973, ''), (0, '화분', 'The Pollen of Flowers', 1972, 'ko'), (0, '외침과 속삭임', 'Cries and Whispers', 1972, 'sv'), (0, '화녀', 'Woman of Fire', 1971, 'ko'), (0, '프렌치 커넥션', 'The French Connection', 1971, ''), (0, '시계태엽 오렌지', 'A Clockwork Orange', 1971, ''), (0, '순응자', 'The Conformist', 1970, 'it'), (0, '제트', 'Z', 1969, 'fr'), (0, '모드 집에서의 하룻밤', "My Night at Maud's", 1969, 'fr'), (0, '이지 라이더', 'Easy Rider', 1969, ''), (0, '장군의 수염', "The General's Mustache", 1968, 'ko'), (0, '테오레마', 'Teorema', 1968, 'it'), (0, '안개', 'Mist', 1967, 'ko'), (0, '귀로', 'Homebound', 1967, 'ko'), (0, '로슈포르의 연인들', 'The Young Girls of Rochefort', 1967, 'fr'), (0, '물레방아', 'The Watermill', 1966, 'ko'), (0, '욕망', 'Blow-Up', 1966, ''), (0, '안드레이 루블료프', 'Andrei Rublev', 1966, 'ru'), (0, '미치광이 피에로', 'Pierrot le Fou', 1965, 'fr'), (0, '모래의 여자', 'Woman in the Dunes', 1964, 'ja'), (0, '닥터 스트레인지러브', 'Dr. Strangelove', 1964, ''), (0, '돌아오지 않는 해병', 'The Marines Who Never Returned', 1963, 'ko'), (0, '레오파드', 'The Leopard', 1963, 'it'), (0, '새', 'The Birds', 1963, 'en'), (0, '천국과 지옥', 'High and Low', 1963, 'ja'), (0, '겨울 빛', 'Winter Light', 1963, 'sv'), (0, '아라비아의 로렌스', 'Lawrence of Arabia', 1962, ''), (0, '쥴 앤 짐', 'Jules and Jim', 1962, 'fr'), (0, '비브르 사 비', 'Vivre Sa Vie', 1962, 'fr'), (0, '태양은 외로워', "L'Eclisse", 1962, 'it'), (0, '마마 로마', 'Mamma Roma', 1962, 'it'), (0, '꽁치의 맛', 'An Autumn Afternoon', 1962, 'ja'), (0, '할복', 'Harakiri', 1962, 'ja'), (0, '앵무새 죽이기', 'To Kill a Mockingbird', 1962, ''), (0, '환송대', 'La Jetée', 1962, 'fr'), (0, '지난해 마리앙바드에서', 'Last Year at Marienbad', 1961, 'fr'), (0, '밤', 'La Notte', 1961, 'it'), (0, '달콤한 인생', 'La Dolce Vita', 1960, 'it'), (0, '정사', "L'Avventura", 1960, 'it'), (0, '로코와 그의 형제들', 'Rocco and His Brothers', 1960, 'it'), (0, '스파르타쿠스', 'Spartacus', 1960, ''), (0, '히로시마 내 사랑', 'Hiroshima Mon Amour', 1959, 'fr'), (0, '북북서로 진로를 돌려라', 'North by Northwest', 1959, 'en'), (0, '살인의 해부', 'Anatomy of a Murder', 1959, ''), (0, '지옥화', 'The Flower in Hell', 1958, 'ko'), (0, '일 그리도', 'Il Grido', 1957, 'it'), (0, '산딸기', 'Wild Strawberries', 1957, 'sv'), (0, '검찰측 증인', 'Witness for the Prosecution', 1957, ''), (0, '자유부인', 'Madame Freedom', 1956, 'ko'), (0, '수색자', 'The Searchers', 1956, ''), (0, '킬링', 'The Killing', 1956, ''), (0, '미망인', 'The Widow', 1955, 'ko'), (0, '피아골', 'Piagol', 1955, 'ko'), (0, '디아볼릭', 'Diabolique', 1955, 'fr'), (0, '사냥꾼의 밤', 'The Night of the Hunter', 1955, ''), (0, '이탈리아 여행', 'Journey to Italy', 1954, 'it'), (0, '다이얼 M을 돌려라', 'Dial M for Murder', 1954, 'en'), (0, '산쇼 다유', 'Sansho the Bailiff', 1954, 'ja'), (0, '우게츠 이야기', 'Ugetsu', 1953, 'ja'), (0, '움베르토 D', 'Umberto D.', 1952, 'it'), (0, '이키루', 'Ikiru', 1952, 'ja'), (0, '열차 안의 낯선 자들', 'Strangers on a Train', 1951, 'en'), (0, '마음의 고향', 'A Hometown in Heart', 1949, 'ko'), (0, '만춘', 'Late Spring', 1949, 'ja'), (0, '오명', 'Notorious', 1946, 'en'), (0, '무방비 도시', 'Rome, Open City', 1945, 'it'), (0, '밀회', 'Brief Encounter', 1945, ''), (0, '반도의 봄', 'Spring of Korean Peninsula', 1941, 'ko'), (0, '레베카', 'Rebecca', 1940, 'en'), (0, '모던 타임즈', 'Modern Times', 1936, ''), (0, '청춘의 십자로', 'Crossroads of Youth', 1934, 'ko'), (0, '카메라를 든 사나이', 'Man with a Movie Camera', 1929, ''), (0, '잔 다르크의 수난', 'The Passion of Joan of Arc', 1928, 'fr'), (0, '선라이즈', 'Sunrise: A Song of Two Humans', 1927, ''), (0, '메트로폴리스', 'Metropolis', 1927, 'de'), (0, '셜록 주니어', 'Sherlock Jr.', 1924, '')]
_EXTRA_SEED_LIST = [(19995, '아바타', 'Avatar', 2009, ''), (286217, '마션', 'The Martian', 2015, ''), (280, '터미네이터 2: 심판의 날', 'Terminator 2: Judgment Day', 1991, ''), (299534, '어벤져스: 엔드게임', 'Avengers: Endgame', 2019, ''), (673, '해리 포터와 아즈카반의 죄수', 'Harry Potter and the Prisoner of Azkaban', 2004, ''), (22, '캐리비안의 해적: 블랙펄의 저주', 'Pirates of the Caribbean: The Curse of the Black Pearl', 2003, ''), (98, '글래디에이터', 'Gladiator', 2000, ''), (361743, '탑건: 매버릭', 'Top Gun: Maverick', 2022, ''), (353081, '미션 임파서블: 폴아웃', 'Mission: Impossible - Fallout', 2018, ''), (37724, '007 스카이폴', 'Skyfall', 2012, ''), (597, '타이타닉', 'Titanic', 1997, ''), (37165, '트루먼 쇼', 'The Truman Show', 1998, ''), (372058, '너의 이름은.', 'Your Name.', 2016, ''), (9552, '엑소시스트', 'The Exorcist', 1973, ''), (805, '로즈메리의 아기', "Rosemary's Baby", 1968, ''), (832, 'M', 'M', 1931, ''), (36095, '큐어', 'CURE', 2022, ''), (14633, '텐', 'Ten', 2002, ''), (414, '배트맨 포에버', 'Batman Forever', 1995, ''), (9268, '이레이저', 'Eraser', 1996, ''), (10545, '노틀담의 꼽추', 'The Hunchback of Notre Dame', 1996, ''), (2668, '슬리피 할로우', 'Sleepy Hollow', 1999, ''), (9946, '엔드 오브 데이즈', 'End of Days', 1999, ''), (2277, '바이센테니얼 맨', 'Bicentennial Man', 1999, ''), (2655, '왓 라이즈 비니스', 'What Lies Beneath', 2000, ''), (11688, '쿠스코? 쿠스코!', "The Emperor's New Groove", 2000, ''), (869, '혹성탈출', 'Planet of the Apes', 2001, ''), (8665, 'K-19: 위도우메이커', 'K-19: The Widowmaker', 2002, ''), (11692, '플루토 내쉬', 'The Adventures of Pluto Nash', 2002, ''), (672, '해리 포터와 비밀의 방', 'Harry Potter and the Chamber of Secrets', 2002, ''), (3131, '갱스 오브 뉴욕', 'Gangs of New York', 2002, ''), (10601, '피터 팬', 'Peter Pan', 2003, ''), (2023, '히달고', 'Hidalgo', 2004, ''), (314, '캣우먼', 'Catwoman', 2004, ''), (2059, '내셔널 트레져', 'National Treasure', 2004, ''), (561, '콘스탄틴', 'Constantine', 2005, ''), (9738, '판타스틱 4', 'Fantastic Four', 2005, ''), (7552, '뻔뻔한 딕 & 제인', 'Fun with Dick and Jane', 2005, ''), (9836, '해피 피트', 'Happy Feet', 2006, ''), (1372, '블러드 다이아몬드', 'Blood Diamond', 2006, ''), (2486, '에라곤', 'Eragon', 2006, ''), (4982, '아메리칸 갱스터', 'American Gangster', 2007, ''), (5375, '산타는 괴로워', 'Fred Claus', 2007, ''), (18162, '로스트 랜드: 공룡 왕국', 'Land of the Lost', 2009, ''), (18487, '펠햄 123', 'The Taking of Pelham 1 2 3', 2009, ''), (11322, '퍼블릭 에너미', 'Public Enemies', 2009, ''), (22794, '하늘에서 음식이 내린다면', 'Cloudy with a Chance of Meatballs', 2009, ''), (16523, '괴물들이 사는 나라', 'Where the Wild Things Are', 2009, ''), (22972, '그린존', 'Green Zone', 2010, ''), (37786, '섹스 앤 더 시티 2', 'Sex and the City 2', 2010, ''), (27581, '스탠바이 캅', 'The Other Guys', 2010, ''), (44048, '언스토퍼블', 'Unstoppable', 2010, ''), (37710, '투어리스트', 'The Tourist', 2010, ''), (39451, '미트 페어런츠 3', 'Little Fockers', 2010, ''), (76163, '익스펜더블 2', 'The Expendables 2', 2012, ''), (116711, '에픽: 숲속의 전설', 'Epic', 2013, ''), (76649, '폼페이: 최후의 날', 'Pompeii', 2014, ''), (157353, '트랜센던스', 'Transcendence', 2014, ''), (184315, '허큘리스', 'Hercules', 2014, ''), (302429, '스트레인지 매직', 'Strange Magic', 2015, ''), (205775, '하트 오브 더 씨', 'In the Heart of the Sea', 2015, ''), (271969, '벤허', 'Ben-Hur', 2016, ''), (375588, '후드', 'Robin Hood', 2018, ''), (428078, '모털 엔진', 'Mortal Engines', 2018, ''), (400157, '원더랜드', 'Wonder Park', 2019, ''), (458253, '잃어버린 세계를 찾아서', 'Missing Link', 2019, ''), (522162, '미드웨이', 'Midway', 2019, ''), (431693, '스파이 지니어스', 'Spies in Disguise', 2019, ''), (527774, '라야와 마지막 드래곤', 'Raya and the Last Dragon', 2021, ''), (617653, '라스트 듀얼: 최후의 결투', 'The Last Duel', 2021, ''), (511809, '웨스트 사이드 스토리', 'West Side Story', 2021, ''), (476669, '킹스맨: 퍼스트 에이전트', "The King's Man", 2021, ''), (755566, '데이 시프트', 'Day Shift', 2022, ''), (629176, '사마리탄', 'Samaritan', 2022, ''), (744594, '화이트 노이즈', 'White Noise', 2022, ''), (603692, '존 윅 4', 'John Wick: Chapter 4', 2023, ''), (502356, '슈퍼 마리오 브라더스', 'The Super Mario Bros. Movie', 2023, ''), (569094, '스파이더맨: 어크로스 더 유니버스', 'Spider-Man: Across the Spider-Verse', 2023, ''), (299054, '익스펜더블 4', 'Expend4bles', 2023, ''), (695721, '헝거게임: 노래하는 새와 뱀의 발라드', 'The Hunger Games: The Ballad of Songbirds & Snakes', 2023, ''), (1229349, '맵고 뜨겁게', '热辣滚烫', 2024, ''), (967847, '고스트버스터즈: 오싹한 뉴욕', 'Ghostbusters: Frozen Empire', 2024, ''), (614933, '아틀라스', 'Atlas', 2024, ''), (573435, '나쁜 녀석들: 라이드 오어 다이', 'Bad Boys: Ride or Die', 2024, ''), (519182, '슈퍼배드 4', 'Despicable Me 4', 2024, ''), (956842, '플라이 미 투 더 문', 'Fly Me to the Moon', 2024, ''), (831815, '다람이 무비: 비키니 시티를 구하라', 'Saving Bikini Bottom: The Sandy Cheeks Movie', 2024, ''), (1233413, '씨너스: 죄인들', 'Sinners', 2025, ''), (552524, '릴로 & 스티치', 'Lilo & Stitch', 2025, ''), (803796, '케이팝 데몬 헌터스', 'KPop Demon Hunters', 2025, ''), (1408, '컷스로트 아일랜드', 'Cutthroat Island', 1995, ''), (9705, '스워드피쉬', 'Swordfish', 2001, ''), (83542, '클라우드 아틀라스', 'Cloud Atlas', 2012, ''), (109439, '행오버 3', 'The Hangover Part III', 2013, ''), (172385, '리오 2', 'Rio 2', 2014, ''), (407451, '시간의 주름', 'A Wrinkle in Time', 2018, ''), (343668, '킹스맨: 골든 서클', 'Kingsman: The Golden Circle', 2017, ''), (565770, '블루 비틀', 'Blue Beetle', 2023, ''), (563, '스타쉽 트루퍼스', 'Starship Troopers', 1997, ''), (2789, '리딕: 헬리온 최후의 빛', 'The Chronicles of Riddick', 2004, ''), (7840, '10,000 BC', '10,000 BC', 2008, ''), (10198, '공주와 개구리', 'The Princess and the Frog', 2009, ''), (64682, '위대한 개츠비', 'The Great Gatsby', 2013, ''), (77931, '개구쟁이 스머프 2', 'The Smurfs 2', 2013, ''), (257088, '포인트 브레이크', 'Point Break', 2015, ''), (278154, '아이스 에이지: 지구 대충돌', 'Ice Age: Collision Course', 2016, ''), (305470, '파워 레인져스: 더 비기닝', 'Power Rangers', 2017, ''), (1242898, '프레데터: 죽음의 땅', 'Predator: Badlands', 2025, ''), (369885, '얼라이드', 'Allied', 2016, ''), (8489, '알리', 'Ali', 2001, ''), (10733, '알라모', 'The Alamo', 2004, ''), (10588, '더 캣', 'The Cat in the Hat', 2003, ''), (481848, '콜 오브 와일드', 'The Call of the Wild', 2020, ''), (714, '007 네버 다이', 'Tomorrow Never Dies', 1997, ''), (2024, '패트리어트: 늪 속의 여우', 'The Patriot', 2000, ''), (36658, '엑스맨  2', 'X2', 2003, ''), (13700, '카우 삼총사', 'Home on the Range', 2004, ''), (10204, '80일간의 세계일주', 'Around the World in 80 Days', 2004, ''), (163, '오션스 트웰브', "Ocean's Twelve", 2004, ''), (2567, '에비에이터', 'The Aviator', 2004, ''), (787, '미스터 & 미세스 스미스', 'Mr. & Mrs. Smith', 2005, ''), (1593, '박물관이 살아있다!', 'Night at the Museum', 2006, ''), (1250, '고스트 라이더', 'Ghost Rider', 2007, ''), (1571, '다이 하드 4.0', 'Live Free or Die Hard', 2007, ''), (34544, 'A-특공대', 'The A-Team', 2010, ''), (27576, '솔트', 'Salt', 2010, ''), (41513, '개구쟁이 스머프', 'The Smurfs', 2011, ''), (39254, '리얼 스틸', 'Real Steel', 2011, ''), (50619, '브레이킹 던 Part 1', 'The Twilight Saga: Breaking Dawn - Part 1', 2011, ''), (80274, '엔더스 게임', "Ender's Game", 2013, ''), (53182, '300: 제국의 부활', '300: Rise of an Empire', 2014, ''), (262500, '인서전트', 'Insurgent', 2015, ''), (254128, '샌 안드레아스', 'San Andreas', 2015, ''), (262504, '다이버전트 시리즈: 얼리전트', 'Allegiant', 2016, ''), (296524, '딥워터 호라이즌', 'Deepwater Horizon', 2016, ''), (283366, '미스 페레그린과 이상한 아이들의 집', "Miss Peregrine's Home for Peculiar Children", 2016, ''), (274870, '패신저스', 'Passengers', 2016, ''), (315837, '공각기동대: 고스트 인 더 쉘', 'Ghost in the Shell', 2017, ''), (383498, '데드풀 2', 'Deadpool 2', 2018, ''), (479455, '맨 인 블랙: 인터내셔널', 'Men in Black: International', 2019, ''), (550988, '프리 가이', 'Free Guy', 2021, ''), (580489, '베놈 2: 렛 데어 비 카니지', 'Venom: Let There Be Carnage', 2021, ''), (675353, '수퍼 소닉 2', 'Sonic the Hedgehog 2', 2022, ''), (594767, '샤잠! 신들의 분노', 'Shazam! Fury of the Gods', 2023, ''), (639720, '이프: 상상의 친구', 'IF', 2024, ''), (799766, '베러맨', 'Better Man', 2024, ''), (798645, '더 러닝 맨', 'The Running Man', 2025, ''), (364689, '페르디난드', 'Ferdinand', 2017, ''), (38745, '걸리버 여행기', "Gulliver's Travels", 2010, ''), (1895, '스타워즈 에피소드 3: 시스의 복수', 'Star Wars: Episode III - Revenge of the Sith', 2005, ''), (36955, '트루 라이즈', 'True Lies', 1994, ''), (1893, '스타워즈 에피소드 1: 보이지 않는 위험', 'Star Wars: Episode I - The Phantom Menace', 1999, ''), (1995, '툼 레이더', 'Lara Croft: Tomb Raider', 2001, ''), (1535, '스파이 게임', 'Spy Game', 2001, ''), (12100, '윈드토커', 'Windtalkers', 2002, ''), (68724, '엘리시움', 'Elysium', 2013, ''), (290595, '헌츠맨: 윈터스 워', "The Huntsman: Winter's War", 2016, ''), (399361, '트리플 프런티어', 'Triple Frontier', 2019, ''), (365177, '보더랜드', 'Borderlands', 2024, ''), (9619, '단테스 피크', "Dante's Peak", 1997, ''), (335983, '베놈', 'Venom', 2018, ''), (696806, '애덤 프로젝트', 'The Adam Project', 2022, ''), (37834, '나잇 & 데이', 'Knight and Day', 2010, ''), (602666, '당인가탐안 3: 밀실 살인사건', '唐人街探案3', 2021, ''), (1911, '13번째 전사', 'The 13th Warrior', 1999, ''), (10865, '아틀란티스: 잃어버린 제국', 'Atlantis: The Lost Empire', 2001, ''), (1894, '스타워즈 에피소드 2: 클론의 습격', 'Star Wars: Episode II - Attack of the Clones', 2002, ''), (10996, '스튜어트 리틀 2', 'Stuart Little 2', 2002, ''), (9471, '미녀 삼총사: 맥시멈 스피드', "Charlie's Angels: Full Throttle", 2003, ''), (9477, '킹 아더', 'King Arthur', 2004, ''), (2048, '아이, 로봇', 'I, Robot', 2004, ''), (920, '카', 'Cars', 2006, ''), (7459, '스피드 레이서', 'Speed Racer', 2008, ''), (42888, '에브리씽 유브 갓', 'How Do You Know', 2010, ''), (40805, '그린 호넷', 'The Green Hornet', 2011, ''), (50620, '브레이킹 던 Part 2', 'The Twilight Saga: Breaking Dawn - Part 2', 2012, ''), (75612, '오블리비언', 'Oblivion', 2013, ''), (76170, '더 울버린', 'The Wolverine', 2013, ''), (97020, '로보캅', 'RoboCop', 2014, ''), (166424, '판타스틱 4', 'Fantastic Four', 2015, ''), (291805, '나우 유 씨 미 2', 'Now You See Me 2', 2016, ''), (324668, '제이슨 본', 'Jason Bourne', 2016, ''), (274855, '지오스톰', 'Geostorm', 2017, ''), (427641, '램페이지', 'Rampage', 2018, ''), (426543, '호두까기 인형과 4개의 왕국', 'The Nutcracker and the Four Realms', 2018, ''), (335787, '언차티드', 'Uncharted', 2022, ''), (592831, '메갈로폴리스', 'Megalopolis', 2024, ''), (912649, '베놈: 라스트 댄스', 'Venom: The Last Dance', 2024, ''), (1155281, '봉신연의 II: 서기전란', '封神第二部：战火西岐', 2025, ''), (1062722, '프랑켄슈타인', 'Frankenstein', 2025, ''), (939243, '수퍼 소닉 3', 'Sonic the Hedgehog 3', 2024, ''), (8871, '그린치', 'How the Grinch Stole Christmas', 2000, ''), (415, '배트맨 앤 로빈', 'Batman & Robin', 1997, ''), (955, '미션 임파서블 2', 'Mission: Impossible II', 2000, ''), (671, '해리 포터와 마법사의 돌', "Harry Potter and the Philosopher's Stone", 2001, ''), (435, '투모로우', 'The Day After Tomorrow', 2004, ''), (591, '다빈치 코드', 'The Da Vinci Code', 2006, ''), (18823, '타이탄', 'Clash of the Titans', 2010, ''), (51497, '분노의 질주: 언리미티드', 'Fast Five', 2011, ''), (12445, '해리 포터와 죽음의 성물 2', 'Harry Potter and the Deathly Hallows: Part 2', 2011, ''), (58574, '셜록 홈즈: 그림자 게임', 'Sherlock Holmes: A Game of Shadows', 2011, ''), (64635, '토탈 리콜', 'Total Recall', 2012, ''), (86834, '노아', 'Noah', 2014, ''), (98566, '닌자터틀', 'Teenage Mutant Ninja Turtles', 2014, ''), (131631, '헝거게임: 모킹제이', 'The Hunger Games: Mockingjay - Part 1', 2014, ''), (136799, '트롤', 'Trolls', 2016, ''), (262841, '몬스터 트럭', 'Monster Trucks', 2016, ''), (121856, '어쌔신 크리드', "Assassin's Creed", 2016, ''), (295693, '보스 베이비', 'The Boss Baby', 2017, ''), (282035, '미이라', 'The Mummy', 2017, ''), (447200, '스카이스크래퍼', 'Skyscraper', 2018, ''), (512200, '쥬만지: 넥스트 레벨', 'Jumanji: The Next Level', 2019, ''), (475430, '아르테미스 파울', 'Artemis Fowl', 2020, ''), (412656, '카오스 워킹', 'Chaos Walking', 2021, ''), (787699, '웡카', 'Wonka', 2023, ''), (746036, '스턴트맨', 'The Fall Guy', 2024, ''), (1635, '아일랜드', 'The Island', 2005, ''), (181533, '박물관이 살아있다: 비밀의 무덤', 'Night at the Museum: Secret of the Tomb', 2014, ''), (10567, '다이너소어', 'Dinosaur', 2000, ''), (10009, '브라더 베어', 'Brother Bear', 2003, ''), (166428, '드래곤 길들이기 3', 'How to Train Your Dragon: The Hidden World', 2019, ''), (615656, '메가로돈 2', 'Meg 2: The Trench', 2023, ''), (929, '고질라', 'Godzilla', 1998, ''), (37135, '타잔', 'Tarzan', 1999, ''), (2133, '퍼펙트 스톰', 'The Perfect Storm', 2000, ''), (8961, '나쁜 녀석들 II', 'Bad Boys II', 2003, ''), (7364, '사하라', 'Sahara', 2005, ''), (1495, '킹덤 오브 헤븐', 'Kingdom of Heaven', 2005, ''), (1979, '판타스틱 4: 실버 서퍼의 위협', 'Fantastic Four: Rise of the Silver Surfer', 2007, ''), (6637, '내셔널 트레져: 비밀의 책', 'National Treasure: Book of Secrets', 2007, ''), (9502, '쿵푸팬더', 'Kung Fu Panda', 2008, ''), (6972, '오스트레일리아', 'Australia', 2008, ''), (13183, '왓치맨', 'Watchmen', 2009, ''), (38055, '메가마인드', 'Megamind', 2010, ''), (17578, '틴틴: 유니콘호의 비밀', 'The Adventures of Tintin', 2011, ''), (417859, '장화신은 고양이', 'Puss in Boots', 2011, ''), (65759, '해피 피트 2', 'Happy Feet Two', 2011, ''), (70981, '프로메테우스', 'Prometheus', 2012, ''), (49040, '본 레거시', 'The Bourne Legacy', 2012, ''), (72559, '지.아이.조 2', 'G.I. Joe: Retaliation', 2013, ''), (82700, '애프터 어스', 'After Earth', 2013, ''), (49524, 'R.I.P.D.: 알.아이.피.디.', 'R.I.P.D.', 2013, ''), (101299, '헝거게임: 캣칭 파이어', 'The Hunger Games: Catching Fire', 2013, ''), (102899, '앤트맨', 'Ant-Man', 2015, ''), (400650, '메리 포핀스 리턴즈', 'Mary Poppins Returns', 2018, ''), (539972, '크레이븐 더 헌터', 'Kraven the Hunter', 2024, ''), (74, '우주전쟁', 'War of the Worlds', 2005, ''), (270946, '마다가스카의 펭귄', 'Penguins of Madagascar', 2014, ''), (10137, '스튜어트 리틀', 'Stuart Little', 1999, ''), (36643, '007 언리미티드', 'The World Is Not Enough', 1999, ''), (10048, '스텔스', 'Stealth', 2005, ''), (82, '마이애미 바이스', 'Miami Vice', 2006, ''), (44896, '랭고', 'Rango', 2011, ''), (49519, '크루즈 패밀리', 'The Croods', 2013, ''), (77950, '터보', 'Turbo', 2013, ''), (228161, '홈', 'Home', 2015, ''), (308531, '닌자터틀: 어둠의 히어로', 'Teenage Mutant Ninja Turtles: Out of the Shadows', 2016, ''), (424783, '범블비', 'Bumblebee', 2018, ''), (2114, '파이널 환타지', 'Final Fantasy: The Spirits Within', 2001, ''), (1927, '헐크', 'Hulk', 2003, ''), (557, '스파이더맨', 'Spider-Man', 2002, ''), (95, '아마겟돈', 'Armageddon', 1998, ''), (944, '리썰 웨폰 4', 'Lethal Weapon 4', 1998, ''), (676, '진주만', 'Pearl Harbor', 2001, ''), (608, '맨 인 블랙 2', 'Men in Black II', 2002, ''), (9016, '보물성', 'Treasure Planet', 2002, ''), (616, '라스트 사무라이', 'The Last Samurai', 2003, ''), (11774, '레모니 스니켓의 위험한 대결', "Lemony Snicket's A Series of Unfortunate Events", 2004, ''), (5174, '러시아워 3', 'Rush Hour 3', 2007, ''), (1726, '아이언맨', 'Iron Man', 2008, ''), (1771, '퍼스트 어벤져', 'Captain America: The First Avenger', 2011, ''), (147441, '엑소더스: 신들과 왕들', 'Exodus: Gods and Kings', 2014, ''), (205584, '갓 오브 이집트', 'Gods of Egypt', 2016, ''), (267935, '마이 리틀 자이언트', 'The BFG', 2016, ''), (363088, '앤트맨과 와스프', 'Ant-Man and the Wasp', 2018, ''), (453405, '제미니 맨', 'Gemini Man', 2019, ''), (36669, '007 어나더데이', 'Die Another Day', 2002, ''), (43074, '고스트버스터즈', 'Ghostbusters', 2016, ''), (1735, '미이라 3: 황제의 무덤', 'The Mummy: Tomb of the Dragon Emperor', 2008, ''), (56292, '미션 임파서블: 고스트 프로토콜', 'Mission: Impossible - Ghost Protocol', 2011, ''), (80321, '마다가스카 3: 이번엔 서커스다!', "Madagascar 3: Europe's Most Wanted", 2012, ''), (81188, '가디언즈', 'Rise of the Guardians', 2012, ''), (82703, '천재강아지 미스터 피바디', 'Mr. Peabody & Sherman', 2014, ''), (82702, '드래곤 길들이기 2', 'How to Train Your Dragon 2', 2014, ''), (140300, '쿵푸팬더 3', 'Kung Fu Panda 3', 2016, ''), (346698, '바비', 'Barbie', 2023, ''), (406759, '문폴', 'Moonfall', 2022, ''), (11619, '플러쉬', 'Flushed Away', 2006, ''), (297762, '원더 우먼', 'Wonder Woman', 2017, ''), (604, '매트릭스 2: 리로디드', 'The Matrix Reloaded', 2003, ''), (605, '매트릭스 3: 레볼루션', 'The Matrix Revolutions', 2003, ''), (8619, '마스터 앤드 커맨더: 위대한 정복자', 'Master and Commander: The Far Side of the World', 2003, ''), (809, '슈렉 2', 'Shrek 2', 2004, ''), (118, '찰리와 초콜릿 공장', 'Charlie and the Chocolate Factory', 2005, ''), (9982, '치킨 리틀', 'Chicken Little', 2005, ''), (674, '해리 포터와 불의 잔', 'Harry Potter and the Goblet of Fire', 2005, ''), (956, '미션 임파서블 3', 'Mission: Impossible III', 2006, ''), (36557, '007 카지노 로얄', 'Casino Royale', 2006, ''), (1267, '로빈슨 가족', 'Meet the Robinsons', 2007, ''), (1858, '트랜스포머', 'Transformers', 2007, ''), (675, '해리 포터와 불사조 기사단', 'Harry Potter and the Order of the Phoenix', 2007, ''), (5559, '꿀벌 대소동', 'Bee Movie', 2007, ''), (6479, '나는 전설이다', 'I Am Legend', 2007, ''), (1724, '인크레더블 헐크', 'The Incredible Hulk', 2008, ''), (8960, '핸콕', 'Hancock', 2008, ''), (10527, '마다가스카 2', 'Madagascar: Escape 2 Africa', 2008, ''), (13053, '볼트', 'Bolt', 2008, ''), (13448, '천사와 악마', 'Angels & Demons', 2009, ''), (2080, '엑스맨 탄생: 울버린', 'X-Men Origins: Wolverine', 2009, ''), (13475, '스타 트렉: 더 비기닝', 'Star Trek', 2009, ''), (18360, '박물관이 살아있다 2', 'Night at the Museum: Battle of the Smithsonian', 2009, ''), (19585, 'G-포스: 기니피그 특공대', 'G-Force', 2009, ''), (7978, '울프맨', 'The Wolfman', 2010, ''), (10196, '라스트 에어벤더', 'The Last Airbender', 2010, ''), (27022, '마법사의 제자', "The Sorcerer's Apprentice", 2010, ''), (50321, '화성은 엄마가 필요해', 'Mars Needs Moms', 2011, ''), (10195, '토르: 천둥의 신', 'Thor', 2011, ''), (49444, '쿵푸팬더 2', 'Kung Fu Panda 2', 2011, ''), (57165, '타이탄의 분노', 'Wrath of the Titans', 2012, ''), (62213, '다크 섀도우', 'Dark Shadows', 2012, ''), (117251, '화이트 하우스 다운', 'White House Down', 2013, ''), (135397, '쥬라기 월드', 'Jurassic World', 2015, ''), (177677, '미션 임파서블: 로그네이션', 'Mission: Impossible - Rogue Nation', 2015, ''), (266647, '팬', 'Pan', 2015, ''), (277834, '모아나', 'Moana', 2016, ''), (311324, '그레이트 월', 'The Great Wall', 2016, ''), (281338, '혹성탈출: 종의 전쟁', 'War for the Planet of the Apes', 2017, ''), (268896, '퍼시픽 림: 업라이징', 'Pacific Rim: Uprising', 2018, ''), (345940, '메가로돈', 'The Meg', 2018, ''), (447404, '명탐정 피카츄', 'Pokémon Detective Pikachu', 2019, ''), (330457, '겨울왕국 2', 'Frozen II', 2019, ''), (509967, '6 언더그라운드', '6 Underground', 2019, ''), (379686, '스페이스 잼: 새로운 시대', 'Space Jam: A New Legacy', 2021, ''), (566525, '샹치와 텐 링즈의 전설', 'Shang-Chi and the Legend of the Ten Rings', 2021, ''), (532639, '피노키오', 'Pinocchio', 2022, ''), (823464, '고질라 X 콩: 뉴 엠파이어', 'Godzilla x Kong: The New Empire', 2024, ''), (280180, '비버리 힐스 캅: 액셀 F', 'Beverly Hills Cop: Axel F', 2024, ''), (402431, '위키드', 'Wicked', 2024, ''), (1241982, '모아나 2', 'Moana 2', 2024, ''), (950387, 'A MINECRAFT MOVIE 마인크래프트 무비', 'A Minecraft Movie', 2025, ''), (1087192, '드래곤 길들이기', 'How to Train Your Dragon', 2025, ''), (1022787, '엘리오', 'Elio', 2025, ''), (967941, '위키드: 포 굿', 'Wicked: For Good', 2025, ''), (1084242, '주토피아 2', 'Zootopia 2', 2025, ''), (493529, '던전 앤 드래곤: 도적들의 명예', 'Dungeons & Dragons: Honor Among Thieves', 2023, ''), (299537, '캡틴 마블', 'Captain Marvel', 2019, ''), (1263256, '해피 길모어 2', 'Happy Gilmore 2', 2025, ''), (1966, '알렉산더', 'Alexander', 2004, ''), (10140, '나니아 연대기: 새벽 출정호의 항해', 'The Chronicles of Narnia: The Voyage of the Dawn Treader', 2010, ''), (87101, '터미네이터 제니시스', 'Terminator Genisys', 2015, ''), (718821, '트위스터스', 'Twisters', 2024, ''), (616747, '헌티드 맨션', 'Haunted Mansion', 2023, ''), (749170, '국가 원수', 'Heads of State', 2025, ''), (993710, '백 인 액션', 'Back in Action', 2025, ''), (1639, '스피드 2', 'Speed 2: Cruise Control', 1997, ''), (7131, '반 헬싱', 'Van Helsing', 2004, ''), (503, '포세이돈', 'Poseidon', 2006, ''), (810, '슈렉 3', 'Shrek the Third', 2007, ''), (2310, '베오울프', 'Beowulf', 2007, ''), (49538, '엑스맨: 퍼스트 클래스', 'X-Men: First Class', 2011, ''), (82992, '분노의 질주: 더 맥시멈', 'Fast & Furious 6', 2013, ''), (124905, '고질라', 'Godzilla', 2014, ''), (131634, '헝거게임: 더 파이널', 'The Hunger Games: Mockingjay - Part 2', 2015, ''), (68735, '워크래프트: 전쟁의 서막', 'Warcraft', 2016, ''), (321612, '미녀와 야수', 'Beauty and the Beast', 2017, ''), (297802, '아쿠아맨', 'Aquaman', 2018, ''), (429617, '스파이더맨: 파 프롬 홈', 'Spider-Man: Far From Home', 2019, ''), (512195, '레드 노티스', 'Red Notice', 2021, ''), (653346, '혹성탈출: 새로운 시대', 'Kingdom of the Planet of the Apes', 2024, ''), (49849, '카우보이 & 에이리언', 'Cowboys & Aliens', 2011, ''), (5255, '폴라 익스프레스', 'The Polar Express', 2004, ''), (10191, '드래곤 길들이기', 'How to Train Your Dragon', 2010, ''), (10192, '슈렉 포에버', 'Shrek Forever After', 2010, ''), (82690, '주먹왕 랄프', 'Wreck-It Ralph', 2012, ''), (177572, '빅 히어로', 'Big Hero 6', 2014, ''), (47933, '인디펜던스 데이: 리써전스', 'Independence Day: Resurgence', 2016, ''), (753342, '나폴레옹', 'Napoleon', 2023, ''), (786892, '퓨리오사: 매드맥스 사가', 'Furiosa: A Mad Max Saga', 2024, ''), (8487, '와일드 와일드 웨스트', 'Wild Wild West', 1999, ''), (20526, '트론: 새로운 시작', 'TRON: Legacy', 2010, ''), (58595, '스노우 화이트 앤 더 헌츠맨', 'Snow White and the Huntsman', 2012, ''), (76338, '토르: 다크 월드', 'Thor: The Dark World', 2013, ''), (100402, '캡틴 아메리카: 윈터 솔져', 'Captain America: The Winter Soldier', 2014, ''), (119450, '혹성탈출: 반격의 서막', 'Dawn of the Planet of the Apes', 2014, ''), (118340, '가디언즈 오브 갤럭시', 'Guardians of the Galaxy', 2014, ''), (241259, '거울나라의 앨리스', 'Alice Through the Looking Glass', 2016, ''), (351286, '쥬라기 월드: 폴른 킹덤', 'Jurassic World: Fallen Kingdom', 2018, ''), (399579, '알리타: 배틀 엔젤', 'Alita: Battle Angel', 2019, ''), (329996, '덤보', 'Dumbo', 2019, ''), (373571, '고질라: 킹 오브 몬스터', 'Godzilla: King of the Monsters', 2019, ''), (9804, '워터월드', 'Waterworld', 1995, ''), (652, '트로이', 'Troy', 2004, ''), (2698, '에반 올마이티', 'Evan Almighty', 2007, ''), (15512, '몬스터 vs 에이리언', 'Monsters vs Aliens', 2009, ''), (14869, '지.아이.조: 전쟁의 서막', 'G.I. Joe: The Rise of Cobra', 2009, ''), (64686, '47 로닌', '47 Ronin', 2013, ''), (105864, '굿 다이노', 'The Good Dinosaur', 2015, ''), (278927, '정글북', 'The Jungle Book', 2016, ''), (297761, '수어사이드 스쿼드', 'Suicide Squad', 2016, ''), (274857, '킹 아서: 제왕의 검', 'King Arthur: Legend of the Sword', 2017, ''), (260514, '카 3: 새로운 도전', 'Cars 3', 2017, ''), (315635, '스파이더맨: 홈커밍', 'Spider-Man: Homecoming', 2017, ''), (333339, '레디 플레이어 원', 'Ready Player One', 2018, ''), (404368, '주먹왕 랄프 2: 인터넷 속으로', 'Ralph Breaks the Internet', 2018, ''), (407436, '모글리: 정글의 전설', 'Mowgli: Legend of the Jungle', 2018, ''), (301528, '토이 스토리 4', 'Toy Story 4', 2019, ''), (448119, '닥터 두리틀', 'Dolittle', 2020, ''), (1022796, '위시', 'Wish', 2023, ''), (1054867, '원 배틀 애프터 어나더', 'One Battle After Another', 2025, ''), (76757, '주피터 어센딩', 'Jupiter Ascending', 2015, ''), (339964, '발레리안: 천 개 행성의 도시', 'Valerian and the City of a Thousand Planets', 2017, ''), (246655, '엑스맨: 아포칼립스', 'X-Men: Apocalypse', 2016, ''), (411, '나니아 연대기: 사자, 마녀 그리고 옷장', 'The Chronicles of Narnia: The Lion, the Witch and the Wardrobe', 2005, ''), (2268, '황금나침반', 'The Golden Compass', 2007, ''), (68726, '퍼시픽 림', 'Pacific Rim', 2013, ''), (102651, '말레피센트', 'Maleficent', 2014, ''), (258489, '레전드 오브 타잔', 'The Legend of Tarzan', 2016, ''), (284052, '닥터 스트레인지', 'Doctor Strange', 2016, ''), (259316, '신비한 동물사전', 'Fantastic Beasts and Where to Find Them', 2016, ''), (284053, '토르: 라그나로크', 'Thor: Ragnarok', 2017, ''), (877269, '스트레인지 월드', 'Strange World', 2022, ''), (822119, '캡틴 아메리카: 브레이브 뉴 월드', 'Captain America: Brave New World', 2025, ''), (986056, '썬더볼츠*', 'Thunderbolts*', 2025, ''), (1234821, '쥬라기 월드: 새로운 시작', 'Jurassic World Rebirth', 2025, ''), (420817, '알라딘', 'Aladdin', 2019, ''), (217, '인디아나 존스: 크리스탈 해골의 왕국', 'Indiana Jones and the Kingdom of the Crystal Skull', 2008, ''), (62177, '메리다와 마법의 숲', 'Brave', 2012, ''), (188927, '스타 트렉: 비욘드', 'Star Trek Beyond', 2016, ''), (293167, '콩: 스컬 아일랜드', 'Kong: Skull Island', 2017, ''), (420809, '말레피센트 2', 'Maleficent: Mistress of Evil', 2019, ''), (290859, '터미네이터: 다크 페이트', 'Terminator: Dark Fate', 2019, ''), (436969, '더 수어사이드 스쿼드', 'The Suicide Squad', 2021, ''), (414906, '더 배트맨', 'The Batman', 2022, ''), (54138, '스타 트렉: 다크니스', 'Star Trek Into Darkness', 2013, ''), (168259, '분노의 질주: 더 세븐', 'Furious 7', 2015, ''), (158852, '투모로우랜드', 'Tomorrowland', 2015, ''), (624860, '매트릭스: 리저렉션', 'The Matrix Resurrections', 2021, ''), (889737, '조커: 폴리 아 되', 'Joker: Folie à Deux', 2024, ''), (38356, '트랜스포머 3 : 달의 어둠', 'Transformers: Dark of the Moon', 2011, ''), (81005, '잭 더 자이언트 킬러', 'Jack the Giant Slayer', 2013, ''), (667538, '트랜스포머: 비스트의 서막', 'Transformers: Rise of the Beasts', 2023, ''), (296, '터미네이터 3: 라이즈 오브 더 머신', 'Terminator 3: Rise of the Machines', 2003, ''), (558, '스파이더맨 2', 'Spider-Man 2', 2004, ''), (58, '캐리비안의 해적: 망자의 함', "Pirates of the Caribbean: Dead Man's Chest", 2006, ''), (10764, '007 퀀텀 오브 솔러스', 'Quantum of Solace', 2008, ''), (534, '터미네이터 4: 미래전쟁의 시작', 'Terminator Salvation', 2009, ''), (8373, '트랜스포머: 패자의 역습', 'Transformers: Revenge of the Fallen', 2009, ''), (14161, '2012', '2012', 2009, ''), (17979, '크리스마스 캐롤', 'A Christmas Carol', 2009, ''), (12155, '이상한 나라의 앨리스', 'Alice in Wonderland', 2010, ''), (10138, '아이언맨 2', 'Iron Man 2', 2010, ''), (20662, '로빈후드', 'Robin Hood', 2010, ''), (9543, '페르시아의 왕자: 시간의 모래', 'Prince of Persia: The Sands of Time', 2010, ''), (49013, '카 2', 'Cars 2', 2011, ''), (44912, '그린 랜턴: 반지의 선택', 'Green Lantern', 2011, ''), (68728, '오즈: 그레이트 앤드 파워풀', 'Oz the Great and Powerful', 2013, ''), (68721, '아이언맨 3', 'Iron Man 3', 2013, ''), (72190, '월드워 Z', 'World War Z', 2013, ''), (62211, '몬스터 대학교', 'Monsters University', 2013, ''), (102382, '어메이징 스파이더맨 2', 'The Amazing Spider-Man 2', 2014, ''), (127380, '도리를 찾아서', 'Finding Dory', 2016, ''), (330459, '로그 원: 스타워즈 스토리', 'Rogue One: A Star Wars Story', 2016, ''), (283995, '가디언즈 오브 갤럭시 Vol. 2', 'Guardians of the Galaxy Vol. 2', 2017, ''), (284054, '블랙 팬서', 'Black Panther', 2018, ''), (260513, '인크레더블 2', 'Incredibles 2', 2018, ''), (338952, '신비한 동물들과 그린델왈드의 범죄', 'Fantastic Beasts: The Crimes of Grindelwald', 2018, ''), (320288, '엑스맨: 다크 피닉스', 'Dark Phoenix', 2019, ''), (384018, '분노의 질주: 홉스 & 쇼', 'Fast & Furious Presents: Hobbs & Shaw', 2019, ''), (508439, '온워드: 단 하루의 기적', 'Onward', 2020, ''), (337401, '뮬란', 'Mulan', 2020, ''), (464052, '원더 우먼 1984', 'Wonder Woman 1984', 2020, ''), (399566, '고질라 VS. 콩', 'Godzilla vs. Kong', 2021, ''), (385128, '분노의 질주: 더 얼티메이트', 'F9', 2021, ''), (337404, '크루엘라', 'Cruella', 2021, ''), (497698, '블랙 위도우', 'Black Widow', 2021, ''), (451048, '정글 크루즈', 'Jungle Cruise', 2021, ''), (588228, '내일의 전쟁', 'The Tomorrow War', 2021, ''), (779029, '장진호', '长津湖', 2021, ''), (524434, '이터널스', 'Eternals', 2021, ''), (634649, '스파이더맨: 노 웨이 홈', 'Spider-Man: No Way Home', 2021, ''), (928123, '장진호지수문교', '长津湖之水门桥', 2022, ''), (338953, '신비한 동물들과 덤블도어의 비밀', 'Fantastic Beasts: The Secrets of Dumbledore', 2022, ''), (718789, '버즈 라이트이어', 'Lightyear', 2022, ''), (725201, '그레이 맨', 'The Gray Man', 2022, ''), (436270, '블랙 아담', 'Black Adam', 2022, ''), (640146, '앤트맨과 와스프: 퀀텀매니아', 'Ant-Man and the Wasp: Quantumania', 2023, ''), (976573, '엘리멘탈', 'Elemental', 2023, ''), (848538, '아가일', 'Argylle', 2024, ''), (533535, '데드풀과 울버린', 'Deadpool & Wolverine', 2024, ''), (762509, '무파사: 라이온 킹', 'Mufasa: The Lion King', 2024, ''), (617126, '판타스틱 4: 새로운 출발', 'The Fantastic 4: First Steps', 2025, ''), (572802, '아쿠아맨과 로스트 킹덤', 'Aquaman and the Lost Kingdom', 2023, ''), (254, '킹콩', 'King Kong', 2005, ''), (44833, '배틀쉽', 'Battleship', 2012, ''), (36668, '엑스맨: 최후의 전쟁', 'X-Men: The Last Stand', 2006, ''), (91314, '트랜스포머: 사라진 시대', 'Transformers: Age of Extinction', 2014, ''), (812583, '나이브스 아웃: 웨이크 업 데드 맨', 'Wake Up Dead Man: A Knives Out Mystery', 2025, ''), (1930, '어메이징 스파이더맨', 'The Amazing Spider-Man', 2012, ''), (57201, '론 레인저', 'The Lone Ranger', 2013, ''), (335988, '트랜스포머: 최후의 기사', 'Transformers: The Last Knight', 2017, ''), (24428, '어벤져스', 'The Avengers', 2012, ''), (298618, '플래시', 'The Flash', 2023, ''), (575264, '미션 임파서블: 데드 레코닝 PART ONE', 'Mission: Impossible - Dead Reckoning Part One', 2023, ''), (533533, '트론: 아레스', 'TRON: Ares', 2025, ''), (1452, '수퍼맨 리턴즈', 'Superman Returns', 2006, ''), (2454, '나니아 연대기: 캐스피언 왕자', 'The Chronicles of Narnia: Prince Caspian', 2008, ''), (41154, '맨 인 블랙 3', 'Men in Black 3', 2012, ''), (49521, '맨 오브 스틸', 'Man of Steel', 2013, ''), (1061474, '슈퍼맨', 'Superman', 2025, ''), (166426, '캐리비안의 해적: 죽은 자는 말이 없다', 'Pirates of the Caribbean: Dead Men Tell No Tales', 2017, ''), (99861, '어벤져스: 에이지 오브 울트론', 'Avengers: Age of Ultron', 2015, ''), (206647, '007 스펙터', 'Spectre', 2015, ''), (140607, '스타워즈 에피소드 7: 깨어난 포스', 'Star Wars: The Force Awakens', 2015, ''), (767, '해리 포터와 혼혈왕자', 'Harry Potter and the Half-Blood Prince', 2009, ''), (12444, '해리 포터와 죽음의 성물 1', 'Harry Potter and the Deathly Hallows: Part 1', 2010, ''), (49051, '호빗: 뜻밖의 여정', 'The Hobbit: An Unexpected Journey', 2012, ''), (57158, '호빗: 스마우그의 폐허', 'The Hobbit: The Desolation of Smaug', 2013, ''), (127585, '엑스맨: 데이즈 오브 퓨처 패스트', 'X-Men: Days of Future Past', 2014, ''), (122917, '호빗: 다섯 군대 전투', 'The Hobbit: The Battle of the Five Armies', 2014, ''), (209112, '배트맨 대 슈퍼맨: 저스티스의 시작', 'Batman v Superman: Dawn of Justice', 2016, ''), (271110, '캡틴 아메리카: 시빌 워', 'Captain America: Civil War', 2016, ''), (337339, '분노의 질주: 더 익스트림', 'The Fate of the Furious', 2017, ''), (348350, '한 솔로: 스타워즈 스토리', 'Solo: A Star Wars Story', 2018, ''), (370172, '007 노 타임 투 다이', 'No Time to Die', 2021, ''), (616037, '토르: 러브 앤 썬더', 'Thor: Love and Thunder', 2022, ''), (505642, '블랙 팬서: 와칸다 포에버', 'Black Panther: Wakanda Forever', 2022, ''), (447365, '가디언즈 오브 갤럭시 Vol. 3', 'Guardians of the Galaxy Vol. 3', 2023, ''), (845781, '레드 원', 'Red One', 2024, ''), (559, '스파이더맨 3', 'Spider-Man 3', 2007, ''), (38757, '라푼젤', 'Tangled', 2010, ''), (420818, '라이온 킹', 'The Lion King', 2019, ''), (49529, '존 카터: 바숨 전쟁의 서막', 'John Carter', 2012, ''), (447273, '백설공주', 'Snow White', 2025, ''), (609681, '더 마블스', 'The Marvels', 2023, ''), (335977, '인디아나 존스: 운명의 다이얼', 'Indiana Jones and the Dial of Destiny', 2023, ''), (453395, '닥터 스트레인지: 대혼돈의 멀티버스', 'Doctor Strange in the Multiverse of Madness', 2022, ''), (447277, '인어공주', 'The Little Mermaid', 2023, ''), (285, '캐리비안의 해적: 세상의 끝에서', "Pirates of the Caribbean: At World's End", 2007, ''), (141052, '저스티스 리그', 'Justice League', 2017, ''), (181808, '스타워즈 에피소드 8: 라스트 제다이', 'Star Wars: The Last Jedi', 2017, ''), (299536, '어벤져스: 인피니티 워', 'Avengers: Infinity War', 2018, ''), (911430, 'F1 더 무비', 'F1', 2025, ''), (558449, '글래디에이터 II', 'Gladiator II', 2024, ''), (777443, '일렉트릭 스테이트', 'The Electric State', 2025, ''), (385687, '분노의 질주: 라이드 오어 다이', 'Fast X', 2023, ''), (83533, '아바타: 불과 재', 'Avatar: Fire and Ash', 2025, ''), (1865, '캐리비안의 해적: 낯선 조류', 'Pirates of the Caribbean: On Stranger Tides', 2011, ''), (575265, '미션 임파서블: 파이널 레코닝', 'Mission: Impossible - The Final Reckoning', 2025, ''), (76600, '아바타: 물의 길', 'Avatar: The Way of Water', 2022, ''), (181812, '스타워즈 에피소드 9: 라이즈 오브 스카이워커', 'Star Wars: The Rise of Skywalker', 2019, ''), (507086, '쥬라기 월드: 도미니언', 'Jurassic World Dominion', 2022, '')]

_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/131.0.0.0 Safari/537.36"
)
_RT_HEADERS = {
    "User-Agent": _UA,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
    "Referer": "https://www.rottentomatoes.com/",
}
_IMDB_HEADERS = {
    "User-Agent": _UA,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
}
_IMDB_GQL_HEADERS = {
    "User-Agent": _UA,
    "Accept": "application/json",
    "Content-Type": "application/json",
    "Origin": "https://www.imdb.com",
    "Referer": "https://www.imdb.com/",
    "x-imdb-client-name": "imdb-web-next",
}
_MC_HEADERS = {
    "User-Agent": _UA,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
    "Referer": "https://www.metacritic.com/",
}
_WIKIMEDIA_HEADERS = {
    "User-Agent": "FILM-ARCHIVE/1.0 (https://filmicarchive-server.onrender.com; cinema-critics-bridge)",
    "Accept": "application/json",
}

# v404: 3단계 완전 분리 스레드 풀 (재귀 제출 데드락 0% 원천 차단!)
#   _BG_POOL    : 백그라운드 종료 코디네이터 전용
#   _API_POOL   : 최상위 소스 조회(TMDB·MDBList·RapidAPI·OMDb·GQL·Wikidata·Wikipedia·RT·MC) 전용
#   _PROBE_POOL : _fetch_rt_direct / _fetch_meta_direct 내부 말단 HTTP 프로브 전용 (절대 타 풀에 재제출 안 함)
_BG_POOL    = concurrent.futures.ThreadPoolExecutor(max_workers=4,  thread_name_prefix="crit-bg")
_API_POOL   = concurrent.futures.ThreadPoolExecutor(max_workers=12, thread_name_prefix="crit-api")
_PROBE_POOL = concurrent.futures.ThreadPoolExecutor(max_workers=16, thread_name_prefix="crit-probe")
_POOL = _API_POOL

_CACHE = {}           # cache_key -> (expires_at, data_dict)
_CACHE_LOCK = threading.Lock()
_CACHE_MAX = 4000

_SNAP_VER = 0
_SNAP_CACHE = (None, None, None, None)  # (ver, etag, json_bytes, gz_bytes)
_SNAP_LOCK = threading.Lock()

_INFLIGHT = {}        # key -> threading.Event
_INFLIGHT_LOCK = threading.Lock()

_RT_BG_EVENTS = {}    # ckey -> threading.Event
_RT_BG_LOCK = threading.Lock()

_LAST_USER_REQ = 0.0  # 유휴 시더 양보용 타임스탬프

_DB_READY = False
_DB_READY_LOCK = threading.Lock()

# 외부 소스 서킷 브레이커
_OMDB_DEAD = {}
_OMDB_DEAD_LOCK = threading.Lock()
_MDBLIST_DEAD_UNTIL = 0.0
_MDBLIST_FAIL_STREAK = 0
_MDBLIST_REMAINING = None   # X-RateLimit-Remaining 헤더 추적 (시더 쿼터 보호)
_RAPID_DEAD_UNTIL = 0.0
_RAPID_FAIL_STREAK = 0
_GQL_DEAD_UNTIL = 0.0
_GQL_FAIL_STREAK = 0
_MC_DEAD_UNTIL = 0.0
_MC_FAIL_STREAK = 0
_CB_LOCK = threading.Lock()

# ── Layer 0: IMDb 공식 공개 평점 데이터셋 (컴팩트 RAM 배열: ~1.6MB, 0.002ms 조회) ──
_IMDB_DS_LOCK = threading.Lock()
_IMDB_DS_IDS = array.array("I")
_IMDB_DS_VALS = array.array("B")
_IMDB_DS_LOADED_AT = 0.0
_IMDB_DS_LOADING = False
_IMDB_DS_ERR = ""

_SESSION = requests.Session()
_ADAPTER = HTTPAdapter(pool_connections=36, pool_maxsize=36, max_retries=0)
_SESSION.mount("https://", _ADAPTER)
_SESSION.mount("http://", _ADAPTER)


def _db_conn():
    fn = getattr(db, "pooled_connect", None)
    return fn() if callable(fn) else db.connect()


def _bump_snap_ver():
    global _SNAP_VER
    with _SNAP_LOCK:
        _SNAP_VER += 1


def _is_mdblist_dead():
    if not DEFAULT_MDBLIST_KEY:
        return True
    with _CB_LOCK:
        return time.time() < _MDBLIST_DEAD_UNTIL


def _mdblist_report(ok, hard_block=False, remaining=None):
    global _MDBLIST_DEAD_UNTIL, _MDBLIST_FAIL_STREAK, _MDBLIST_REMAINING
    with _CB_LOCK:
        if remaining is not None:
            _MDBLIST_REMAINING = remaining
        if ok:
            _MDBLIST_FAIL_STREAK = 0
            _MDBLIST_DEAD_UNTIL = 0.0
        else:
            _MDBLIST_FAIL_STREAK += (4 if hard_block else 1)
            if _MDBLIST_FAIL_STREAK >= 4:
                _MDBLIST_DEAD_UNTIL = time.time() + (1800 if hard_block else 300)
                _MDBLIST_FAIL_STREAK = 0


def _is_rapid_dead():
    if not DEFAULT_RAPIDAPI_KEY or not DEFAULT_RAPIDAPI_HOST:
        return True
    with _CB_LOCK:
        return time.time() < _RAPID_DEAD_UNTIL


def _rapid_report(ok, hard_block=False):
    global _RAPID_DEAD_UNTIL, _RAPID_FAIL_STREAK
    with _CB_LOCK:
        if ok:
            _RAPID_FAIL_STREAK = 0
            _RAPID_DEAD_UNTIL = 0.0
        else:
            _RAPID_FAIL_STREAK += (4 if hard_block else 1)
            if _RAPID_FAIL_STREAK >= 4:
                _RAPID_DEAD_UNTIL = time.time() + (1800 if hard_block else 300)
                _RAPID_FAIL_STREAK = 0


def _is_gql_dead():
    with _CB_LOCK:
        return time.time() < _GQL_DEAD_UNTIL


def _gql_report(ok):
    global _GQL_DEAD_UNTIL, _GQL_FAIL_STREAK
    with _CB_LOCK:
        if ok:
            _GQL_FAIL_STREAK = 0
            _GQL_DEAD_UNTIL = 0.0
        else:
            _GQL_FAIL_STREAK += 1
            if _GQL_FAIL_STREAK >= 4:
                _GQL_DEAD_UNTIL = time.time() + 600
                _GQL_FAIL_STREAK = 0


def _is_mc_dead():
    with _CB_LOCK:
        return time.time() < _MC_DEAD_UNTIL


def _mc_report(ok, hard_block=False):
    global _MC_DEAD_UNTIL, _MC_FAIL_STREAK
    with _CB_LOCK:
        if ok:
            _MC_FAIL_STREAK = 0
            _MC_DEAD_UNTIL = 0.0
        else:
            _MC_FAIL_STREAK += (3 if hard_block else 1)
            if _MC_FAIL_STREAK >= 4:
                _MC_DEAD_UNTIL = time.time() + 600
                _MC_FAIL_STREAK = 0


def _imdb_ds_ready():
    with _IMDB_DS_LOCK:
        return len(_IMDB_DS_IDS) > 10000


def _try_load_imdb_bin():
    global _IMDB_DS_IDS, _IMDB_DS_VALS, _IMDB_DS_LOADED_AT
    try:
        st = os.stat(_IMDB_BIN_PATH)
        if time.time() - st.st_mtime > 86400:
            return False
        with open(_IMDB_BIN_PATH, "rb") as f:
            hdr = f.read(8)
            if len(hdr) < 8 or hdr[:4] != b"FADS":
                return False
            cnt = struct.unpack("<I", hdr[4:8])[0]
            if cnt < 10000 or cnt > 5_000_000:
                return False
            ids = array.array("I")
            ids.frombytes(f.read(cnt * 4))
            vals = array.array("B")
            vals.frombytes(f.read(cnt))
        if len(ids) == cnt and len(vals) == cnt:
            with _IMDB_DS_LOCK:
                _IMDB_DS_IDS = ids
                _IMDB_DS_VALS = vals
                _IMDB_DS_LOADED_AT = st.st_mtime
            return True
    except Exception:
        pass
    return False


def _save_imdb_bin(ids, vals):
    try:
        tmp = _IMDB_BIN_PATH + ".tmp"
        with open(tmp, "wb") as f:
            f.write(b"FADS")
            f.write(struct.pack("<I", len(ids)))
            f.write(ids.tobytes())
            f.write(vals.tobytes())
        os.replace(tmp, _IMDB_BIN_PATH)
    except Exception:
        pass


def _parse_imdb_tsv_stream(chunk_iter):
    """v405: gzip 매직바이트(\x1f\x8b) 자동 감지 + 순수 zlib 스트리밍 해제(urllib3 v2/Python 3.12+ 100% 호환)."""
    ids = array.array("I")
    vals = array.array("B")
    prev_id = -1
    sorted_ok = True
    line_no = 0
    decomp = None
    mode_decided = False
    buf = b""

    def _consume_lines(data_bytes):
        nonlocal buf, line_no, prev_id, sorted_ok
        if not data_bytes:
            return
        buf += data_bytes
        parts = buf.split(b"\n")
        buf = parts.pop()
        for raw_line in parts:
            line_no += 1
            if line_no == 1 and raw_line.startswith(b"tconst"):
                continue
            if (line_no & 0x3FFF) == 0:
                time.sleep(0.004)
            t1 = raw_line.find(b"\t")
            if t1 <= 2:
                continue
            t2 = raw_line.find(b"\t", t1 + 1)
            if t2 <= t1 + 1:
                continue
            votes_b = raw_line[t2 + 1 :].strip()
            if len(votes_b) < 2:
                continue
            try:
                if int(votes_b) < 20:
                    continue
                if not raw_line.startswith(b"tt"):
                    continue
                tid_num = int(raw_line[2:t1])
                rb = raw_line[t1 + 1 : t2]
                dot = rb.find(b".")
                if dot > 0:
                    r10 = int(rb[:dot]) * 10 + int(rb[dot + 1 : dot + 2])
                else:
                    r10 = int(rb) * 10
                if r10 < 10 or r10 > 100 or tid_num <= 0 or tid_num > 0xFFFFFFFF:
                    continue
            except Exception:
                continue
            if tid_num < prev_id:
                sorted_ok = False
            prev_id = tid_num
            ids.append(tid_num)
            vals.append(r10)

    for chunk in chunk_iter:
        if not chunk:
            continue
        if not mode_decided:
            mode_decided = True
            if len(chunk) >= 2 and chunk[0] == 0x1F and chunk[1] == 0x8B:
                decomp = zlib.decompressobj(16 + zlib.MAX_WBITS)
        if decomp is not None:
            _consume_lines(decomp.decompress(chunk))
        else:
            _consume_lines(chunk)
    if decomp is not None:
        _consume_lines(decomp.flush())
    if buf:
        _consume_lines(b"\n")
    if not sorted_ok and ids:
        pairs = sorted(zip(ids, vals), key=lambda x: x[0])
        ids = array.array("I", (p[0] for p in pairs))
        vals = array.array("B", (p[1] for p in pairs))
    return ids, vals


def _load_imdb_dataset_sync():
    global _IMDB_DS_IDS, _IMDB_DS_VALS, _IMDB_DS_LOADED_AT, _IMDB_DS_LOADING, _IMDB_DS_ERR
    with _IMDB_DS_LOCK:
        if _IMDB_DS_LOADING:
            return
        _IMDB_DS_LOADING = True
    try:
        if _try_load_imdb_bin():
            _IMDB_DS_ERR = ""
            return
        last_err = ""
        for attempt in range(2):
            try:
                r = _SESSION.get(
                    "https://datasets.imdbws.com/title.ratings.tsv.gz",
                    headers={"User-Agent": _UA, "Accept-Encoding": "identity"},
                    stream=True,
                    timeout=(10.0, 90.0),
                )
                if not r.ok:
                    last_err = f"http_{r.status_code}"
                    r.close()
                    time.sleep(1.5)
                    continue
                try:
                    ids, vals = _parse_imdb_tsv_stream(r.iter_content(chunk_size=65536))
                finally:
                    r.close()
                if not ids:
                    last_err = "empty_parsed_ids"
                    time.sleep(1.5)
                    continue
                with _IMDB_DS_LOCK:
                    _IMDB_DS_IDS = ids
                    _IMDB_DS_VALS = vals
                    _IMDB_DS_LOADED_AT = time.time()
                    _IMDB_DS_ERR = ""
                _save_imdb_bin(ids, vals)
                print(f"[critics] IMDb dataset loaded: {len(ids):,} titles", flush=True)
                return
            except Exception as e:
                last_err = f"{type(e).__name__}: {str(e)[:120]}"
                print(f"[critics] IMDb dataset attempt {attempt + 1}/2 failed: {last_err}", flush=True)
                time.sleep(1.5)
        with _IMDB_DS_LOCK:
            _IMDB_DS_ERR = last_err or "unknown_ds_error"
    finally:
        with _IMDB_DS_LOCK:
            _IMDB_DS_LOADING = False


def _imdb_dataset_rating(imdb_id):
    if not imdb_id:
        return None
    s = str(imdb_id).strip()
    if not s.startswith("tt") or not s[2:].isdigit():
        return None
    num = int(s[2:])
    with _IMDB_DS_LOCK:
        ids = _IMDB_DS_IDS
        vals = _IMDB_DS_VALS
    if not ids:
        return None
    idx = bisect.bisect_left(ids, num)
    if idx < len(ids) and ids[idx] == num:
        return round(vals[idx] / 10.0, 1)
    return None


def _hydrate_imdb_from_ds(out):
    if not isinstance(out, dict):
        return out
    if out.get("imdb") is None and out.get("imdbId"):
        ds_val = _imdb_dataset_rating(out["imdbId"])
        if ds_val is not None:
            out["imdb"] = ds_val
    return out


def _is_omdb_dead(omdb_key):
    if not omdb_key:
        return True
    now = time.time()
    with _OMDB_DEAD_LOCK:
        until = _OMDB_DEAD.get(omdb_key, 0.0)
        if until > now:
            return True
    return False


def _mark_omdb_dead(omdb_key, seconds=1800):
    if not omdb_key:
        return
    with _OMDB_DEAD_LOCK:
        _OMDB_DEAD[omdb_key] = time.time() + seconds


def _ensure_critics_table():
    global _DB_READY
    if _DB_READY:
        return True
    if not os.environ.get("DATABASE_URL"):
        return False
    with _DB_READY_LOCK:
        if _DB_READY:
            return True
        try:
            with _db_conn() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        CREATE TABLE IF NOT EXISTS critics_cache (
                          cache_key  TEXT PRIMARY KEY,
                          payload    JSONB NOT NULL,
                          updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                          expires_at TIMESTAMPTZ NOT NULL
                        )
                        """
                    )
                conn.commit()
            _DB_READY = True
            return True
        except Exception:
            return False


def _ram_get(key):
    now = time.time()
    with _CACHE_LOCK:
        hit = _CACHE.get(key)
        if not hit:
            return None
        exp, data = hit
        if now > exp:
            _CACHE.pop(key, None)
            return None
        return _hydrate_imdb_from_ds(dict(data))


def _ram_set(key, data, ttl, bump_snap=False):
    now = time.time()
    with _CACHE_LOCK:
        if len(_CACHE) >= _CACHE_MAX:
            expired = [k for k, (e, _) in _CACHE.items() if now > e]
            for k in expired:
                _CACHE.pop(k, None)
            if len(_CACHE) >= _CACHE_MAX:
                for k in list(_CACHE.keys())[:400]:
                    _CACHE.pop(k, None)
        _CACHE[key] = (now + ttl, dict(data))
    if bump_snap:
        _bump_snap_ver()


def _db_get_many(keys):
    if not keys or not _ensure_critics_table():
        return {}
    try:
        with _db_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT cache_key, payload FROM critics_cache WHERE cache_key = ANY(%s) AND expires_at > now()",
                    (list(keys),),
                )
                rows = cur.fetchall()
        out = {}
        for k, val in rows:
            if isinstance(val, str):
                try:
                    val = json.loads(val)
                except Exception:
                    continue
            if isinstance(val, dict):
                out[k] = _hydrate_imdb_from_ds(dict(val))
        return out
    except Exception:
        return {}


def _db_set_one(key, data, ttl_sec):
    if not _ensure_critics_table():
        return
    try:
        exp = datetime.now(timezone.utc) + timedelta(seconds=int(ttl_sec))
        raw = json.dumps(data, ensure_ascii=False)
        with _db_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO critics_cache (cache_key, payload, updated_at, expires_at)
                    VALUES (%s, %s::jsonb, now(), %s)
                    ON CONFLICT (cache_key) DO UPDATE
                    SET payload = EXCLUDED.payload,
                        updated_at = now(),
                        expires_at = EXCLUDED.expires_at
                    """,
                    (key, raw, exp),
                )
            conn.commit()
    except Exception:
        pass


def _preload_db_cache_to_ram():
    """서버 기동 시 DB에 저장된 전체 평론 캐시(최대 3,000편)를 단 1회 쿼리로 RAM에 적재합니다."""
    if not _ensure_critics_table():
        return 0
    loaded = 0
    try:
        with _db_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT cache_key, payload
                    FROM critics_cache
                    WHERE expires_at > now()
                    ORDER BY updated_at DESC
                    LIMIT 3000
                    """
                )
                rows = cur.fetchall()
        now = time.time()
        with _CACHE_LOCK:
            for k, val in rows:
                if isinstance(val, str):
                    try:
                        val = json.loads(val)
                    except Exception:
                        continue
                if not isinstance(val, dict):
                    continue
                if val.get("imdb") is None and val.get("meta") is None and val.get("rt") is None:
                    continue
                val = _hydrate_imdb_from_ds(dict(val))
                nk = k if k.startswith(f"{_CACHE_VER}:") else (f"{_CACHE_VER}:{k}" if k.startswith("t:") else k)
                if nk not in _CACHE or k.startswith(f"{_CACHE_VER}:"):
                    _CACHE[nk] = (now + 86400, val)
                    loaded += 1
        if loaded:
            _bump_snap_ver()
    except Exception:
        pass
    return loaded


def _cache_get_any(primary_key, legacy_key=None):
    hit = _ram_get(primary_key)
    if hit is not None:
        return hit
    keys = [primary_key]
    if legacy_key and legacy_key != primary_key:
        keys.append(legacy_key)
    db_hits = _db_get_many(keys)
    found = db_hits.get(primary_key)
    if found is None and legacy_key:
        leg = db_hits.get(legacy_key)
        if leg is not None and (leg.get("imdb") is not None or leg.get("meta") is not None or leg.get("rt") is not None):
            found = leg
    if found is not None:
        _ram_set(primary_key, found, 86400, bump_snap=True)
        return found
    return None


def _cache_set(key, data, ram_ttl, db_ttl=None):
    has_score = any(data.get(k) is not None for k in ("imdb", "meta", "rt"))
    _ram_set(key, data, ram_ttl, bump_snap=has_score)
    if db_ttl is None:
        db_ttl = ram_ttl
    if db_ttl >= 600:
        _POOL.submit(_db_set_one, key, dict(data), db_ttl)


def _norm_title(s):
    if not s:
        return ""
    s = unicodedata.normalize("NFKD", str(s))
    s = "".join(ch for ch in s if not unicodedata.combining(ch))
    s = s.lower().replace("&", " and ")
    return re.sub(r"[^a-z0-9]+", "", s)


def _slugify(title):
    if not title:
        return ""
    s = unicodedata.normalize("NFKD", str(title))
    s = "".join(ch for ch in s if not unicodedata.combining(ch))
    s = s.lower().replace("&", " and ").replace("'", "").replace("’", "")
    return re.sub(r"[^a-z0-9]+", "_", s).strip("_")


def _mc_slugify(title):
    if not title:
        return ""
    s = unicodedata.normalize("NFKD", str(title))
    s = "".join(ch for ch in s if not unicodedata.combining(ch))
    s = s.lower().replace("&", " and ").replace("'", "").replace("’", "")
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")


def _safe_int(val, lo=0, hi=100):
    if val is None:
        return None
    m = re.search(r"(\d{1,3})", str(val))
    if not m:
        return None
    n = int(m.group(1))
    return n if lo <= n <= hi else None


def _safe_float(val, lo=0.0, hi=10.0):
    if val is None:
        return None
    m = re.search(r"(\d+(?:\.\d+)?)", str(val))
    if not m:
        return None
    f = float(m.group(1))
    return round(f, 1) if lo <= f <= hi else None


def _fetch_tmdb_en(tmdb_id, tmdb_key, timeout=2.6):
    if not tmdb_id or not tmdb_key:
        return {}
    url = "https://api.themoviedb.org/3/movie/%s" % tmdb_id
    params = {"language": "en-US", "append_to_response": "external_ids"}
    headers = {"User-Agent": _UA}
    if len(tmdb_key) > 80 or tmdb_key.startswith("eyJ"):
        headers["Authorization"] = "Bearer " + tmdb_key
    else:
        params["api_key"] = tmdb_key
    try:
        r = _SESSION.get(url, params=params, headers=headers, timeout=timeout)
        if not r.ok:
            return {}
        d = r.json()
        ext = d.get("external_ids") or {}
        return {
            "imdb_id": d.get("imdb_id") or ext.get("imdb_id") or "",
            "en_title": (d.get("title") or "").strip(),
            "orig_title": (d.get("original_title") or "").strip(),
            "year": str(d.get("release_date") or "")[:4],
        }
    except Exception:
        return {}


def _fetch_imdb_graphql(imdb_id, timeout=1.8):
    if not imdb_id or not re.match(r"^tt\d+$", str(imdb_id)) or _is_gql_dead():
        return {}
    payload = {
        "query": "query($id:ID!){title(id:$id){ratingsSummary{aggregateRating}metacritic{metascore{score}}}}",
        "variables": {"id": str(imdb_id)},
    }
    try:
        r = _SESSION.post("https://caching.graphql.imdb.com/", json=payload, headers=_IMDB_GQL_HEADERS, timeout=timeout)
        if not r.ok:
            _gql_report(False)
            return {}
        d = r.json()
        t = (d.get("data") or {}).get("title") or {}
        if not t:
            _gql_report(False)
            return {}
        _gql_report(True)
        rs = t.get("ratingsSummary") or {}
        mc = (t.get("metacritic") or {}).get("metascore") or {}
        imdb = _safe_float(rs.get("aggregateRating"))
        meta = _safe_int(mc.get("score"))
        out = {}
        if imdb is not None:
            out["imdb"] = imdb
        if meta is not None:
            out["meta"] = meta
        return out
    except Exception:
        _gql_report(False)
        return {}


def _parse_mdblist_item(d):
    """MDBList v2/v1 응답 객체에서 IMDb · 메타크리틱 · 로튼토마토(평론/관객) · IMDb ID를 추출합니다."""
    if not isinstance(d, dict):
        return {}
    if d.get("response") is False or d.get("error"):
        return {}
    ids_obj = d.get("ids") if isinstance(d.get("ids"), dict) else {}
    iid = str(d.get("imdbid") or ids_obj.get("imdb") or "").strip()
    if iid and not re.match(r"^tt\d+$", iid):
        iid = ""
    tid = d.get("tmdbid") or ids_obj.get("tmdb") or d.get("tmdb_id") or 0
    try:
        tid = int(tid) if tid else 0
    except Exception:
        tid = 0

    imdb = None
    meta = None
    rt = None
    rt_aud = None
    rt_url = ""

    ratings = d.get("ratings")
    if isinstance(ratings, list):
        for r in ratings:
            if not isinstance(r, dict):
                continue
            src = str(r.get("source") or "").strip().lower().replace(" ", "").replace("_", "")
            raw_v = r.get("value")
            raw_s = r.get("score")
            if src == "imdb":
                v = _safe_float(raw_v)
                if v is None and raw_s is not None:
                    sv = _safe_float(raw_s, 0.0, 100.0)
                    if sv is not None:
                        v = round(sv / 10.0, 1) if sv > 10.0 else sv
                if v is not None and v > 0:
                    imdb = v
            elif src in ("metacritic", "metascore"):
                v = _safe_int(raw_v if raw_v is not None else raw_s)
                if v is not None and v > 0:
                    meta = v
            elif src in ("tomatoes", "rottentomatoes", "tomatometer"):
                v = _safe_int(raw_v if raw_v is not None else raw_s)
                if v is not None and v > 0:
                    rt = v
                u = str(r.get("url") or "").strip()
                if u.startswith("http"):
                    rt_url = u
                elif u.startswith("/m/"):
                    rt_url = "https://www.rottentomatoes.com" + u
            elif src in ("popcorn", "tomatoesaudience", "rottentomatoesaudience", "audience"):
                v = _safe_int(raw_v if raw_v is not None else raw_s)
                if v is not None and v > 0:
                    rt_aud = v

    if imdb is None and d.get("imdb_rating") is not None:
        imdb = _safe_float(d.get("imdb_rating"))
    if meta is None and d.get("metascore") is not None:
        meta = _safe_int(d.get("metascore"))

    if not rt_url:
        tu = str(d.get("tomatoes_url") or d.get("rt_url") or "").strip()
        if tu.startswith("http"):
            rt_url = tu

    yr = str(d.get("year") or "")[:4]
    en_t = str(d.get("title") or "").strip()
    if imdb is None and meta is None and rt is None and rt_aud is None and not iid:
        return {}
    return {
        "tmdb_id": tid,
        "imdb_id": iid,
        "en_title": en_t,
        "year": yr if yr.isdigit() else "",
        "imdb": imdb,
        "meta": meta,
        "rt": rt,
        "rt_audience": rt_aud,
        "rt_url": rt_url,
    }


def _read_rem_header(resp):
    for hk in ("X-RateLimit-Remaining", "x-ratelimit-remaining", "X-Rate-Limit-Remaining"):
        v = resp.headers.get(hk)
        if v is not None and str(v).strip().isdigit():
            return int(str(v).strip())
    return None


def _fetch_mdblist(tmdb_id="", imdb_id="", timeout=1.35, allow_v1=False):
    """MDBList 공식 API 초고속 단일 조회 (TMDB ID 직통 지원 -> IMDb·메타·로튼 1회 JSON 완성)."""
    key = DEFAULT_MDBLIST_KEY
    if not key or _is_mdblist_dead():
        return {}
    urls = []
    if tmdb_id and str(tmdb_id).isdigit():
        urls.append(f"https://api.mdblist.com/tmdb/movie/{tmdb_id}")
    if imdb_id and re.match(r"^tt\d+$", str(imdb_id)):
        urls.append(f"https://api.mdblist.com/imdb/{imdb_id}")
    if not urls:
        return {}

    headers = {"User-Agent": _UA, "Accept": "application/json"}
    for u in urls[:2]:
        try:
            r = _SESSION.get(u, params={"apikey": key}, headers=headers, timeout=timeout)
            rem = _read_rem_header(r)
            if r.status_code in (401, 403, 429):
                _mdblist_report(False, hard_block=True, remaining=rem)
                return {}
            if r.status_code == 404:
                _mdblist_report(True, remaining=rem)
                continue
            if not r.ok:
                _mdblist_report(False, remaining=rem)
                continue
            d = r.json()
            if isinstance(d, dict) and (d.get("error") and "limit" in str(d.get("error")).lower()):
                _mdblist_report(False, hard_block=True, remaining=0)
                return {}
            _mdblist_report(True, remaining=rem)
            parsed = _parse_mdblist_item(d)
            if parsed:
                return parsed
        except Exception:
            _mdblist_report(False)
            continue

    if not allow_v1:
        return {}
    # v2에서 실패했고 imdb_id가 있다면 v1 엔드포인트 1회 폴백
    try:
        p = {"apikey": key}
        if tmdb_id and str(tmdb_id).isdigit():
            p["tm"] = str(tmdb_id)
            p["m"] = "movie"
        elif imdb_id and re.match(r"^tt\d+$", str(imdb_id)):
            p["i"] = str(imdb_id)
        else:
            return {}
        r2 = _SESSION.get("https://mdblist.com/api/", params=p, headers=headers, timeout=timeout)
        rem2 = _read_rem_header(r2)
        if r2.status_code in (401, 403, 429):
            _mdblist_report(False, hard_block=True, remaining=rem2)
            return {}
        if r2.ok:
            _mdblist_report(True, remaining=rem2)
            return _parse_mdblist_item(r2.json())
    except Exception:
        pass
    return {}


def _fetch_mdblist_batch(tmdb_ids, timeout=4.0):
    """MDBList 배치 POST 엔드포인트로 최대 25~50편의 IMDb·메타·로튼 점수를 1회 요청으로 일괄 조회합니다."""
    key = DEFAULT_MDBLIST_KEY
    if not key or _is_mdblist_dead() or not tmdb_ids:
        return {}
    clean_ids = []
    for x in tmdb_ids:
        s = str(x).strip()
        if s.isdigit():
            clean_ids.append(int(s))
    if not clean_ids:
        return {}
    try:
        r = _SESSION.post(
            "https://api.mdblist.com/tmdb/movie",
            params={"apikey": key},
            json={"ids": clean_ids[:50]},
            headers={"User-Agent": _UA, "Accept": "application/json", "Content-Type": "application/json"},
            timeout=timeout,
        )
        rem = _read_rem_header(r)
        if r.status_code in (401, 403, 429):
            _mdblist_report(False, hard_block=True, remaining=rem)
            return {}
        if not r.ok:
            _mdblist_report(False, remaining=rem)
            return {}
        _mdblist_report(True, remaining=rem)
        data = r.json()
        rows = data if isinstance(data, list) else (data.get("results") or data.get("items") or []) if isinstance(data, dict) else []
        out = {}
        for row in rows:
            parsed = _parse_mdblist_item(row)
            tid = parsed.get("tmdb_id")
            if tid:
                out[str(tid)] = parsed
        return out
    except Exception:
        _mdblist_report(False)
        return {}


def _parse_rapidapi_ratings(d):
    """RapidAPI (movies-ratings2.p.rapidapi.com 등) 다양한 JSON 스키마에서 IMDb·메타·로튼 점수를 안전하게 추출합니다."""
    if not isinstance(d, dict):
        return {}
    # 중첩 컨테이너 풀기
    root = d
    for k in ("data", "result", "movie"):
        if isinstance(root.get(k), dict):
            root = root[k]
            break

    imdb = None
    meta = None
    rt = None
    rt_aud = None
    rt_url = ""

    def _extract_num_from(obj, keys, is_float=False):
        if isinstance(obj, (int, float, str)):
            return _safe_float(obj) if is_float else _safe_int(obj)
        if isinstance(obj, dict):
            for kk in keys:
                if obj.get(kk) is not None:
                    v = _safe_float(obj.get(kk)) if is_float else _safe_int(obj.get(kk))
                    if v is not None:
                        return v
        return None

    # 1) ratings 가 리스트인 경우 ([{"source": "IMDb", "value": ...}, ...])
    rat_node = root.get("ratings") if root.get("ratings") is not None else root.get("scores")
    if isinstance(rat_node, list):
        for r in rat_node:
            if not isinstance(r, dict):
                continue
            src = str(r.get("source") or r.get("name") or r.get("provider") or "").lower().replace(" ", "").replace("_", "")
            val = r.get("value") if r.get("value") is not None else (r.get("rating") if r.get("rating") is not None else r.get("score"))
            if "imdb" in src and imdb is None:
                imdb = _safe_float(val)
            elif "meta" in src and meta is None:
                meta = _safe_int(val)
            elif ("audience" in src or "popcorn" in src) and rt_aud is None:
                rt_aud = _safe_int(val)
            elif ("rotten" in src or "tomato" in src) and rt is None:
                rt = _safe_int(val)
                u = str(r.get("url") or "").strip()
                if u.startswith("http"):
                    rt_url = u

    # 2) ratings 가 딕셔너리인 경우 ({"imdb": {...}, "metacritic": {...}, "rotten_tomatoes": {...}})
    containers = [root]
    if isinstance(rat_node, dict):
        containers.insert(0, rat_node)

    for c in containers:
        if not isinstance(c, dict):
            continue
        if imdb is None:
            for k in ("imdb", "IMDb", "imdbRating", "imdb_rating", "imdb_score"):
                if c.get(k) is not None:
                    v = _extract_num_from(c[k], ("rating", "score", "value", "imdb_rating", "average"), is_float=True)
                    if v is not None and v > 0:
                        imdb = v
                        break
        if meta is None:
            for k in ("metacritic", "Metacritic", "metascore", "Metascore", "metacritic_score"):
                if c.get(k) is not None:
                    v = _extract_num_from(c[k], ("metascore", "score", "rating", "value", "critic_score", "critics"), is_float=False)
                    if v is not None and v > 0:
                        meta = v
                        break
        if rt is None:
            for k in ("rotten_tomatoes", "rottenTomatoes", "rottentomatoes", "tomatoes", "tomatometer", "rt", "rt_score"):
                if c.get(k) is not None:
                    node = c[k]
                    v = _extract_num_from(node, ("tomatometer", "critic_score", "critics_score", "critics", "score", "rating", "value", "meter"), is_float=False)
                    if v is not None and v > 0:
                        rt = v
                    if isinstance(node, dict):
                        if rt_aud is None:
                            av = _extract_num_from(node, ("audience_score", "audience", "popcornmeter", "user_score", "users"), is_float=False)
                            if av is not None and av > 0:
                                rt_aud = av
                        u = str(node.get("url") or "").strip()
                        if u.startswith("http") and not rt_url:
                            rt_url = u
                    if rt is not None:
                        break
        if rt_aud is None:
            for k in ("rotten_tomatoes_audience", "rt_audience", "tomatoUserMeter", "popcornmeter", "audience_score"):
                if c.get(k) is not None:
                    av = _extract_num_from(c[k], ("score", "rating", "value"), is_float=False)
                    if av is not None and av > 0:
                        rt_aud = av
                        break

    out = {}
    if imdb is not None:
        out["imdb"] = imdb
    if meta is not None:
        out["meta"] = meta
    if rt is not None:
        out["rt"] = rt
    if rt_aud is not None:
        out["rt_audience"] = rt_aud
    if rt_url:
        out["rt_url"] = rt_url
    return out


def _fetch_rapidapi_ratings(imdb_id, timeout=2.0):
    """RapidAPI (movies-ratings2.p.rapidapi.com) 고속 평점 조회 (IMDb ID 기반)."""
    if not imdb_id or not re.match(r"^tt\d+$", str(imdb_id)) or _is_rapid_dead():
        return {}
    headers = {
        "x-rapidapi-key": DEFAULT_RAPIDAPI_KEY,
        "x-rapidapi-host": DEFAULT_RAPIDAPI_HOST,
        "User-Agent": _UA,
        "Accept": "application/json",
    }
    try:
        r = _SESSION.get(
            f"https://{DEFAULT_RAPIDAPI_HOST}/ratings",
            params={"id": str(imdb_id)},
            headers=headers,
            timeout=timeout,
        )
        if r.status_code in (401, 403, 429):
            _rapid_report(False, hard_block=True)
            return {}
        if r.status_code == 404:
            _rapid_report(True)
            return {}
        if not r.ok:
            _rapid_report(False)
            return {}
        d = r.json()
        _rapid_report(True)
        return _parse_rapidapi_ratings(d)
    except Exception:
        _rapid_report(False)
        return {}


def _fetch_omdb(imdb_id, en_title, year, omdb_key, timeout=2.2):
    if not omdb_key or _is_omdb_dead(omdb_key):
        return {}
    params = {"apikey": omdb_key, "tomatoes": "true"}
    by_title = False
    if imdb_id and re.match(r"^tt\d+$", imdb_id):
        params["i"] = imdb_id
    elif en_title:
        by_title = True
        params["t"] = en_title
        params["type"] = "movie"
        if year and re.match(r"^\d{4}$", str(year)):
            params["y"] = str(year)
    else:
        return {}
    try:
        r = _SESSION.get("https://www.omdbapi.com/", params=params, timeout=timeout)
        if r.status_code in (401, 403, 429):
            _mark_omdb_dead(omdb_key, 1800)
            return {}
        if not r.ok:
            return {}
        d = r.json()
        if not d or d.get("Response") == "False":
            err = str(d.get("Error") or "").lower() if isinstance(d, dict) else ""
            if "limit" in err or "invalid api key" in err:
                _mark_omdb_dead(omdb_key, 1800)
            return {}
        if by_title and str(d.get("Type") or "").lower() not in ("", "movie"):
            return {}
        ratings = d.get("Ratings") or []
        rt_row = next((x for x in ratings if x and x.get("Source") == "Rotten Tomatoes"), None)
        mc_row = next((x for x in ratings if x and x.get("Source") == "Metacritic"), None)
        im_row = next((x for x in ratings if x and x.get("Source") == "Internet Movie Database"), None)

        meta = _safe_int(d.get("Metascore")) if d.get("Metascore") not in (None, "N/A") else None
        if meta is None and mc_row:
            meta = _safe_int(mc_row.get("Value"))

        rt = _safe_int(rt_row.get("Value")) if rt_row else None
        if rt is None and d.get("tomatoMeter") not in (None, "N/A"):
            rt = _safe_int(d.get("tomatoMeter"))

        rt_aud = _safe_int(d.get("tomatoUserMeter")) if d.get("tomatoUserMeter") not in (None, "N/A") else None

        imdb = _safe_float(d.get("imdbRating")) if d.get("imdbRating") not in (None, "N/A") else None
        if imdb is None and im_row:
            imdb = _safe_float(im_row.get("Value"))

        turl = str(d.get("tomatoURL") or "").strip()
        if not turl.startswith("http"):
            turl = ""

        yr_m = re.search(r"(\d{4})", str(d.get("Year") or ""))
        return {
            "imdb_id": d.get("imdbID") or imdb_id or "",
            "en_title": str(d.get("Title") or "").strip(),
            "year": yr_m.group(1) if yr_m else "",
            "imdb": imdb,
            "meta": meta,
            "rt": rt,
            "rt_audience": rt_aud,
            "rt_url": turl,
        }
    except Exception:
        return {}


def _parse_rt_movie_html(page_html, target_year=None, require_year=False):
    if not page_html:
        return None
    # v403: 본편 구조화 메타(JSON-LD Movie · scorecard · metadataProp · <title>)에서만 개봉 연도를 추출해
    #       추천작·리뷰 날짜 혼입으로 동명 타 영화(예: Mirror -> 40% 오매칭)가 통과하는 버그 차단!
    page_years = set()
    ld_rt = None
    for m_ld in re.finditer(
        r'<script[^>]+type=["\']application/ld\+json["\'][^>]*>(.*?)</script>',
        page_html,
        re.S | re.I,
    ):
        try:
            ld = json.loads(m_ld.group(1).strip())
            objs = ld if isinstance(ld, list) else [ld]
            for obj in objs:
                if not isinstance(obj, dict):
                    continue
                if str(obj.get("@type") or "").lower() not in ("movie", "film", "creativework", ""):
                    continue
                for k_yr in ("datePublished", "dateCreated", "releaseYear"):
                    v_yr = obj.get(k_yr)
                    if v_yr:
                        my = re.search(r"\b(19\d\d|20\d\d)\b", str(v_yr))
                        if my:
                            page_years.add(int(my.group(1)))
                ar = obj.get("aggregateRating")
                if ld_rt is None and isinstance(ar, dict) and ar.get("ratingValue") is not None:
                    val = _safe_int(ar.get("ratingValue"))
                    if val is not None:
                        ld_rt = val
        except Exception:
            continue

    for m in re.finditer(r'<rt-text[^>]*slot=["\']metadataProp["\'][^>]*>\s*(\d{4})\s*</rt-text>', page_html, re.I):
        page_years.add(int(m.group(1)))
    m_meta_yr = re.search(r'<meta[^>]+(?:name|property)=["\'](?:og:title|twitter:title)["\'][^>]+content=["\']([^"\']+)["\']', page_html, re.I)
    if m_meta_yr:
        for ym in re.findall(r"\((19\d\d|20\d\d)\)", m_meta_yr.group(1)):
            page_years.add(int(ym))
    if not page_years:
        m_t = re.search(r"<title[^>]*>([^<]+)</title>", page_html, re.I)
        if m_t:
            for ym in re.findall(r"\b(19\d\d|20\d\d)\b", m_t.group(1)):
                page_years.add(int(ym))

    if target_year:
        try:
            ty = int(str(target_year)[:4])
            if page_years:
                if not any(abs(py - ty) <= 2 for py in page_years):
                    return None
            elif require_year:
                return None
        except ValueError:
            pass

    rt = None
    rt_aud = None
    certified = False

    m_sc = re.search(
        r'<script[^>]+id=["\']media-scorecard-json["\'][^>]*>(.*?)</script>',
        page_html,
        re.S | re.I,
    )
    if m_sc:
        try:
            sc = json.loads(m_sc.group(1).strip())
            cs = sc.get("criticsScore") or {}
            aus = sc.get("audienceScore") or {}
            if rt is None:
                rt = _safe_int(cs.get("score") or cs.get("scorePercent"))
            if rt_aud is None:
                rt_aud = _safe_int(aus.get("score") or aus.get("scorePercent"))
            certified = bool(cs.get("certified"))
        except Exception:
            pass

    if rt is None and ld_rt is not None:
        rt = ld_rt

    # v403: 사이드바 추천작 점수를 잘못 긁어오던 `tomatometerscore="..."` 광역 속성 폴백 제거!
    if rt is None:
        for pat in (
            r'<rt-text[^>]*slot=["\']criticsScore["\'][^>]*>\s*(\d{1,3})\s*%',
            r'"criticsScore"\s*:\s*\{[^{}]{0,220}?"score(?:Percent)?"\s*:\s*"?(\d{1,3})"?',
        ):
            m = re.search(pat, page_html, re.I | re.S)
            if m:
                rt = _safe_int(m.group(1))
                if rt is not None:
                    break

    if rt_aud is None:
        for pat in (
            r'<rt-text[^>]*slot=["\']audienceScore["\'][^>]*>\s*(\d{1,3})\s*%',
            r'"audienceScore"\s*:\s*\{[^{}]{0,220}?"score(?:Percent)?"\s*:\s*"?(\d{1,3})"?',
        ):
            m = re.search(pat, page_html, re.I | re.S)
            if m:
                rt_aud = _safe_int(m.group(1))
                if rt_aud is not None:
                    break

    if rt is None and rt_aud is None:
        return None
    return {"rt": rt, "rt_audience": rt_aud, "rt_certified": certified}


def _parse_rt_search_html(search_html, en_title, target_year=None):
    if not search_html:
        return None
    target_norm = _norm_title(en_title)
    target_no_the = target_norm[3:] if target_norm.startswith("the") and len(target_norm) > 5 else target_norm
    ty = int(str(target_year)) if (target_year and re.match(r"^\d{4}$", str(target_year))) else None

    best = None
    best_rank = -999

    for m in re.finditer(r"<search-page-media-row([^>]*)>(.*?)</search-page-media-row>", search_html, re.S | re.I):
        attrs = m.group(1)
        body = m.group(2)
        m_href = re.search(r'href=["\'](https?://www\.rottentomatoes\.com/m/[a-z0-9_\-]+|/m/[a-z0-9_\-]+)["\']', body, re.I)
        if not m_href:
            continue
        href = m_href.group(1)
        if href.startswith("/"):
            href = "https://www.rottentomatoes.com" + href

        m_yr = re.search(r'releaseyear=["\'](\d{4})["\']', attrs, re.I)
        ry = int(m_yr.group(1)) if m_yr else None
        m_sc = re.search(r'tomatometerscore=["\'](\d{1,3})["\']', attrs, re.I)
        sc = _safe_int(m_sc.group(1)) if m_sc else None

        m_name = re.search(r'slot=["\']title["\'][^>]*>(.*?)</a>', body, re.S | re.I)
        if not m_name:
            m_name = re.search(r"<a[^>]+href=[\"'][^\"']*/m/[^\"']+[\"'][^>]*>(.*?)</a>", body, re.S | re.I)
        row_title = _html.unescape(re.sub(r"<[^>]+>", "", m_name.group(1))).strip() if m_name else ""
        row_norm = _norm_title(row_title)
        row_no_the = row_norm[3:] if row_norm.startswith("the") and len(row_norm) > 5 else row_norm

        rank = 0
        if target_norm and row_norm:
            if row_norm == target_norm or (target_no_the and row_no_the == target_no_the):
                rank += 120
            elif (len(target_norm) >= 5 and target_norm in row_norm) or (len(row_norm) >= 5 and row_norm in target_norm):
                rank += 45
            else:
                rank -= 60
        if ty:
            if ry:
                diff = abs(ty - ry)
                if diff == 0:
                    rank += 100
                elif diff == 1:
                    rank += 70
                elif diff == 2:
                    rank += 20
                else:
                    rank -= 160
            else:
                rank -= 50
        if sc is not None:
            rank += 15

        if rank > best_rank:
            best_rank = rank
            best = {"rt": sc, "rt_url": href, "year": ry, "title": row_title}

    if best and best_rank >= 65:
        return best
    return None


def _probe_rt_url(url, year="", require_year=False):
    try:
        r = _SESSION.get(url, headers=_RT_HEADERS, timeout=2.6)
        if not r.ok:
            return None
        parsed = _parse_rt_movie_html(r.text, target_year=year, require_year=require_year)
        if parsed:
            parsed["rt_url"] = url
            return parsed
    except Exception:
        pass
    return None


def _probe_rt_search(en_title, year=""):
    try:
        surl = "https://www.rottentomatoes.com/search?search=" + quote_plus(en_title)
        r = _SESSION.get(surl, headers=_RT_HEADERS, timeout=2.6)
        if not r.ok:
            return None
        hit = _parse_rt_search_html(r.text, en_title, target_year=year)
        if not hit:
            return None
        if hit.get("rt") is not None and (not year or hit.get("year") is not None):
            return {
                "rt": hit["rt"],
                "rt_audience": None,
                "rt_certified": False,
                "rt_url": hit["rt_url"],
            }
        return _probe_rt_url(hit["rt_url"], year=year, require_year=bool(year))
    except Exception:
        return None


def _fetch_rt_direct(en_title, year="", known_url="", orig_title=""):
    if known_url and "rottentomatoes.com/m/" in known_url:
        hit = _probe_rt_url(known_url, year=year, require_year=False)
        if hit:
            return hit, False
    titles = []
    for t in (en_title, orig_title):
        t = str(t or "").strip()
        if t and re.search(r"[A-Za-z]", t) and t not in titles:
            titles.append(t)
    if not titles:
        return {}, False

    has_yr = bool(year and re.match(r"^\d{4}$", str(year)))
    yr_slugs = []
    bare_slugs = []
    for t in titles[:2]:
        bs = _slugify(t)
        if not bs:
            continue
        variants = [bs]
        if bs.startswith("the_") and len(bs) > 5:
            variants.append(bs[4:])
        elif not bs.startswith("the_") and len(bs) <= 18:
            variants.append("the_" + bs)
        for v in variants:
            if has_yr:
                u1 = "https://www.rottentomatoes.com/m/%s_%s" % (v, year)
                if u1 not in yr_slugs:
                    yr_slugs.append(u1)
            u2 = "https://www.rottentomatoes.com/m/%s" % v
            if u2 not in bare_slugs:
                bare_slugs.append(u2)
        if ":" in t:
            hs = _slugify(t.split(":", 1)[0])
            if hs and has_yr:
                u3 = "https://www.rottentomatoes.com/m/%s_%s" % (hs, year)
                if u3 not in yr_slugs:
                    yr_slugs.append(u3)

    # 1순위: 연도 명시 슬러그(mirror_1975, the_mirror_1975) + 검색 + 연도 엄격 검증 bare 슬러그 (전용 _PROBE_POOL)
    tasks = [_PROBE_POOL.submit(_probe_rt_search, titles[0], year)]
    for u in yr_slugs[:2]:
        tasks.append(_PROBE_POOL.submit(_probe_rt_url, u, year, False))
    for u in bare_slugs[:1]:
        tasks.append(_PROBE_POOL.submit(_probe_rt_url, u, year, has_yr))

    deadline = time.time() + 3.0
    pending = set(tasks)
    best = None
    while pending:
        rem = deadline - time.time()
        if rem <= 0:
            break
        done, pending = concurrent.futures.wait(pending, timeout=rem, return_when=concurrent.futures.FIRST_COMPLETED)
        if not done:
            break
        for fut in done:
            try:
                res = fut.result()
            except Exception:
                res = None
            if not res:
                continue
            if res.get("rt") is not None:
                return res, False
            if best is None:
                best = res
    if best:
        return best, bool(pending)
    return {}, bool(pending)


def _parse_imdb_meta_html(page_html):
    if not page_html:
        return {}
    meta = None
    imdb = None

    m_nd = re.search(
        r'<script[^>]+id=["\']__NEXT_DATA__["\'][^>]*>(.*?)</script>',
        page_html,
        re.S | re.I,
    )
    if m_nd:
        raw_nd = m_nd.group(1)
        m_ms = re.search(r'"metascore"\s*:\s*\{[^{}]{0,220}?"score"\s*:\s*(\d{1,3})', raw_nd)
        if m_ms:
            meta = _safe_int(m_ms.group(1))
        if meta is None:
            m_ms2 = re.search(r'"metacritic"\s*:\s*\{[^{}]{0,260}?"score"\s*:\s*(\d{1,3})', raw_nd)
            if m_ms2:
                meta = _safe_int(m_ms2.group(1))
        m_im = re.search(r'"ratingsSummary"\s*:\s*\{[^{}]{0,260}?"aggregateRating"\s*:\s*(\d+(?:\.\d+)?)', raw_nd)
        if m_im:
            imdb = _safe_float(m_im.group(1))

    if meta is None:
        m_fallback = re.search(r'metacritic-score-box[^>]*>\s*(\d{1,3})\s*<', page_html, re.I)
        if m_fallback:
            meta = _safe_int(m_fallback.group(1))

    if imdb is None:
        for m_ld in re.finditer(
            r'<script[^>]+type=["\']application/ld\+json["\'][^>]*>(.*?)</script>',
            page_html,
            re.S | re.I,
        ):
            try:
                ld = json.loads(m_ld.group(1).strip())
                if isinstance(ld, dict):
                    ar = ld.get("aggregateRating") or {}
                    val = _safe_float(ar.get("ratingValue"))
                    if val is not None:
                        imdb = val
                        break
            except Exception:
                continue

    out = {}
    if meta is not None:
        out["meta"] = meta
    if imdb is not None:
        out["imdb"] = imdb
    return out


def _probe_imdb_meta(imdb_id, timeout=2.3):
    if not imdb_id or not re.match(r"^tt\d+$", str(imdb_id)):
        return {}
    try:
        r = _SESSION.get(
            f"https://www.imdb.com/title/{imdb_id}/",
            headers=_IMDB_HEADERS,
            timeout=timeout,
        )
        if not r.ok or r.status_code == 202:
            return {}
        return _parse_imdb_meta_html(r.text)
    except Exception:
        return {}


def _parse_mc_movie_html(page_html, target_year=None):
    if not page_html:
        return None
    page_years = set()
    for m in re.finditer(r'"(?:datePublished|releaseDate|premiereYear)"\s*:\s*"?(19\d\d|20\d\d)', page_html):
        page_years.add(int(m.group(1)))
    if not page_years:
        m_t = re.search(r"<title[^>]*>([^<]+)</title>", page_html, re.I)
        if m_t:
            for ym in re.findall(r"\b(19\d\d|20\d\d)\b", m_t.group(1)):
                page_years.add(int(ym))
    if target_year and page_years:
        try:
            ty = int(str(target_year)[:4])
            if not any(abs(py - ty) <= 2 for py in page_years):
                return None
        except ValueError:
            pass

    meta = None
    for m_ld in re.finditer(
        r'<script[^>]+type=["\']application/ld\+json["\'][^>]*>(.*?)</script>',
        page_html,
        re.S | re.I,
    ):
        try:
            ld = json.loads(m_ld.group(1).strip())
            objs = ld if isinstance(ld, list) else [ld]
            for obj in objs:
                if not isinstance(obj, dict):
                    continue
                if obj.get("@type") and str(obj.get("@type")).lower() not in ("movie", "film", "creativework"):
                    continue
                ar = obj.get("aggregateRating")
                if isinstance(ar, dict) and ar.get("ratingValue") is not None:
                    val = _safe_int(ar.get("ratingValue"))
                    if val is not None and val > 0:
                        meta = val
                        break
            if meta is not None:
                break
        except Exception:
            continue

    if meta is None:
        for pat in (
            r'"criticScoreSummary"\s*:\s*\{[^{}]{0,220}?"score"\s*:\s*(\d{1,3})',
            r'"metascore"\s*:\s*(\d{1,3})',
            r'c-siteReviewScore_background-critic[^>]*>\s*<span[^>]*>\s*(\d{1,3})\s*<',
        ):
            m = re.search(pat, page_html, re.I | re.S)
            if m:
                val = _safe_int(m.group(1))
                if val is not None and val > 0:
                    meta = val
                    break

    return {"meta": meta} if meta is not None else None


def _probe_mc_url(url, year="", timeout=2.0):
    if _is_mc_dead():
        return None
    try:
        r = _SESSION.get(url, headers=_MC_HEADERS, timeout=timeout)
        if r.status_code in (403, 429):
            _mc_report(False, hard_block=True)
            return None
        if not r.ok:
            return None
        _mc_report(True)
        return _parse_mc_movie_html(r.text, target_year=year)
    except Exception:
        _mc_report(False)
        return None


def _probe_mc_search(en_title, year="", timeout=2.0):
    if not en_title or _is_mc_dead():
        return None
    try:
        surl = "https://www.metacritic.com/search/" + quote_plus(en_title) + "/?category=2"
        r = _SESSION.get(surl, headers=_MC_HEADERS, timeout=timeout)
        if r.status_code in (403, 429):
            _mc_report(False, hard_block=True)
            return None
        if not r.ok:
            return None
        _mc_report(True)
        target_norm = _norm_title(en_title)
        ty = int(str(year)[:4]) if (year and re.match(r"^\d{4}", str(year))) else None
        seen = set()
        cands = []
        for m in re.finditer(r'href=["\'](/movie/[a-z0-9\-]+/?)["\']', r.text, re.I):
            path = m.group(1).rstrip("/")
            if path in seen:
                continue
            seen.add(path)
            slug = path.split("/")[-1]
            sn = _norm_title(slug.replace("-", " "))
            rank = 0
            if target_norm and sn:
                if sn == target_norm:
                    rank += 120
                elif target_norm in sn or sn in target_norm:
                    rank += 60
                else:
                    rank -= 20
            if ty and str(ty) in slug:
                rank += 45
            cands.append((rank, "https://www.metacritic.com" + path + "/"))
        cands.sort(key=lambda x: -x[0])
        for _, url in cands[:1]:
            hit = _probe_mc_url(url, year=year, timeout=1.9)
            if hit and hit.get("meta") is not None:
                return hit
    except Exception:
        _mc_report(False)
    return None


def _parse_mc_backend_json(data, target_year=None):
    if not isinstance(data, dict):
        return None
    item = data.get("data", {}).get("item") if isinstance(data.get("data"), dict) else data
    if not isinstance(item, dict):
        return None
    rd = str(item.get("releaseDate") or item.get("premiereYear") or "")
    my = re.search(r"\b(19\d\d|20\d\d)\b", rd)
    if target_year and my:
        try:
            if abs(int(my.group(1)) - int(str(target_year)[:4])) > 2:
                return None
        except ValueError:
            pass
    cs = item.get("criticScoreSummary") if isinstance(item.get("criticScoreSummary"), dict) else {}
    val = _safe_int(cs.get("score"))
    if val is None:
        val = _safe_int(item.get("metascore"))
    if val is not None and val > 0:
        return {"meta": val}
    return None


def _probe_mc_backend(slug, year="", timeout=2.2):
    if not slug or _is_mc_dead():
        return None
    clean_slug = str(slug).strip().strip("/")
    if clean_slug.startswith("movie/"):
        clean_slug = clean_slug[6:]
    if not clean_slug or "/" in clean_slug:
        return None
    try:
        r = _SESSION.get(
            f"https://backend.metacritic.com/composer/metacritic/pages/movies/{clean_slug}/web",
            params={"apiKey": "1MOZgmNFxvmljaQR1X9KAij9Mo4xAY3u"},
            headers={"User-Agent": _UA, "Accept": "application/json", "Origin": "https://www.metacritic.com", "Referer": "https://www.metacritic.com/"},
            timeout=timeout,
        )
        if not r.ok:
            return None
        return _parse_mc_backend_json(r.json(), target_year=year)
    except Exception:
        return None


def _fetch_meta_direct(imdb_id="", en_title="", year="", orig_title="", need_imdb=False, known_mc_slug=""):
    titles = []
    for t in (en_title, orig_title):
        t = str(t or "").strip()
        if t and re.search(r"[A-Za-z]", t) and t not in titles:
            titles.append(t)

    mc_urls = []
    mc_slugs = []
    if known_mc_slug:
        ks = str(known_mc_slug).strip().strip("/")
        if ks.startswith("movie/"):
            ks = ks[6:]
        if ks:
            mc_slugs.append(ks)
            mc_urls.append(f"https://www.metacritic.com/movie/{ks}/")
    if not _is_mc_dead():
        for t in titles[:2]:
            sl = _mc_slugify(t)
            if sl:
                if year and re.match(r"^\d{4}$", str(year)):
                    u_yr = f"https://www.metacritic.com/movie/{sl}-{year}/"
                    if u_yr not in mc_urls:
                        mc_urls.append(u_yr)
                u_base = f"https://www.metacritic.com/movie/{sl}/"
                if u_base not in mc_urls:
                    mc_urls.append(u_base)
            if ":" in t:
                hs = _mc_slugify(t.split(":", 1)[0])
                if hs and year and re.match(r"^\d{4}$", str(year)):
                    u_hd = f"https://www.metacritic.com/movie/{hs}-{year}/"
                    if u_hd not in mc_urls:
                        mc_urls.append(u_hd)

    tasks = []
    if imdb_id and re.match(r"^tt\d+$", str(imdb_id)):
        if not _is_gql_dead():
            tasks.append(_PROBE_POOL.submit(_fetch_imdb_graphql, imdb_id, 2.2))
        tasks.append(_PROBE_POOL.submit(_probe_imdb_meta, imdb_id, 2.5))
    for sl_b in mc_slugs[:1]:
        tasks.append(_PROBE_POOL.submit(_probe_mc_backend, sl_b, year, 2.2))
    if not mc_slugs and titles:
        sl0 = _mc_slugify(titles[0])
        if sl0:
            tasks.append(_PROBE_POOL.submit(_probe_mc_backend, sl0, year, 2.2))
    for u in mc_urls[:2]:
        tasks.append(_PROBE_POOL.submit(_probe_mc_url, u, year, 2.2))
    if titles and not _is_mc_dead():
        tasks.append(_PROBE_POOL.submit(_probe_mc_search, titles[0], year, 2.2))

    if not tasks:
        return {}, False

    deadline = time.time() + 2.8
    pending = set(tasks)
    merged = {}
    while pending:
        rem = deadline - time.time()
        if rem <= 0:
            break
        done, pending = concurrent.futures.wait(pending, timeout=rem, return_when=concurrent.futures.FIRST_COMPLETED)
        if not done:
            break
        for fut in done:
            try:
                res = fut.result()
            except Exception:
                res = None
            if not isinstance(res, dict):
                continue
            if res.get("meta") is not None and merged.get("meta") is None:
                merged["meta"] = res["meta"]
            if res.get("imdb") is not None and merged.get("imdb") is None:
                merged["imdb"] = res["imdb"]
            if merged.get("meta") is not None and (not need_imdb or merged.get("imdb") is not None):
                return merged, False
    return merged, bool(pending)



# ── v404 Layer A: Wikidata SPARQL 브릿지 (Render/클라우드 IP 차단 0% · API 키 불필요!) ──
# imdb_id(P345) 또는 tmdb_id(P4947) 단 1회 조회로 정확한 RT 슬러그(P1258) · MC 슬러그(P1712) ·
# 영문 위키피디아 문서명(enwiki) · 직접 저장된 평점(P444)을 확보합니다.
def _parse_wikidata_sparql(data):
    if not isinstance(data, dict):
        return {}
    bindings = (data.get("results") or {}).get("bindings") or []
    if not bindings:
        return {}
    out = {}
    for row in bindings:
        if not isinstance(row, dict):
            continue
        def _v(k):
            obj = row.get(k)
            return str(obj.get("value") or "").strip() if isinstance(obj, dict) else ""

        iid = _v("imdbId")
        if iid and re.match(r"^tt\d+$", iid) and not out.get("imdb_id"):
            out["imdb_id"] = iid

        rt_id = _v("rtId")
        if rt_id and not out.get("rt_url"):
            rt_clean = rt_id.strip("/")
            if rt_clean.startswith("http"):
                out["rt_url"] = rt_clean
            elif rt_clean.startswith("m/"):
                out["rt_url"] = "https://www.rottentomatoes.com/" + rt_clean
            else:
                out["rt_url"] = "https://www.rottentomatoes.com/m/" + rt_clean

        mc_id = _v("mcId")
        if mc_id and not out.get("mc_slug"):
            out["mc_slug"] = mc_id.strip("/")

        ew = _v("enwiki")
        if ew and "/wiki/" in ew and not out.get("enwiki_title"):
            from urllib.parse import unquote as _unq
            out["enwiki_title"] = _unq(ew.split("/wiki/", 1)[1]).replace("_", " ").strip()

        en_lbl = _v("enLabel")
        if en_lbl and re.search(r"[A-Za-z]", en_lbl) and not out.get("en_title"):
            out["en_title"] = en_lbl

        # P444 (review score) 직접 수록분 파싱
        sc_raw = _v("scoreVal")
        sc_src = _v("scoreSrc")
        if sc_raw and sc_src:
            if sc_src.endswith("/Q105584") and out.get("rt") is None:
                m_pct = re.search(r"(\d{1,3})\s*%", sc_raw)
                if m_pct:
                    rv = _safe_int(m_pct.group(1))
                    if rv is not None:
                        out["rt"] = rv
            elif sc_src.endswith("/Q150248") and out.get("meta") is None:
                m_mc = re.search(r"(\d{1,3})\s*/\s*100", sc_raw)
                if m_mc:
                    mv = _safe_int(m_mc.group(1))
                    if mv is not None and mv > 0:
                        out["meta"] = mv
    return out


def _fetch_wikidata_bridge(imdb_id="", tmdb_id="", timeout=2.6):
    conds = []
    if imdb_id and re.match(r"^tt\d+$", str(imdb_id)):
        conds.append(f'{{ ?item wdt:P345 "{imdb_id}" . }}')
    if tmdb_id and str(tmdb_id).isdigit():
        conds.append(f'{{ ?item wdt:P4947 "{tmdb_id}" . }}')
    if not conds:
        return {}
    where_id = " UNION ".join(conds) if len(conds) > 1 else conds[0].strip("{}")
    sparql = (
        "SELECT ?imdbId ?rtId ?mcId ?enwiki ?enLabel ?scoreVal ?scoreSrc WHERE { "
        + where_id +
        " OPTIONAL { ?item wdt:P345 ?imdbId . }"
        " OPTIONAL { ?item wdt:P1258 ?rtId . }"
        " OPTIONAL { ?item wdt:P1712 ?mcId . }"
        " OPTIONAL { ?enwiki schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> . }"
        " OPTIONAL { ?item rdfs:label ?enLabel . FILTER(LANG(?enLabel) = \"en\") }"
        " OPTIONAL { ?item p:P444 ?st . ?st ps:P444 ?scoreVal ; pq:P447 ?scoreSrc . FILTER(?scoreSrc IN (wd:Q105584, wd:Q150248)) }"
        " } LIMIT 8"
    )
    try:
        r = _SESSION.get(
            "https://query.wikidata.org/sparql",
            params={"format": "json", "query": sparql},
            headers=_WIKIMEDIA_HEADERS,
            timeout=timeout,
        )
        if not r.ok:
            return {}
        return _parse_wikidata_sparql(r.json())
    except Exception:
        return {}


# ── v404 Layer B: 영문 위키피디아 Reception 섹션 평론 추출기 (클라우드 IP 차단 0% · 키 불필요!) ──
# RT·Metacritic이 클라우드 IP를 차단하거나 OMDb/MDBList 쿼터가 소진돼도
# 영문 위키피디아 영화 문서의 공식 Reception/Critical response 문단에서 RT %와 Metascore를 정확히 추출합니다.
def _extract_wiki_reception_text(full_text):
    if not full_text:
        return ""
    m_sec = re.search(
        r"(?:^|\n)==+\s*(?:Critical\s+response|Critical\s+reception|Reception|Legacy(?:\s+and\s+critical\s+reception)?|Release\s+and\s+reception)\s*==+",
        full_text,
        re.I,
    )
    if not m_sec:
        return full_text
    start = m_sec.start()
    tail = full_text[start:]
    # 다음 대단원(== ... ==) 중 비평과 무관한 섹션 전까지 슬라이스 (하위 === 섹션은 포함)
    m_end = re.search(
        r"\n==\s*(?:References|External\s+links|See\s+also|Bibliography|Notes|Soundtrack|Home\s+media|Box\s+office|Awards|Accolades)\s*==",
        tail[10:],
        re.I,
    )
    return tail[: 10 + m_end.start()] if m_end else tail[:16000]


def _parse_wikipedia_critics(article_text):
    if not article_text:
        return {}
    rec_text = _extract_wiki_reception_text(article_text)
    if not rec_text:
        return {}
    # 문장 단위로 분리해 각 문장 안에서 Rotten Tomatoes / Metacritic 근접 점수만 엄격 추출 (타 영화·관객 점수 혼입 방지)
    sentences = re.split(r"(?<=[.!?])\s+|\n+", rec_text)
    rt = None
    meta = None

    for sent in sentences:
        s = sent.strip()
        if len(s) < 12:
            continue
        low = s.lower()

        if rt is None and "rotten tomatoes" in low:
            # 관객 점수만 언급하는 문장 제외 (평론 점수가 함께 있으면 앞부분의 approval/rating/positive를 우선 추출)
            rt_pats = (
                r"(?:approval\s+rating\s+of|holds\s+(?:a|an)\s+|has\s+(?:a|an)\s+|rating\s+of|score\s+of|certified\s+fresh\s+with|positive\s+reviews?,?\s+with)\s*(\d{1,3})\s*%",
                r"(\d{1,3})\s*%\s*(?:of\s+\d+\s+critics|approval\s+rating|positive|fresh|on\s+(?:the\s+review\s+aggregator\s+)?rotten\s+tomatoes)",
                r"rotten\s+tomatoes[^.%]{0,140}?\b(\d{1,3})\s*%",
            )
            for pat in rt_pats:
                m = re.search(pat, s, re.I)
                if m:
                    # 매치 앞쪽 바로 옆이 audience score인 경우 스킵
                    pre = s[max(0, m.start(1) - 38):m.start(1)].lower()
                    if "audience" in pre or "popcorn" in pre:
                        continue
                    v = _safe_int(m.group(1))
                    if v is not None:
                        rt = v
                        break

        if meta is None and "metacritic" in low:
            mc_pats = (
                r"(?:weighted\s+average\s+(?:score\s+)?of|average\s+score\s+of|metascore\s+of|score\s+of|assigned[^.]{0,40}?(?:score\s+of\s+)?)\s*(\d{1,3})\s*(?:out\s+of\s+100|/\s*100)",
                r"\b(\d{1,3})\s*(?:out\s+of\s+100|/\s*100)\b[^.]{0,60}?metacritic",
                r"metacritic[^.]{0,130}?\b(\d{1,3})\s*(?:out\s+of\s+100|/\s*100)",
                r"metacritic[^.]{0,90}?(?:score|rating|average)\s+of\s+(\d{1,3})\b",
            )
            for pat in mc_pats:
                m = re.search(pat, s, re.I)
                if m:
                    pre = s[max(0, m.start(1) - 38):m.start(1)].lower()
                    if "user" in pre:
                        continue
                    v = _safe_int(m.group(1))
                    if v is not None and v > 0:
                        meta = v
                        break

        if rt is not None and meta is not None:
            break

    out = {}
    if rt is not None:
        out["rt"] = rt
    if meta is not None:
        out["meta"] = meta
    return out


def _fetch_wikipedia_critics(enwiki_title="", en_title="", year="", timeout=2.5):
    target_title = str(enwiki_title or "").strip()
    try:
        # 1) Wikidata에서 정확한 영문 위키 문서명이 없으면 검색 API로 "{title} {year} film" 1회 탐색
        if not target_title and en_title and re.search(r"[A-Za-z]", str(en_title)):
            q = f'"{en_title}" {year} film' if (year and re.match(r"^\d{4}$", str(year))) else f'"{en_title}" film'
            sr = _SESSION.get(
                "https://en.wikipedia.org/w/api.php",
                params={"action": "query", "list": "search", "srsearch": q, "srlimit": "5", "format": "json"},
                headers=_WIKIMEDIA_HEADERS,
                timeout=timeout,
            )
            if sr.ok:
                hits = ((sr.json().get("query") or {}).get("search")) or []
                t_norm = _norm_title(en_title)
                t_no_the = t_norm[3:] if t_norm.startswith("the") and len(t_norm) > 5 else t_norm
                best_t = ""
                best_sc = -999
                for h in hits:
                    ht = str(h.get("title") or "").strip()
                    snip = re.sub(r"<[^>]+>", "", str(h.get("snippet") or "")).lower()
                    if not ht:
                        continue
                    ht_base = re.sub(r"\s*\([^)]*\)\s*$", "", ht).strip()
                    hn = _norm_title(ht_base)
                    hn_no_the = hn[3:] if hn.startswith("the") and len(hn) > 5 else hn
                    sc = 0
                    if hn == t_norm or (t_no_the and hn_no_the == t_no_the):
                        sc += 100
                    elif t_norm and (t_norm in hn or hn in t_norm):
                        sc += 40
                    else:
                        sc -= 50
                    if "film)" in ht.lower():
                        sc += 45
                    if year and str(year) in ht:
                        sc += 70
                    elif year and str(year) in snip:
                        sc += 35
                    if "film" in snip or "directed by" in snip:
                        sc += 20
                    if sc > best_sc:
                        best_sc = sc
                        best_t = ht
                if best_t and best_sc >= 95:
                    target_title = best_t

        if not target_title:
            return {}

        # 2) 문서 plain text 추출 (explaintext=1 -> JSON ~15KB, 100ms!)
        r = _SESSION.get(
            "https://en.wikipedia.org/w/api.php",
            params={
                "action": "query",
                "prop": "extracts",
                "explaintext": "1",
                "exsectionformat": "wiki",
                "redirects": "1",
                "titles": target_title,
                "format": "json",
            },
            headers=_WIKIMEDIA_HEADERS,
            timeout=timeout,
        )
        if not r.ok:
            return {}
        pages = ((r.json().get("query") or {}).get("pages")) or {}
        for _, pg in pages.items():
            if not isinstance(pg, dict) or pg.get("missing") is not None:
                continue
            extract = str(pg.get("extract") or "")
            if not extract:
                continue
            # 연도 교차 검증 (Wikidata 직통이 아닌 검색 결과일 때만 엉뚱한 동명 영화 차단)
            if not enwiki_title and year and re.match(r"^\d{4}$", str(year)):
                head_txt = extract[:700]
                ty = int(year)
                if not any(str(y) in head_txt for y in (ty, ty - 1, ty + 1)):
                    continue
            parsed = _parse_wikipedia_critics(extract)
            if parsed:
                return parsed
    except Exception:
        pass
    return {}


def _store_final(ckey, out, want_rt=False, want_meta=False, rt_timed_out=False, mc_timed_out=False):
    _hydrate_imdb_from_ds(out)
    ds_ready = _imdb_ds_ready()
    imdb_missing_cold = bool(out.get("imdb") is None and out.get("imdbId") and not ds_ready)
    only_imdb = bool(out.get("imdb") is not None and out.get("meta") is None and out.get("rt") is None)
    missing_imdb = bool(out.get("imdb") is None)
    rt_incomplete = bool(out.get("rt") is None and (rt_timed_out or (not want_rt) or only_imdb))
    meta_incomplete = bool(out.get("meta") is None and (mc_timed_out or (not want_meta) or only_imdb))

    out["_rtDone"] = not rt_incomplete
    out["_metaDone"] = (not meta_incomplete) and (not imdb_missing_cold) and (not missing_imdb)
    has_any = any(out.get(k) is not None for k in ("imdb", "meta", "rt", "rtAudience"))
    is_complete = bool(has_any and (not only_imdb) and (not missing_imdb) and out["_rtDone"] and out["_metaDone"])
    out["_complete"] = is_complete

    if is_complete:
        has_all = (out.get("imdb") is not None and out.get("meta") is not None and out.get("rt") is not None)
        _cache_set(ckey, out, ram_ttl=86400 if has_all else 14400, db_ttl=86400 * (30 if has_all else 7))
    elif only_imdb or missing_imdb:
        _ram_set(ckey, out, 60, bump_snap=False)
    elif has_any:
        _ram_set(ckey, out, 300 if not imdb_missing_cold else 45, bump_snap=True)
    else:
        # 3종 모두 비어 있는 실패 결과는 절대 캐시하지 않아 즉시 재시도가 가능하도록 합니다.
        with _CACHE_LOCK:
            _CACHE.pop(ckey, None)
    return out


def _has_ascii(s):
    return bool(s and re.search(r"[A-Za-z]", str(s)))


def _parallel_race(ckey, tmdb_id, imdb_id, en_title, year, omdb_key, tmdb_key, fast_budget=1.15, skip_omdb=False, skip_paid_apis=False, trace=None):
    """초고속 1-Pass 병렬 레이스 (v6):
       t=0에 MDBList(TMDB ID 직통!) + RapidAPI(movies-ratings2) + IMDb 데이터셋 + TMDB + OMDb + GraphQL 동시 발사!
       - MDBList 단 1회 호출로 IMDb·메타·로튼 3종이 ~0.2초 만에 완성되면 HTML 스크래핑 없이 즉시 종료!
       - 누락된 점수가 있을 때만 RapidAPI · OMDb · GraphQL · 직접 RT/MC 스크래핑이 자동 보강."""
    has_ascii_en = bool(en_title and re.search(r"[A-Za-z]", en_title))
    use_mdblist = (not skip_paid_apis) and (not _is_mdblist_dead())
    use_rapid = (not skip_paid_apis) and (not _is_rapid_dead())
    use_omdb = (not skip_omdb) and (not _is_omdb_dead(omdb_key))

    out = {
        "imdbId": imdb_id or None,
        "imdb": _imdb_dataset_rating(imdb_id) if imdb_id else None,
        "meta": None,
        "rt": None,
        "rtAudience": None,
        "rtCertified": False,
        "rtUrl": None,
        "_mcSlug": "",
        "_enwiki": "",
        "_en": en_title or "",
        "_orig": "",
        "_year": year or "",
        "_rtDone": False,
        "_metaDone": False,
        "_complete": False,
    }

    futs = {}
    started_rt = False
    started_mc = False
    started_om_iid = False
    started_gql = False
    started_rapid = False
    started_wd = False
    started_wiki = False
    started_mdb_iid = bool(imdb_id)

    # 1순위(t=0): 8중 무차단 병렬 레이스!
    # MDBList(v2/v1) + TMDB(영문제목/imdbId) + Wikidata(정확한 RT/MC 슬러그·위키문서명) + RapidAPI + OMDb + IMDb GraphQL 동시 발사!
    if use_mdblist and (tmdb_id or imdb_id):
        futs["mdb"] = _API_POOL.submit(_fetch_mdblist, tmdb_id, imdb_id, 1.6, True)

    if tmdb_id and tmdb_key and (not imdb_id or not has_ascii_en):
        futs["tm"] = _API_POOL.submit(_fetch_tmdb_en, tmdb_id, tmdb_key, 2.2)

    if imdb_id or tmdb_id:
        futs["wd"] = _API_POOL.submit(_fetch_wikidata_bridge, imdb_id, tmdb_id, 2.5)
        started_wd = True

    if imdb_id:
        if use_rapid:
            futs["rapid"] = _API_POOL.submit(_fetch_rapidapi_ratings, imdb_id, 1.8)
            started_rapid = True
        if use_omdb:
            futs["om"] = _API_POOL.submit(_fetch_omdb, imdb_id, en_title, year, omdb_key, 1.9)
            started_om_iid = True
        if not _is_gql_dead():
            futs["gql"] = _API_POOL.submit(_fetch_imdb_graphql, imdb_id, 1.8)
            started_gql = True
    elif has_ascii_en and use_omdb:
        futs["om_t"] = _API_POOL.submit(_fetch_omdb, "", en_title, year, omdb_key, 1.9)

    if has_ascii_en:
        futs["rt"] = _API_POOL.submit(_fetch_rt_direct, en_title, year, "", "")
        started_rt = True
        futs["mc"] = _API_POOL.submit(_fetch_meta_direct, imdb_id, en_title, year, "", out["imdb"] is None, "")
        started_mc = True

    def _spawn_missing_fallbacks():
        nonlocal started_rt, started_mc, started_om_iid, started_gql, started_rapid, started_wd, started_wiki, started_mdb_iid
        if out["imdb"] is not None and out["meta"] is not None and out["rt"] is not None:
            return
        iid = out.get("imdbId") or ""
        if iid:
            if use_mdblist and not started_mdb_iid:
                futs["mdb_i"] = _API_POOL.submit(_fetch_mdblist, "", iid, 2.0, True)
                started_mdb_iid = True
            if use_rapid and not started_rapid:
                futs["rapid"] = _API_POOL.submit(_fetch_rapidapi_ratings, iid, 2.0)
                started_rapid = True
            if use_omdb and not started_om_iid:
                futs["om"] = _API_POOL.submit(_fetch_omdb, iid, out["_en"], out["_year"], omdb_key, 2.4)
                started_om_iid = True
            if not started_gql and not _is_gql_dead() and (out["meta"] is None or out["imdb"] is None):
                futs["gql"] = _API_POOL.submit(_fetch_imdb_graphql, iid, 2.2)
                started_gql = True
            if not started_wd:
                futs["wd"] = _API_POOL.submit(_fetch_wikidata_bridge, iid, tmdb_id, 2.8)
                started_wd = True
        if not started_wiki and (out["rt"] is None or out["meta"] is None) and (out.get("_enwiki") or (out["_en"] and re.search(r"[A-Za-z]", out["_en"]))):
            futs["wiki"] = _API_POOL.submit(_fetch_wikipedia_critics, out.get("_enwiki") or "", out["_en"], out["_year"], 2.4)
            started_wiki = True
        if not started_rt and out["rt"] is None and (out["_en"] or out["_orig"] or out.get("rtUrl")):
            futs["rt"] = _API_POOL.submit(_fetch_rt_direct, out["_en"], out["_year"], out.get("rtUrl") or "", out["_orig"])
            started_rt = True
        if not started_mc and (out["meta"] is None or out["imdb"] is None) and (iid or out["_en"] or out["_orig"] or out.get("_mcSlug")):
            futs["mc"] = _API_POOL.submit(_fetch_meta_direct, iid, out["_en"], out["_year"], out["_orig"], out["imdb"] is None, out.get("_mcSlug") or "")
            started_mc = True

    def _apply_result(tag, val):
        if trace is not None:
            if isinstance(val, tuple):
                trace[tag] = val[0] if isinstance(val[0], dict) else str(val[0])
            else:
                trace[tag] = val if val else "empty"
        if not val:
            if tag in ("mdb", "mdb_i"):
                _spawn_missing_fallbacks()
            return
        if tag in ("mdb", "mdb_i") and isinstance(val, dict):
            if val.get("imdb_id") and not out.get("imdbId"):
                out["imdbId"] = val["imdb_id"]
                _hydrate_imdb_from_ds(out)
            if val.get("en_title") and not _has_ascii(out.get("_en")):
                out["_en"] = val["en_title"]
            if val.get("year") and not out.get("_year"):
                out["_year"] = val["year"]
            if val.get("imdb") is not None and out["imdb"] is None:
                out["imdb"] = val["imdb"]
            if val.get("meta") is not None and out["meta"] is None:
                out["meta"] = val["meta"]
            if val.get("rt") is not None and out["rt"] is None:
                out["rt"] = val["rt"]
            if val.get("rt_audience") is not None and out["rtAudience"] is None:
                out["rtAudience"] = val["rt_audience"]
            if val.get("rt_url") and not out.get("rtUrl"):
                out["rtUrl"] = val["rt_url"]
            # MDBList 응답에 빠진 점수가 있으면 즉시 RapidAPI · OMDb · RT/MC 보조 발사!
            _spawn_missing_fallbacks()
        elif tag == "rapid" and isinstance(val, dict):
            if val.get("imdb") is not None and out["imdb"] is None:
                out["imdb"] = val["imdb"]
            if val.get("meta") is not None and out["meta"] is None:
                out["meta"] = val["meta"]
            if val.get("rt") is not None and out["rt"] is None:
                out["rt"] = val["rt"]
            if val.get("rt_audience") is not None and out["rtAudience"] is None:
                out["rtAudience"] = val["rt_audience"]
            if val.get("rt_url") and not out.get("rtUrl"):
                out["rtUrl"] = val["rt_url"]
        elif tag == "tm" and isinstance(val, dict):
            if val.get("imdb_id"):
                out["imdbId"] = val["imdb_id"]
                _hydrate_imdb_from_ds(out)
            if val.get("en_title") and (_has_ascii(val["en_title"]) or not out.get("_en")):
                out["_en"] = val["en_title"]
            if val.get("orig_title"):
                out["_orig"] = val["orig_title"]
            if val.get("year") and not out["_year"]:
                out["_year"] = val["year"]
            _spawn_missing_fallbacks()
        elif tag in ("om", "om_t") and isinstance(val, dict):
            if tag == "om_t" and out.get("imdbId") and val.get("imdb_id") and val["imdb_id"] != out["imdbId"]:
                return
            if val.get("imdb_id") and not out.get("imdbId"):
                out["imdbId"] = val["imdb_id"]
                _hydrate_imdb_from_ds(out)
            if val.get("imdb") is not None and out["imdb"] is None:
                out["imdb"] = val["imdb"]
            if val.get("meta") is not None and out["meta"] is None:
                out["meta"] = val["meta"]
            if val.get("rt") is not None and out["rt"] is None:
                out["rt"] = val["rt"]
            if val.get("rt_audience") is not None and out["rtAudience"] is None:
                out["rtAudience"] = val["rt_audience"]
            if val.get("rt_url") and not out.get("rtUrl"):
                out["rtUrl"] = val["rt_url"]
        elif tag == "gql" and isinstance(val, dict):
            if val.get("imdb") is not None and out["imdb"] is None:
                out["imdb"] = val["imdb"]
            if val.get("meta") is not None and out["meta"] is None:
                out["meta"] = val["meta"]
        elif tag == "wd" and isinstance(val, dict):
            if val.get("imdb_id") and not out.get("imdbId"):
                out["imdbId"] = val["imdb_id"]
                _hydrate_imdb_from_ds(out)
            if val.get("en_title") and (not out.get("_en") or not re.search(r"[A-Za-z]", out["_en"])):
                out["_en"] = val["en_title"]
            if val.get("rt_url") and not out.get("rtUrl"):
                out["rtUrl"] = val["rt_url"]
            if val.get("mc_slug") and not out.get("_mcSlug"):
                out["_mcSlug"] = val["mc_slug"]
            if val.get("enwiki_title") and not out.get("_enwiki"):
                out["_enwiki"] = val["enwiki_title"]
            if val.get("rt") is not None and out["rt"] is None:
                out["rt"] = val["rt"]
            if val.get("meta") is not None and out["meta"] is None:
                out["meta"] = val["meta"]
            # Wikidata에서 정확한 영문 위키 문서명 / RT·MC 슬러그를 받자마자 즉시 위키·직접조회 가동!
            if (out["rt"] is None or out["meta"] is None) and out.get("_enwiki") and not started_wiki:
                futs["wiki"] = _API_POOL.submit(_fetch_wikipedia_critics, out["_enwiki"], out["_en"], out["_year"], 2.4)
                started_wiki = True
            if out["rt"] is None and out.get("rtUrl") and not started_rt:
                futs["rt"] = _API_POOL.submit(_fetch_rt_direct, out["_en"], out["_year"], out["rtUrl"], out["_orig"])
                started_rt = True
            if out["meta"] is None and out.get("_mcSlug") and not started_mc:
                futs["mc"] = _API_POOL.submit(_fetch_meta_direct, out.get("imdbId") or "", out["_en"], out["_year"], out["_orig"], out["imdb"] is None, out["_mcSlug"])
                started_mc = True
            _spawn_missing_fallbacks()
        elif tag == "wiki" and isinstance(val, dict):
            if val.get("rt") is not None and out["rt"] is None:
                out["rt"] = val["rt"]
            if val.get("meta") is not None and out["meta"] is None:
                out["meta"] = val["meta"]
        elif tag == "rt" and isinstance(val, tuple):
            rt_hit, _ = val
            if isinstance(rt_hit, dict):
                if rt_hit.get("rt") is not None and out["rt"] is None:
                    out["rt"] = rt_hit["rt"]
                if rt_hit.get("rt_audience") is not None and out["rtAudience"] is None:
                    out["rtAudience"] = rt_hit["rt_audience"]
                if rt_hit.get("rt_certified"):
                    out["rtCertified"] = True
                if rt_hit.get("rt_url") and not out.get("rtUrl"):
                    out["rtUrl"] = rt_hit["rt_url"]
        elif tag == "mc" and isinstance(val, tuple):
            mc_hit, _ = val
            if isinstance(mc_hit, dict):
                if mc_hit.get("meta") is not None and out["meta"] is None:
                    out["meta"] = mc_hit["meta"]
                if mc_hit.get("imdb") is not None and out["imdb"] is None:
                    out["imdb"] = mc_hit["imdb"]

    def _has_all_3():
        return out["imdb"] is not None and out["meta"] is not None and out["rt"] is not None

    consumed = set()
    deadline = time.time() + fast_budget

    while True:
        if _has_all_3():
            break
        pending = {f: k for k, f in futs.items() if k not in consumed}
        if not pending:
            break
        rem = deadline - time.time()
        if rem <= 0:
            if "tm" in futs and "tm" not in consumed and (not out.get("imdbId") or not has_ascii_en) and (time.time() - deadline) < 0.95:
                rem = 0.35
            else:
                break
        done, _ = concurrent.futures.wait(pending.keys(), timeout=max(0.02, rem), return_when=concurrent.futures.FIRST_COMPLETED)
        if not done:
            break
        for fut in done:
            tag = pending[fut]
            consumed.add(tag)
            try:
                val = fut.result()
            except Exception:
                val = None
            _apply_result(tag, val)

    _hydrate_imdb_from_ds(out)

    rem_futs = {k: f for k, f in futs.items() if k not in consumed}
    still_need_rt = (out["rt"] is None) and (started_rt or bool(out["_en"] or out["_orig"] or out.get("rtUrl")))
    still_need_meta = (out["meta"] is None or out["imdb"] is None) and (started_mc or bool(out.get("imdbId") or out["_en"] or out["_orig"]))

    if _has_all_3() or (not rem_futs and not still_need_rt and not still_need_meta):
        _store_final(ckey, out, want_rt=started_rt, want_meta=started_mc, rt_timed_out=False, mc_timed_out=False)
        return out, False

    if any(out.get(k) is not None for k in ("imdb", "meta", "rt", "rtAudience")):
        _ram_set(ckey, out, 120, bump_snap=True)
    _handoff_bg_finish(ckey, dict(out), rem_futs, started_rt, started_mc, omdb_key=omdb_key, tmdb_id=tmdb_id)
    return out, True


def _handoff_bg_finish(ckey, base_out, rem_futs, started_rt, started_mc, omdb_key="", tmdb_id=""):
    with _RT_BG_LOCK:
        ev = _RT_BG_EVENTS.get(ckey)
        if ev is not None:
            return ev
        ev = threading.Event()
        _RT_BG_EVENTS[ckey] = ev

    eff_omdb = (omdb_key or DEFAULT_OMDB_KEY or "").strip()

    def _job():
        try:
            out = _hydrate_imdb_from_ds(dict(base_out))
            futs = dict(rem_futs or {})
            rt_timed_out = False
            mc_timed_out = False

            if "tm" in futs:
                try:
                    tm_val = futs.pop("tm").result(timeout=2.2) or {}
                    if tm_val.get("imdb_id") and not out.get("imdbId"):
                        out["imdbId"] = tm_val["imdb_id"]
                        _hydrate_imdb_from_ds(out)
                    # v405: 비영문 원제("Зеркало")가 들어있어도 TMDB 영문 제목("Mirror")으로 반드시 교체!
                    if tm_val.get("en_title") and (_has_ascii(tm_val["en_title"]) or not out.get("_en")):
                        out["_en"] = tm_val["en_title"]
                    if tm_val.get("orig_title") and not out.get("_orig"):
                        out["_orig"] = tm_val["orig_title"]
                    if tm_val.get("year") and not out.get("_year"):
                        out["_year"] = tm_val["year"]
                except Exception:
                    pass

            if "wd" in futs:
                try:
                    wd_val = futs.pop("wd").result(timeout=2.4) or {}
                    if wd_val.get("imdb_id") and not out.get("imdbId"):
                        out["imdbId"] = wd_val["imdb_id"]
                        _hydrate_imdb_from_ds(out)
                    if wd_val.get("en_title") and not _has_ascii(out.get("_en")):
                        out["_en"] = wd_val["en_title"]
                    if wd_val.get("rt_url") and not out.get("rtUrl"):
                        out["rtUrl"] = wd_val["rt_url"]
                    if wd_val.get("mc_slug") and not out.get("_mcSlug"):
                        out["_mcSlug"] = wd_val["mc_slug"]
                    if wd_val.get("enwiki_title") and not out.get("_enwiki"):
                        out["_enwiki"] = wd_val["enwiki_title"]
                    if wd_val.get("rt") is not None and out.get("rt") is None:
                        out["rt"] = wd_val["rt"]
                    if wd_val.get("meta") is not None and out.get("meta") is None:
                        out["meta"] = wd_val["meta"]
                except Exception:
                    pass

            # v405: 백그라운드에서 확보된 imdbId·영문제목으로 누락된 OMDb · GraphQL · MDBList(imdb) · Wikipedia · RT · MC 전부 가동!
            iid = out.get("imdbId") or ""
            if iid:
                if "om" not in futs and eff_omdb and not _is_omdb_dead(eff_omdb) and (out.get("imdb") is None or out.get("meta") is None or out.get("rt") is None):
                    futs["om"] = _API_POOL.submit(_fetch_omdb, iid, out.get("_en") or "", out.get("_year") or "", eff_omdb, 2.8)
                if "gql" not in futs and not _is_gql_dead() and (out.get("imdb") is None or out.get("meta") is None):
                    futs["gql"] = _API_POOL.submit(_fetch_imdb_graphql, iid, 2.5)
                if "mdb" not in futs and "mdb_i" not in futs and not _is_mdblist_dead() and (out.get("imdb") is None or out.get("meta") is None or out.get("rt") is None):
                    futs["mdb_i"] = _API_POOL.submit(_fetch_mdblist, "", iid, 2.4, True)
            if "wiki" not in futs and (out.get("rt") is None or out.get("meta") is None) and (out.get("_enwiki") or _has_ascii(out.get("_en"))):
                futs["wiki"] = _API_POOL.submit(_fetch_wikipedia_critics, out.get("_enwiki") or "", out.get("_en") or "", out.get("_year") or "", 2.8)
            if "rapid" not in futs and not _is_rapid_dead() and iid and (out.get("rt") is None or out.get("meta") is None or out.get("imdb") is None):
                futs["rapid"] = _API_POOL.submit(_fetch_rapidapi_ratings, iid, 2.0)
            if not started_rt and out.get("rt") is None and (_has_ascii(out.get("_en")) or _has_ascii(out.get("_orig")) or out.get("rtUrl")):
                futs["rt"] = _API_POOL.submit(_fetch_rt_direct, out.get("_en") or "", out.get("_year") or "", out.get("rtUrl") or "", out.get("_orig") or "")
                started_rt_local = True
            else:
                started_rt_local = started_rt

            if not started_mc and (out.get("meta") is None or out.get("imdb") is None) and (iid or _has_ascii(out.get("_en")) or _has_ascii(out.get("_orig")) or out.get("_mcSlug")):
                futs["mc"] = _API_POOL.submit(_fetch_meta_direct, iid, out.get("_en") or "", out.get("_year") or "", out.get("_orig") or "", out.get("imdb") is None, out.get("_mcSlug") or "")
                started_mc_local = True
            else:
                started_mc_local = started_mc

            if futs:
                done, _ = concurrent.futures.wait(futs.values(), timeout=3.8)
                for tag, fut in futs.items():
                    if fut not in done:
                        if tag == "rt":
                            rt_timed_out = True
                        elif tag == "mc":
                            mc_timed_out = True
                        continue
                    try:
                        val = fut.result()
                    except Exception:
                        val = None
                    if not val:
                        continue
                    if tag in ("mdb", "mdb_i", "rapid") and isinstance(val, dict):
                        if val.get("imdb_id") and not out.get("imdbId"):
                            out["imdbId"] = val["imdb_id"]
                            _hydrate_imdb_from_ds(out)
                        if val.get("imdb") is not None and out.get("imdb") is None:
                            out["imdb"] = val["imdb"]
                        if val.get("meta") is not None and out.get("meta") is None:
                            out["meta"] = val["meta"]
                        if val.get("rt") is not None and out.get("rt") is None:
                            out["rt"] = val["rt"]
                        if val.get("rt_audience") is not None and out.get("rtAudience") is None:
                            out["rtAudience"] = val["rt_audience"]
                        if val.get("rt_url") and not out.get("rtUrl"):
                            out["rtUrl"] = val["rt_url"]
                    elif tag in ("om", "om_t") and isinstance(val, dict):
                        if tag == "om_t" and out.get("imdbId") and val.get("imdb_id") and val["imdb_id"] != out["imdbId"]:
                            continue
                        if val.get("imdb") is not None and out.get("imdb") is None:
                            out["imdb"] = val["imdb"]
                        if val.get("meta") is not None and out.get("meta") is None:
                            out["meta"] = val["meta"]
                        if val.get("rt") is not None and out.get("rt") is None:
                            out["rt"] = val["rt"]
                        if val.get("rt_audience") is not None and out.get("rtAudience") is None:
                            out["rtAudience"] = val["rt_audience"]
                        if val.get("rt_url") and not out.get("rtUrl"):
                            out["rtUrl"] = val["rt_url"]
                    elif tag == "gql" and isinstance(val, dict):
                        if val.get("imdb") is not None and out.get("imdb") is None:
                            out["imdb"] = val["imdb"]
                        if val.get("meta") is not None and out.get("meta") is None:
                            out["meta"] = val["meta"]
                    elif tag == "wiki" and isinstance(val, dict):
                        if val.get("rt") is not None and out.get("rt") is None:
                            out["rt"] = val["rt"]
                        if val.get("meta") is not None and out.get("meta") is None:
                            out["meta"] = val["meta"]
                    elif tag == "rt" and isinstance(val, tuple):
                        rt_hit, r_to = val
                        rt_timed_out = rt_timed_out or bool(r_to)
                        if isinstance(rt_hit, dict):
                            if rt_hit.get("rt") is not None and out.get("rt") is None:
                                out["rt"] = rt_hit["rt"]
                            if rt_hit.get("rt_audience") is not None and out.get("rtAudience") is None:
                                out["rtAudience"] = rt_hit["rt_audience"]
                            if rt_hit.get("rt_certified"):
                                out["rtCertified"] = True
                            if rt_hit.get("rt_url") and not out.get("rtUrl"):
                                out["rtUrl"] = rt_hit["rt_url"]
                    elif tag == "mc" and isinstance(val, tuple):
                        mc_hit, m_to = val
                        mc_timed_out = mc_timed_out or bool(m_to)
                        if isinstance(mc_hit, dict):
                            if mc_hit.get("meta") is not None and out.get("meta") is None:
                                out["meta"] = mc_hit["meta"]
                            if mc_hit.get("imdb") is not None and out.get("imdb") is None:
                                out["imdb"] = mc_hit["imdb"]

            _store_final(
                ckey, out,
                want_rt=started_rt_local,
                want_meta=started_mc_local,
                rt_timed_out=rt_timed_out,
                mc_timed_out=mc_timed_out,
            )
        finally:
            ev.set()
            with _RT_BG_LOCK:
                if _RT_BG_EVENTS.get(ckey) is ev:
                    _RT_BG_EVENTS.pop(ckey, None)

    _BG_POOL.submit(_job)
    return ev


def _public_payload(out, rt_pending=False):
    _hydrate_imdb_from_ds(out)
    ds_ready = _imdb_ds_ready()
    has_any = any(out.get(k) is not None for k in ("imdb", "meta", "rt", "rtAudience"))
    complete = bool(
        has_any
        and (not rt_pending)
        and out.get("_complete", False)
        and (out.get("imdb") is not None or not out.get("imdbId") or ds_ready)
    )
    return {
        "imdbId": out.get("imdbId"),
        "imdb": out.get("imdb"),
        "meta": out.get("meta"),
        "rt": out.get("rt"),
        "rtAudience": out.get("rtAudience"),
        "rtCertified": bool(out.get("rtCertified")),
        "rtUrl": out.get("rtUrl"),
        "rtPending": bool(rt_pending),
        "dsReady": ds_ready,
        "complete": complete,
    }


def _load_db_seed_helpers():
    """DB의 collection_posters(제목|연도 -> tmdb_id)와 사용자 인기 records(tmdb_id)를 1회 조회합니다."""
    col_map = {}
    rec_tids = []
    if not os.environ.get("DATABASE_URL"):
        return col_map, rec_tids
    try:
        with _db_conn() as conn:
            with conn.cursor() as cur:
                try:
                    cur.execute("SELECT key, tmdb_id FROM collection_posters WHERE tmdb_id IS NOT NULL AND tmdb_id > 0")
                    for k, tid in cur.fetchall():
                        if k and tid:
                            col_map[str(k)] = int(tid)
                except Exception:
                    conn.rollback()
                try:
                    cur.execute(
                        "SELECT tmdb_id FROM records WHERE tmdb_id IS NOT NULL AND tmdb_id > 0 "
                        "GROUP BY tmdb_id ORDER BY COUNT(*) DESC, MAX(updated_at) DESC LIMIT 180"
                    )
                    rec_tids = [int(r[0]) for r in cur.fetchall() if r and r[0]]
                except Exception:
                    conn.rollback()
    except Exception:
        pass
    return col_map, rec_tids


def _fetch_home_live_seed_tids(tmdb_key):
    """홈 피드 실시간/트렌드 레일(현재 상영작 · 인기 호평작 · 평가 많은 명작 · 한국영화 · 고평점) 상위 ~100편 ID를 수집합니다."""
    if not tmdb_key:
        return []
    headers = {"User-Agent": _UA}
    auth_params = {}
    if len(tmdb_key) > 80 or tmdb_key.startswith("eyJ"):
        headers["Authorization"] = "Bearer " + tmdb_key
    else:
        auth_params["api_key"] = tmdb_key

    endpoints = [
        ("https://api.themoviedb.org/3/movie/now_playing", {"language": "ko-KR", "region": "KR", "page": 1}),
        ("https://api.themoviedb.org/3/discover/movie", {"language": "en-US", "sort_by": "popularity.desc", "vote_count.gte": 250, "vote_average.gte": 6.9, "without_genres": "10770,99", "page": 1}),
        ("https://api.themoviedb.org/3/discover/movie", {"language": "en-US", "sort_by": "vote_count.desc", "vote_count.gte": 500, "vote_average.gte": 7.3, "without_genres": "10770,99", "page": 1}),
        ("https://api.themoviedb.org/3/discover/movie", {"language": "en-US", "with_original_language": "ko", "sort_by": "vote_count.desc", "vote_count.gte": 150, "vote_average.gte": 7.0, "without_genres": "10770,99", "page": 1}),
        ("https://api.themoviedb.org/3/discover/movie", {"language": "en-US", "sort_by": "vote_average.desc", "vote_count.gte": 1500, "vote_average.gte": 7.5, "without_genres": "10770,99", "page": 1}),
    ]
    out = []
    seen = set()
    for url, extra in endpoints:
        try:
            p = dict(auth_params)
            p.update(extra)
            r = _SESSION.get(url, params=p, headers=headers, timeout=3.5)
            if not r.ok:
                continue
            for m in ((r.json() or {}).get("results") or [])[:20]:
                tid = int(m.get("id") or 0)
                if not tid or tid in seen:
                    continue
                seen.add(tid)
                en_t = str(m.get("original_title") or m.get("title") or "").strip()
                yr = str(m.get("release_date") or "")[:4]
                out.append((tid, "", en_t, int(yr) if yr.isdigit() else 0, str(m.get("original_language") or "")))
        except Exception:
            continue
    return out


def _resolve_curated_tmdb_id(ko, en, yr, lang, tmdb_key, col_map):
    """큐레이션 작품(ko, en, yr, lang)의 정확한 TMDB ID를 collection_posters 또는 TMDB 검색으로 찾습니다."""
    if col_map and ko and yr:
        for y_try in (yr, yr + 1, yr - 1):
            hit = col_map.get(f"{ko}|{y_try}")
            if hit:
                return int(hit)
    if not tmdb_key:
        return 0
    q = ko if (lang == "ko" or not en) else en
    if not q:
        return 0
    headers = {"User-Agent": _UA}
    params = {"query": q, "language": "ko-KR" if lang == "ko" else "en-US", "include_adult": "false", "page": 1}
    if len(tmdb_key) > 80 or tmdb_key.startswith("eyJ"):
        headers["Authorization"] = "Bearer " + tmdb_key
    else:
        params["api_key"] = tmdb_key

    want_en = _norm_title(en)
    want_ko = _norm_title(ko)
    for use_yr in (True, False):
        p = dict(params)
        if use_yr and yr:
            p["primary_release_year"] = str(yr)
        try:
            r = _SESSION.get("https://api.themoviedb.org/3/search/movie", params=p, headers=headers, timeout=3.0)
            if not r.ok:
                continue
            best_id, best_sc = 0, -1
            for m in ((r.json() or {}).get("results") or [])[:10]:
                rid = int(m.get("id") or 0)
                if not rid:
                    continue
                rd = str(m.get("release_date") or "")
                ry = int(rd[:4]) if len(rd) >= 4 and rd[:4].isdigit() else 0
                if ry and yr and abs(ry - yr) > 2:
                    continue
                t1 = _norm_title(m.get("title") or "")
                t2 = _norm_title(m.get("original_title") or "")
                exact = bool((want_en and (t1 == want_en or t2 == want_en)) or (want_ko and (t1 == want_ko or t2 == want_ko)))
                sc = (70 if (ry == yr) else 40 if (ry and abs(ry - yr) == 1) else 15)
                sc += (100 if exact else 20)
                if lang and str(m.get("original_language") or "") == lang:
                    sc += 30
                vc = int(m.get("vote_count") or 0)
                sc += min(30, vc * 0.05)
                if sc > best_sc:
                    best_sc = sc
                    best_id = rid
            if best_id and best_sc >= 100:
                return best_id
        except Exception:
            continue
    return 0


def _mdblist_has_seeder_budget():
    if _is_mdblist_dead():
        return False
    with _CB_LOCK:
        rem = _MDBLIST_REMAINING
    # 실시간 사용자 클릭용 쿼터(최소 250회)는 항상 남겨둡니다.
    return rem is None or rem > 250


def _seed_batch_via_mdblist(tids):
    """MDBList 배치 POST로 최대 25편의 평점을 1회 요청으로 즉시 DB+RAM에 저장합니다."""
    if not tids or not _mdblist_has_seeder_budget():
        return 0
    todo = []
    for tid in tids:
        if not tid:
            continue
        ckey = f"{_CACHE_VER}:t:{tid}"
        hit = _ram_get(ckey)
        if hit is not None and hit.get("_complete"):
            continue
        todo.append(int(tid))
    if not todo:
        return 0
    saved = 0
    for i in range(0, len(todo), 25):
        if not _mdblist_has_seeder_budget():
            break
        while time.time() - _LAST_USER_REQ < 3.0:
            time.sleep(1.0)
        chunk = todo[i:i + 25]
        res_map = _fetch_mdblist_batch(chunk, timeout=4.5)
        for tid_s, p in res_map.items():
            if not p or (p.get("imdb") is None and p.get("meta") is None and p.get("rt") is None):
                continue
            ckey = f"{_CACHE_VER}:t:{tid_s}"
            out = {
                "imdbId": p.get("imdb_id") or None,
                "imdb": p.get("imdb"),
                "meta": p.get("meta"),
                "rt": p.get("rt"),
                "rtAudience": p.get("rt_audience"),
                "rtCertified": False,
                "rtUrl": p.get("rt_url") or None,
                "_en": p.get("en_title") or "",
                "_orig": "",
                "_year": p.get("year") or "",
            }
            _hydrate_imdb_from_ds(out)
            has_all = (out["imdb"] is not None and out["meta"] is not None and out["rt"] is not None)
            out["_rtDone"] = out["rt"] is not None
            out["_metaDone"] = out["meta"] is not None
            out["_complete"] = bool(has_all or (out["imdb"] is not None and (out["meta"] is not None or out["rt"] is not None)))
            _cache_set(ckey, out, ram_ttl=86400, db_ttl=86400 * (30 if has_all else 10))
            saved += 1
        time.sleep(1.2)
    return saved


def _seed_one_film(tid, en_t, yr):
    """단일 작품을 무료 소스(IMDb 데이터셋·GraphQL·RT·MC)로 시딩하고 DB에 영구 저장합니다."""
    if not tid:
        return False
    ckey = f"{_CACHE_VER}:t:{tid}"
    hit = _ram_get(ckey)
    if hit is not None and hit.get("_complete"):
        return False
    while time.time() - _LAST_USER_REQ < 4.0:
        time.sleep(1.5)
    out, pending = _parallel_race(
        ckey, str(tid), "", en_t, str(yr) if yr else "", "", DEFAULT_TMDB_KEY,
        fast_budget=1.4, skip_omdb=True, skip_paid_apis=True
    )
    if pending:
        with _RT_BG_LOCK:
            ev = _RT_BG_EVENTS.get(ckey)
        if ev:
            ev.wait(timeout=3.5)
    return True


def _boot_and_idle_seed_loop():
    """부팅 시 DB 캐시 -> RAM 일괄 적재 + IMDb 공식 데이터셋 로딩 +
       홈 노출 우선순위대로 유휴 시간 자동 축적:
       1순위: 사용자 기록(records) 인기작
       2순위: 홈 실시간/트렌드 레일(현재 상영·인기·평가 많은·한국·고평점 ~100편)
       3순위: 홈 큐레이션 덱 전체(762편, 여러 덱에 겹치는 인기작 우선)
       4순위: 퀴즈 · 3D 블루레이 가게 나머지 작품"""
    time.sleep(28.0)
    _preload_db_cache_to_ram()
    _wait_crit_idle()
    _load_imdb_dataset_sync()

    col_map, rec_tids = _load_db_seed_helpers()
    live_items = _fetch_home_live_seed_tids(DEFAULT_TMDB_KEY)

    seeded_tids = set()

    # 초고속 0단계: MDBList 배치 POST로 records + 실시간 홈 레일 + TMDB ID가 확보된 핵심 큐레이션작을 단 수 초 만에 일괄 적재!
    if _mdblist_has_seeder_budget():
        fast_tids = []
        seen_f = set()
        for t in rec_tids:
            if t and t not in seen_f:
                seen_f.add(t); fast_tids.append(t)
        for tid, _, _, _, _ in live_items:
            if tid and tid not in seen_f:
                seen_f.add(tid); fast_tids.append(tid)
        for tid, ko, en_t, yr, lg in _CURATED_SEED_LIST:
            rtid = tid or (col_map.get(f"{ko}|{yr}") if (col_map and ko and yr) else 0)
            if rtid and rtid not in seen_f:
                seen_f.add(rtid); fast_tids.append(rtid)
        try:
            _seed_batch_via_mdblist(fast_tids[:250])
        except Exception:
            pass

    # 1순위: 실제 사용자 서재(records)에서 자주 기록된 작품
    for tid in rec_tids:
        if tid in seeded_tids:
            continue
        seeded_tids.add(tid)
        _wait_crit_idle()
        try:
            if _seed_one_film(tid, "", 0):
                time.sleep(2.5)
        except Exception:
            time.sleep(3.5)

    # 2순위: 홈 피드 실시간/트렌드 레일 (~100편)
    for tid, ko, en_t, yr, lg in live_items:
        if tid in seeded_tids:
            continue
        seeded_tids.add(tid)
        _wait_crit_idle()
        try:
            if _seed_one_film(tid, en_t, yr):
                time.sleep(2.5)
        except Exception:
            time.sleep(3.5)

    # 3순위: 홈 큐레이션 덱 전체 (762편 — 다중 덱 등장 인기작 우선!)
    for tid, ko, en_t, yr, lg in _CURATED_SEED_LIST:
        try:
            rtid = tid or _resolve_curated_tmdb_id(ko, en_t, yr, lg, DEFAULT_TMDB_KEY, col_map)
            if not rtid or rtid in seeded_tids:
                continue
            seeded_tids.add(rtid)
            _wait_crit_idle()
            if _seed_one_film(rtid, en_t, yr):
                time.sleep(2.8)
        except Exception:
            time.sleep(3.5)

    # 4순위: 퀴즈 · 3D 블루레이 가게 나머지 작품
    for tid, ko, en_t, yr, lg in _EXTRA_SEED_LIST:
        if not tid or tid in seeded_tids:
            continue
        seeded_tids.add(tid)
        try:
            if _seed_one_film(tid, en_t, yr):
                time.sleep(2.8)
        except Exception:
            time.sleep(4.0)

    while True:
        time.sleep(86400 if _imdb_ds_ready() else 300)
        _load_imdb_dataset_sync()


def _boot_imdb_ds_fast():
    time.sleep(1.2)
    try:
        _preload_db_cache_to_ram()
    except Exception:
        pass
    try:
        _load_imdb_dataset_sync()
    except Exception:
        pass


if os.environ.get("CRITICS_SKIP_BOOT_DS") != "1":
    threading.Thread(target=_boot_imdb_ds_fast, daemon=True, name="imdb-ds-boot").start()
    threading.Thread(target=_boot_and_idle_seed_loop, daemon=True, name="critics-seeder").start()


@bp.route("/api/critics/status", methods=["GET"])
def critics_status():
    if (request.args.get("reload") or "").strip() == "1" and not _imdb_ds_ready():
        threading.Thread(target=_load_imdb_dataset_sync, daemon=True, name="imdb-ds-manual").start()
    with _IMDB_DS_LOCK:
        ds_cnt = len(_IMDB_DS_IDS)
        ds_loading = _IMDB_DS_LOADING
        ds_err = _IMDB_DS_ERR
    with _CACHE_LOCK:
        ram_cnt = len(_CACHE)
    with _CB_LOCK:
        mdb_rem = _MDBLIST_REMAINING
    return jsonify({
        "ok": True,
        "ver": _CACHE_VER,
        "dsCount": ds_cnt,
        "dsReady": ds_cnt > 10000,
        "dsLoading": ds_loading,
        "dsErr": ds_err,
        "mdblistAlive": not _is_mdblist_dead(),
        "mdblistRemaining": mdb_rem,
        "rapidapiAlive": not _is_rapid_dead(),
        "rapidapiHost": DEFAULT_RAPIDAPI_HOST,
        "omdbAlive": not _is_omdb_dead(DEFAULT_OMDB_KEY),
        "gqlAlive": not _is_gql_dead(),
        "mcAlive": not _is_mc_dead(),
        "ramEntries": ram_cnt,
    })


@bp.route("/api/critics/snapshot", methods=["GET"])
def critics_snapshot():
    """RAM에 적재된 전체 평론 캐시 초경량 스냅샷(ETag + 304).
       브라우저가 1회 수신하면 캐시된 모든 영화의 평론 점수가 클릭 즉시 0.000초로 표시됩니다!"""
    global _SNAP_CACHE
    with _SNAP_LOCK:
        cur_ver = _SNAP_VER
        c_ver, c_etag, c_body, c_gz = _SNAP_CACHE

    if c_body is None or c_ver != cur_ver:
        now = time.time()
        compact = {}
        with _CACHE_LOCK:
            for k, (exp, d) in _CACHE.items():
                if now > exp or not isinstance(d, dict):
                    continue
                if k.startswith(f"{_CACHE_VER}:t:"):
                    tid = k[len(_CACHE_VER) + 3:]
                elif k.startswith("t:"):
                    tid = k[2:]
                else:
                    continue
                if not tid.isdigit():
                    continue
                im = d.get("imdb")
                mc = d.get("meta")
                rt = d.get("rt")
                ra = d.get("rtAudience")
                if im is None and mc is None and rt is None:
                    continue
                compact[tid] = [
                    im,
                    mc,
                    rt,
                    ra,
                    d.get("imdbId") or "",
                    1 if d.get("_complete") else 0,
                ]
        body = json.dumps({"v": cur_ver, "m": compact}, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        etag = '"' + hashlib.md5(body).hexdigest()[:16] + '"'
        gz = gzip.compress(body, compresslevel=6)
        with _SNAP_LOCK:
            _SNAP_CACHE = (cur_ver, etag, body, gz)
        c_etag, c_body, c_gz = etag, body, gz

    headers = {"ETag": c_etag, "Cache-Control": "public, max-age=300", "Vary": "Accept-Encoding"}
    if request.headers.get("If-None-Match") == c_etag:
        return Response(status=304, headers=headers)
    if "gzip" in (request.headers.get("Accept-Encoding") or "").lower() and c_gz:
        headers["Content-Encoding"] = "gzip"
        headers["Content-Length"] = str(len(c_gz))
        return Response(c_gz, mimetype="application/json", headers=headers)
    return Response(c_body, mimetype="application/json", headers=headers)


@bp.route("/api/critics", methods=["GET"])
def get_critics():
    global _LAST_USER_REQ
    _LAST_USER_REQ = time.time()

    imdb_id = (request.args.get("imdb_id") or "").strip()
    tmdb_id = (request.args.get("tmdb_id") or "").strip()
    en_title = (request.args.get("en") or "").strip()
    year = (request.args.get("year") or "").strip()[:4]
    debug_mode = (request.args.get("debug") or "").strip() == "1"
    force_mode = ((request.args.get("force") or "").strip() == "1") or debug_mode
    fast_mode = (not force_mode) and ((request.args.get("fast") or "").strip() == "1")
    rt_only = (not force_mode) and ((request.args.get("rt_only") or "").strip() == "1")
    omdb_key = (request.args.get("omdb_key") or DEFAULT_OMDB_KEY or "").strip()
    tmdb_key = (request.args.get("tmdb_key") or DEFAULT_TMDB_KEY or "").strip()

    if tmdb_id and not tmdb_id.isdigit():
        tmdb_id = ""
    if imdb_id and not re.match(r"^tt\d+$", imdb_id):
        imdb_id = ""

    if not imdb_id and not tmdb_id and not en_title:
        return jsonify({"error": "조회할 작품 정보가 필요합니다"}), 400

    base_id = "t:%s" % tmdb_id if tmdb_id else ("i:%s" % imdb_id if imdb_id else "q:%s:%s" % (_norm_title(en_title), year))
    ckey = f"{_CACHE_VER}:{base_id}"
    legacy_key = ("t:%s" % tmdb_id) if tmdb_id else None

    if force_mode:
        # 수동 재시도(force=1): RAM 빈 캐시 제거 + GQL/MC 서킷 브레이커 해제 후 처음부터 정밀 조회
        global _GQL_DEAD_UNTIL, _MC_DEAD_UNTIL, _MDBLIST_DEAD_UNTIL, _RAPID_DEAD_UNTIL
        with _CACHE_LOCK:
            _CACHE.pop(ckey, None)
        with _CB_LOCK:
            _GQL_DEAD_UNTIL = 0.0
            _MC_DEAD_UNTIL = 0.0
            _MDBLIST_DEAD_UNTIL = 0.0
            _RAPID_DEAD_UNTIL = 0.0
        with _OMDB_DEAD_LOCK:
            _OMDB_DEAD.clear()

    if rt_only:
        with _RT_BG_LOCK:
            bg_ev = _RT_BG_EVENTS.get(ckey)
        if bg_ev is not None:
            bg_ev.wait(timeout=3.4)
            after_bg = _ram_get(ckey)
            if after_bg is not None and any(after_bg.get(k) is not None for k in ("imdb", "meta", "rt", "rtAudience")):
                return jsonify(_public_payload(after_bg, rt_pending=False))

    cached = None if force_mode else _cache_get_any(ckey, legacy_key)
    if cached is not None:
        cached = _hydrate_imdb_from_ds(dict(cached))
    if cached is not None and not any(cached.get(k) is not None for k in ("imdb", "meta", "rt", "rtAudience")):
        cached = None
    # v403: IMDb 없이 RT만 단독 저장된 오염 캐시(예: 거울 RT 40%만 저장)는 즉시 폐기하고 정밀 재조회!
    if cached is not None and cached.get("imdb") is None:
        cached = None
    if cached is not None:
        stale_imdb_only = bool(cached.get("imdb") is not None and cached.get("meta") is None and cached.get("rt") is None)
        rt_done = (not stale_imdb_only) and bool(cached.get("_rtDone") or cached.get("rt") is not None)
        meta_done = (not stale_imdb_only) and bool(cached.get("_metaDone") or cached.get("meta") is not None)
        need_rt = (not rt_done) and bool(cached.get("_en") or cached.get("_orig") or cached.get("rtUrl"))
        need_meta = (not meta_done) and bool(cached.get("imdbId") or cached.get("_en") or cached.get("_orig"))
        need_enrich = need_rt or need_meta
        if (not need_enrich) or fast_mode:
            if need_enrich and fast_mode:
                _handoff_bg_finish(ckey, cached, {}, False, False, omdb_key=omdb_key, tmdb_id=tmdb_id)
            return jsonify(_public_payload(cached, rt_pending=need_enrich))

    inflight_key = f"{ckey}:{'f' if fast_mode else 'r'}"
    wait_ev = None
    with _INFLIGHT_LOCK:
        existing = _INFLIGHT.get(inflight_key)
        if existing is not None:
            wait_ev = existing
        else:
            my_ev = threading.Event()
            _INFLIGHT[inflight_key] = my_ev

    if wait_ev is not None:
        wait_ev.wait(timeout=3.5)
        after = _ram_get(ckey)
        if after is not None:
            rt_done = bool(after.get("_rtDone") or after.get("rt") is not None)
            meta_done = bool(after.get("_metaDone") or after.get("meta") is not None)
            return jsonify(_public_payload(after, rt_pending=(fast_mode and not (rt_done and meta_done))))

    try:
        if rt_only and cached is not None:
            ev = _handoff_bg_finish(ckey, cached, {}, False, False, omdb_key=omdb_key, tmdb_id=tmdb_id)
            ev.wait(timeout=3.2)
            done_obj = _ram_get(ckey) or cached
            return jsonify(_public_payload(done_obj, rt_pending=False))

        trace_d = {} if debug_mode else None
        out, still_pending = _parallel_race(
            ckey, tmdb_id, imdb_id, en_title, year, omdb_key, tmdb_key,
            fast_budget=1.65 if fast_mode else 3.8,
            skip_omdb=False,
            trace=trace_d,
        )
        if fast_mode:
            return jsonify(_public_payload(out, rt_pending=still_pending))

        if still_pending:
            with _RT_BG_LOCK:
                ev = _RT_BG_EVENTS.get(ckey)
            if ev is not None:
                ev.wait(timeout=4.0)
            out = _ram_get(ckey) or out
        pl = _public_payload(out, rt_pending=False)
        if debug_mode:
            pl["_debug"] = {
                "en": out.get("_en"),
                "enwiki": out.get("_enwiki"),
                "mcSlug": out.get("_mcSlug"),
                "trace": trace_d,
                "dsCount": len(_IMDB_DS_IDS),
                "dsErr": _IMDB_DS_ERR,
            }
        return jsonify(pl)
    finally:
        if wait_ev is None:
            with _INFLIGHT_LOCK:
                ev = _INFLIGHT.pop(inflight_key, None)
                if ev:
                    ev.set()


def _lookup_meta_fast(tmdb_id, en_title, year, omdb_key, tmdb_key):
    tid = str(tmdb_id or "").strip()
    ck = f"{_CACHE_VER}:t:{tid}"
    mc_k = f"{_CACHE_VER}:mc:{tid}"
    if tid and tid.isdigit():
        full = _ram_get(ck)
        if full is not None:
            return {"meta": full.get("meta"), "imdb": full.get("imdb"), "rt": full.get("rt"), "imdbId": full.get("imdbId")}
        mc_hit = _ram_get(mc_k)
        if mc_hit is not None:
            return mc_hit

    tm = _fetch_tmdb_en(tid, tmdb_key, timeout=2.0) if (tid and tmdb_key) else {}
    iid = (tm.get("imdb_id") or "").strip()
    imdb_val = _imdb_dataset_rating(iid)
    meta_val = None
    if iid and not _is_gql_dead():
        gql = _fetch_imdb_graphql(iid, timeout=1.5)
        if imdb_val is None:
            imdb_val = gql.get("imdb")
        meta_val = gql.get("meta")
    res = {"meta": meta_val, "imdb": imdb_val, "rt": None, "imdbId": iid or None}
    if tid and tid.isdigit():
        _ram_set(mc_k, res, 7200 if (res["meta"] is not None or res["imdb"] is not None) else 180)
    return res


_LAST_CRIT_USER_REQ = 0.0


def _wait_crit_idle():
    for _ in range(8):
        if (time.monotonic() - _LAST_CRIT_USER_REQ) >= 4.0:
            return
        time.sleep(0.8)


@bp.route("/api/critics/batch", methods=["POST"])
def get_critics_batch():
    global _LAST_CRIT_USER_REQ
    _LAST_CRIT_USER_REQ = time.monotonic()
    body = request.get_json(silent=True) or {}
    items = body.get("items")
    if not isinstance(items, list):
        return jsonify({"ok": True, "scores": {}})

    omdb_key = (body.get("omdb_key") or DEFAULT_OMDB_KEY or "").strip()
    tmdb_key = (body.get("tmdb_key") or DEFAULT_TMDB_KEY or "").strip()

    uniq = []
    seen = set()
    for it in items:
        if not isinstance(it, dict):
            continue
        tid = str(it.get("id") or "").strip()
        if not tid or not tid.isdigit() or tid in seen:
            continue
        seen.add(tid)
        uniq.append((tid, str(it.get("en") or "").strip(), str(it.get("year") or "").strip()[:4]))
        if len(uniq) >= 20:
            break

    scores = {}
    miss_ram = []
    for tid, en, yr in uniq:
        full = _ram_get(f"{_CACHE_VER}:t:{tid}")
        if full is not None:
            scores[tid] = {"meta": full.get("meta"), "imdb": full.get("imdb"), "rt": full.get("rt"), "imdbId": full.get("imdbId")}
            continue
        mc_hit = _ram_get(f"{_CACHE_VER}:mc:{tid}")
        if mc_hit is not None:
            scores[tid] = mc_hit
            continue
        miss_ram.append((tid, en, yr))

    todo = []
    if miss_ram:
        q_keys = []
        for tid, _, _ in miss_ram:
            q_keys.append(f"{_CACHE_VER}:t:{tid}")
            q_keys.append(f"t:{tid}")
        db_hits = _db_get_many(q_keys)
        for tid, en, yr in miss_ram:
            hit = db_hits.get(f"{_CACHE_VER}:t:{tid}") or db_hits.get(f"t:{tid}")
            if hit is not None:
                _ram_set(f"{_CACHE_VER}:t:{tid}", hit, 86400)
                scores[tid] = {"meta": hit.get("meta"), "imdb": hit.get("imdb"), "rt": hit.get("rt"), "imdbId": hit.get("imdbId")}
            else:
                todo.append((tid, en, yr))

    if todo:
        rem_todo = todo[:20]
        # 1단계: MDBList 단 1회 배치 POST(~0.35s)로 최대 20편의 IMDb·메타·로튼을 한 번에 확보 + DB/RAM 캐싱!
        if DEFAULT_MDBLIST_KEY and not _is_mdblist_dead():
            mdb_map = _fetch_mdblist_batch([t for (t, _, _) in rem_todo], timeout=2.2)
            next_rem = []
            for tid, en, yr in rem_todo:
                p = mdb_map.get(tid)
                if p and any(p.get(k) is not None for k in ("imdb", "meta", "rt")):
                    out_obj = {
                        "imdbId": p.get("imdb_id") or None,
                        "imdb": p.get("imdb"),
                        "meta": p.get("meta"),
                        "rt": p.get("rt"),
                        "rtAudience": p.get("rt_audience"),
                        "rtCertified": False,
                        "rtUrl": p.get("rt_url") or None,
                        "_en": p.get("en_title") or en,
                        "_orig": "",
                        "_year": p.get("year") or yr,
                        "_rtDone": p.get("rt") is not None,
                        "_metaDone": p.get("meta") is not None,
                        "_complete": (p.get("imdb") is not None and p.get("meta") is not None and p.get("rt") is not None),
                    }
                    _hydrate_imdb_from_ds(out_obj)
                    _cache_set(f"{_CACHE_VER}:t:{tid}", out_obj, 86400 * 14)
                    scores[tid] = {"meta": out_obj["meta"], "imdb": out_obj["imdb"], "rt": out_obj["rt"], "imdbId": out_obj["imdbId"]}
                else:
                    next_rem.append((tid, en, yr))
            rem_todo = next_rem

        if rem_todo:
            futs = {_POOL.submit(_lookup_meta_fast, tid, en, yr, omdb_key, tmdb_key): tid for (tid, en, yr) in rem_todo[:10]}
            done, _ = concurrent.futures.wait(futs.keys(), timeout=2.2)
            for fut, tid in futs.items():
                if fut in done:
                    try:
                        scores[tid] = fut.result()
                    except Exception:
                        scores[tid] = {"meta": None, "imdb": None, "rt": None, "imdbId": None}
                else:
                    scores[tid] = {"meta": None, "imdb": None, "rt": None, "imdbId": None}

    return jsonify({"ok": True, "scores": scores})
