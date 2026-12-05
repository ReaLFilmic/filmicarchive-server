# mood.py — 기분·상황 문장 자연어 분석 + 큐레이션 무드 아틀라스 + TMDB 쿼리 빌더

import hashlib
import re
from flask import Blueprint, jsonify, request

bp = Blueprint("mood", __name__)

MOOD_ATLAS = [(2000, '화양연화', 'In the Mood for Love', 843, 'cn', 98, ['rain', 'night', 'lonely', 'romance', 'lingering', 'slow', 'asia', 'aesthetic', 'music'], '비 내리는 골목과 억제된 시선, 말하지 못한 감정이 오래 남는 작품'), (1994, '중경삼림', 'Chungking Express', 11104, 'cn', 102, ['night', 'lonely', 'romance', 'witty', 'asia', 'music', '90s', 'urban'], '잠 못 드는 홍콩의 밤, 쓸쓸함과 경쾌한 설렘이 교차하는 도시 로맨스'), (2001, '봄날은 간다', 'One Fine Spring Day', 0, 'ko', 106, ['lonely', 'sad', 'romance', 'lingering', 'slow', 'ko', 'spring', 'winter', 'rain'], '사랑이 식어가는 계절의 소리를 조용히 담아낸 한국 멜로의 정점'), (1998, '8월의 크리스마스', 'Christmas in August', 0, 'ko', 97, ['calm', 'sad', 'healing', 'lingering', 'slow', 'ko', 'summer', '90s', 'short'], '담담한 미소 뒤에 깊은 먹먹함이 번지는 여름날 사진관의 기록'), (2018, '콜드 워', 'Cold War', 440298, 'pl', 89, ['lonely', 'sad', 'romance', 'music', 'bw', 'europe', 'short', 'lingering', 'night'], '흑백 화면과 재즈 선율 위로 흐르는 짧고 강렬한 사랑의 연대기'), (2022, '애프터썬', 'Aftersun', 0, 'en', 102, ['sad', 'lingering', 'summer', 'sea', 'slow', 'family', 'deep', 'recent'], '빛바랜 캠코더 기억 너머로 뒤늦게 밀려오는 애틋한 파도 같은 여운'), (2019, '윤희에게', 'Moonlit Winter', 0, 'ko', 105, ['winter', 'snow', 'lonely', 'calm', 'healing', 'romance', 'ko', 'lingering', 'travel'], '눈 쌓인 오타루로 향하는 조용한 편지, 겨울밤에 꺼내 보기 좋은 위로'), (2023, '퍼펙트 데이즈', 'Perfect Days', 0, 'ja', 124, ['calm', 'healing', 'slow', 'lonely', 'music', 'ja', 'deep', 'recent', 'urban'], '반복되는 평범한 하루 속에서 나뭇잎 사이 햇살을 발견하는 고요한 치유'), (2021, '드라이브 마이 카', 'Drive My Car', 758866, 'ja', 179, ['calm', 'sad', 'lingering', 'slow', 'deep', 'ja', 'travel', 'night'], '상실을 품은 채 밤도로를 달리며 서서히 마음을 열어가는 묵직한 여운'), (2023, '사랑은 낙엽을 타고', 'Fallen Leaves', 0, 'fi', 81, ['lonely', 'calm', 'romance', 'witty', 'autumn', 'europe', 'short', 'recent'], '무표정한 유머와 쓸쓸한 다정함이 81분 안에 단정하게 담긴 가을 밤의 영화'), (2003, '사랑도 통역이 되나요?', 'Lost in Translation', 0, 'en', 102, ['night', 'lonely', 'calm', 'travel', 'urban', 'lingering', 'romance', 'slow'], '낯선 도쿄의 새벽, 잠 못 이루는 두 사람이 나누는 조용한 연대감'), (2022, '헤어질 결심', 'Decision to Leave', 705996, 'ko', 138, ['rain', 'sea', 'romance', 'mystery', 'suspense', 'lingering', 'ko', 'aesthetic', 'recent'], '안개와 파도 사이로 촘촘하게 얽히는 매혹적인 수사 멜로'), (1976, '택시 드라이버', 'Taxi Driver', 103, 'en', 114, ['night', 'lonely', 'rain', 'urban', 'dark', 'classic', '70s', 'music', 'deep'], '비 젖은 네온 불빛 아래 깊은 고독과 불면의 밤을 응시하는 걸작'), (2019, '타오르는 여인의 초상', 'Portrait of a Lady on Fire', 531428, 'fr', 122, ['sea', 'romance', 'sad', 'lingering', 'aesthetic', 'europe', 'fr', 'slow'], '바닷바람과 모닥불 소리만 남긴 채 시선으로 완성되는 황홀한 사랑'), (1984, '파리, 텍사스', 'Paris, Texas', 0, 'en', 145, ['lonely', 'sad', 'travel', 'slow', 'lingering', 'classic', '80s', 'aesthetic'], '사막의 붉은 노을과 기타 선율 속에 담긴 상실과 화해의 로드무비'), (2013, '이다', 'Ida', 0, 'pl', 82, ['winter', 'lonely', 'slow', 'bw', 'deep', 'europe', 'short', 'lingering'], '고정된 흑백 프레임 속에 차분히 스며드는 겨울의 고독과 성찰'), (1966, '페르소나', 'Persona', 0, 'sv', 85, ['deep', 'slow', 'bw', 'classic', 'europe', 'short', 'mystery', 'sea'], '인간의 내면과 가면의 경계를 파고드는 시네마의 순수한 사유'), (1979, '잠입자', 'Stalker', 1398, 'ru', 162, ['deep', 'slow', 'rain', 'sf', 'classic', '70s', 'europe', 'lingering'], '빗소리와 안개 낀 폐허를 걸으며 욕망과 믿음을 묻는 관조적 여정'), (1968, '휴일', 'A Day Off', 0, 'ko', 75, ['lonely', 'winter', 'bw', 'ko', 'classic', 'short', 'slow', 'urban'], '겨울 서울의 황량한 거리를 배회하는 청춘의 건조하고 시린 하루'), (1988, '안개 속의 풍경', 'Landscape in the Mist', 0, 'el', 127, ['rain', 'winter', 'sad', 'slow', 'travel', 'europe', 'lingering', 'deep'], '안개 낀 길 위를 묵묵히 걸어가는 남매의 시적이고 먹먹한 여정'), (2017, '고스트 스토리', 'A Ghost Story', 0, 'en', 92, ['lonely', 'sad', 'slow', 'lingering', 'deep', 'short', 'night'], '시간이 흘러도 남겨진 공간의 온기를 고요히 응시하는 명상적 드라마'), (2018, '리틀 포레스트', 'Little Forest', 0, 'ko', 103, ['healing', 'calm', 'food', 'ko', 'spring', 'summer', 'autumn', 'winter', 'light'], '지친 일상을 잠시 내려놓고 사계절의 제철 음식으로 마음을 채우는 휴식'), (2016, '패터슨', 'Paterson', 0, 'en', 118, ['calm', 'healing', 'slow', 'light', 'urban', 'lingering'], '소박한 일상과 시 한 편이 조용한 위로가 되어주는 잔잔한 일주일'), (2001, '아멜리에', 'Amélie', 0, 'fr', 122, ['healing', 'witty', 'romance', 'light', 'aesthetic', 'fr', 'europe', 'comedy'], '소소한 장난과 다정한 상상으로 일상에 색채를 입히는 파리의 동화'), (2013, '월터의 상상은 현실이 된다', 'The Secret Life of Walter Mitty', 0, 'en', 114, ['healing', 'travel', 'uplift', 'light', 'aesthetic', 'adventure', 'music'], '답답한 현실을 벗어나 아이슬란드의 광활한 바람 속으로 떠나는 해방감'), (2006, '미스 리틀 선샤인', 'Little Miss Sunshine', 0, 'en', 101, ['healing', 'comedy', 'family', 'travel', 'uplift', 'witty', 'light'], '서툴고 엉망인 가족이 노란 봉고차를 타고 달리며 전하는 유쾌한 응원'), (2021, '코다', 'CODA', 0, 'en', 111, ['healing', 'family', 'music', 'uplift', 'sad', 'youth', 'light'], '가족의 사랑과 자신의 꿈 사이에서 노래로 답하는 따뜻하고 뭉클한 성장'), (2018, '그린 북', 'Green Book', 0, 'en', 130, ['healing', 'comedy', 'travel', 'music', 'uplift', 'light', 'history'], '전혀 다른 두 남자가 여정 끝에 우정을 쌓아가는 편안하고 유쾌한 드라마'), (2013, '어바웃 타임', 'About Time', 0, 'en', 123, ['healing', 'romance', 'family', 'sad', 'uplift', 'rain', 'light'], '평범한 오늘 하루를 다시 사랑하게 만드는 다정한 시간 여행 로맨스'), (2001, '센과 치히로의 행방불명', 'Spirited Away', 129, 'ja', 125, ['anime', 'ja', 'healing', 'adventure', 'aesthetic', 'lingering', 'night', 'rain'], '신비로운 온천 마을에서 두려움을 딛고 성장하는 환상적인 모험'), (1988, '이웃집 토토로', 'My Neighbor Totoro', 0, 'ja', 86, ['anime', 'ja', 'healing', 'calm', 'summer', 'rain', 'light', 'short', 'family'], '여름 소나기 아래 우산을 건네는 순간처럼 순수한 휴식을 주는 동심'), (1989, '마녀 배달부 키키', "Kiki's Delivery Service", 0, 'ja', 103, ['anime', 'ja', 'healing', 'calm', 'youth', 'sea', 'light', 'uplift'], '슬럼프에 빠진 날 잠시 쉬어가도 괜찮다고 다독여주는 바닷가 마을의 성장기'), (2020, '소울', 'Soul', 508442, 'en', 100, ['anime', 'healing', 'music', 'deep', 'uplift', 'light', 'urban'], '거창한 목표가 아니어도 살아 숨 쉬는 순간 자체가 빛난다는 재즈빛 위로'), (2015, '인사이드 아웃', 'Inside Out', 150540, 'en', 95, ['anime', 'healing', 'sad', 'family', 'light', 'short', 'uplift'], '슬픔마저 꼭 필요한 감정이라고 다정하게 안아주는 마음의 안내서'), (2011, '미드나잇 인 파리', 'Midnight in Paris', 0, 'en', 94, ['rain', 'night', 'romance', 'witty', 'light', 'short', 'travel', 'fr', 'music'], '비 오는 파리의 자정, 낭만적인 황금시대로 걸어 들어가는 산뜻한 환상'), (2014, '아메리칸 셰프', 'Chef', 0, 'en', 114, ['food', 'healing', 'comedy', 'travel', 'music', 'light', 'uplift', 'family'], '지글거리는 쿠바 샌드위치와 신나는 음악으로 스트레스를 녹이는 푸드트럭 여행'), (2006, '카모메 식당', 'Kamome Diner', 0, 'ja', 102, ['food', 'calm', 'healing', 'slow', 'ja', 'europe', 'light'], '헬싱키의 작은 식당에서 시나몬 롤과 커피 한 잔으로 채우는 평온한 오후'), (2017, '소공녀', 'Microhabitat', 0, 'ko', 106, ['ko', 'winter', 'lonely', 'witty', 'calm', 'lingering', 'urban'], '집은 없어도 위스키와 취향만큼은 포기하지 않는 단단하고 쓸쓸한 온기'), (2019, '찬실이는 복도 많지', 'Lucky Chan-sil', 0, 'ko', 96, ['ko', 'healing', 'comedy', 'witty', 'light', 'short', 'uplift'], '인생이 잠시 멈춘 순간에도 씩씩하고 유쾌하게 다시 일어서는 따뜻한 응원'), (2019, '남매의 여름밤', 'Moving On', 0, 'ko', 105, ['ko', 'summer', 'family', 'calm', 'lingering', 'slow', 'youth'], '할아버지 댁 마당의 매미 소리와 국수 한 그릇에 담긴 여름의 기억'), (2016, '우리들', 'The World of Us', 0, 'ko', 94, ['ko', 'summer', 'sad', 'youth', 'family', 'short', 'lingering'], '관계의 서툰 상처와 마음을 투명하게 비춰주는 섬세한 여름방학의 기록'), (2004, '이터널 선샤인', 'Eternal Sunshine of the Spotless Mind', 38, 'en', 108, ['winter', 'snow', 'sad', 'romance', 'lingering', 'deep', 'sf'], '지우고 싶어도 끝내 남아버리는 사랑의 조각들을 그린 겨울 로맨스의 고전'), (2016, '라라랜드', 'La La Land', 313369, 'en', 128, ['romance', 'music', 'sad', 'lingering', 'aesthetic', 'night', 'uplift'], '꿈과 사랑이 엇갈린 찬란한 계절을 재즈 선율과 빛으로 수놓은 뮤지컬'), (2023, '패스트 라이브즈', 'Past Lives', 0, 'en', 106, ['romance', 'sad', 'lingering', 'calm', 'ko', 'urban', 'recent', 'slow'], '스쳐 지나간 인연과 선택하지 않은 삶에 조용히 작별을 고하는 먹먹한 여운'), (2016, '맨체스터 바이 더 씨', 'Manchester by the Sea', 0, 'en', 137, ['winter', 'snow', 'sad', 'lonely', 'sea', 'deep', 'lingering'], '끝내 극복되지 않는 슬픔을 억지 위로 없이 정직하게 껴안는 겨울 바다의 드라마'), (1995, '러브레터', 'Love Letter', 0, 'ja', 117, ['winter', 'snow', 'sad', 'romance', 'ja', '90s', 'lingering', 'calm'], '하얀 설원 너머로 안부를 묻는 첫사랑의 기억, 겨울이면 떠오르는 순백의 멜로'), (1995, '비포 선라이즈', 'Before Sunrise', 76, 'en', 101, ['romance', 'travel', 'night', 'youth', '90s', 'europe', 'light', 'lingering'], '빈의 밤거리를 걸으며 나누는 끝없는 대화, 설렘이 고스란히 담긴 하룻밤'), (2004, '비포 선셋', 'Before Sunset', 0, 'en', 80, ['romance', 'travel', 'fr', 'europe', 'short', 'lingering', 'calm'], '9년 만에 파리에서 다시 만난 두 사람의 80분짜리 실시간 대화'), (1988, '시네마 천국', 'Cinema Paradiso', 11216, 'it', 124, ['sad', 'healing', 'classic', '80s', 'europe', 'lingering', 'music', 'youth'], '영사기 불빛 아래 자란 소년과 마지막 필름 선물이 안기는 벅찬 눈물'), (1997, '인생은 아름다워', 'Life Is Beautiful', 0, 'it', 116, ['sad', 'family', 'history', 'war', 'comedy', '90s', 'europe', 'lingering'], '가장 어두운 시대에도 웃음으로 아들을 지켜낸 아버지의 가슴 벅찬 사랑'), (2017, '콜 미 바이 유어 네임', 'Call Me by Your Name', 0, 'en', 132, ['summer', 'romance', 'sad', 'youth', 'europe', 'aesthetic', 'lingering', 'music'], '이탈리아 북부의 나른한 햇살과 복숭아 향기 속에 번지는 첫사랑의 열병'), (2015, '캐롤', 'Carol', 0, 'en', 118, ['winter', 'romance', 'aesthetic', 'lingering', 'slow', 'music'], '1950년대 겨울 뉴욕의 눈빛과 손끝으로 완성되는 우아하고 애틋한 멜로'), (2007, '어톤먼트', 'Atonement', 0, 'en', 123, ['sad', 'romance', 'war', 'lingering', 'aesthetic', 'europe'], '한 번의 오해가 갈라놓은 연인과 끝내 되돌릴 수 없는 속죄의 비극'), (2005, '브로크백 마운틴', 'Brokeback Mountain', 0, 'en', 134, ['sad', 'romance', 'lonely', 'lingering', 'slow'], '평생 꺼내지 못한 마음을 셔츠 한 벌에 담아낸 애절한 서사'), (2023, '괴물', 'Monster', 0, 'ja', 126, ['sad', 'mystery', 'ja', 'youth', 'deep', 'lingering', 'recent'], '세 개의 시선이 겹쳐지며 마침내 드러나는 아이들의 진실과 눈물'), (2010, '시', 'Poetry', 0, 'ko', 139, ['ko', 'sad', 'deep', 'slow', 'lingering', 'calm'], '고통스러운 현실 속에서도 끝내 한 편의 시를 써 내려가는 존엄의 기록'), (1999, '박하사탕', 'Peppermint Candy', 0, 'ko', 129, ['ko', 'sad', 'deep', '90s', 'lingering', 'history'], '시간을 거슬러 오르며 무너진 청춘의 순수를 되짚는 한국 현대사의 통증'), (2018, '벌새', 'House of Hummingbird', 0, 'ko', 138, ['ko', 'youth', 'lonely', 'sad', '90s', 'lingering', 'slow'], '1994년 서울, 외로운 소녀의 세계에 조용히 스며든 작은 빛과 이별'), (2015, '매드 맥스: 분노의 도로', 'Mad Max: Fury Road', 76341, 'en', 120, ['action', 'catharsis', 'fast', 'sf', 'aesthetic', 'music'], '숨 쉴 틈 없는 사막 질주와 폭발적인 북소리로 스트레스를 단숨에 날리는 쾌감'), (2014, '존 윅', 'John Wick', 0, 'en', 101, ['action', 'catharsis', 'fast', 'crime', 'night', 'short'], '군더더기 없는 스타일리시 액션으로 머릿속 잡념을 시원하게 비워주는 복수극'), (2008, '다크 나이트', 'The Dark Knight', 155, 'en', 152, ['action', 'crime', 'thriller', 'dark', 'deep', 'fast', 'night'], '압도적인 긴장감과 철학적 딜레마가 폭발하는 히어로 범죄 스릴러의 정점'), (2010, '인셉션', 'Inception', 27205, 'en', 148, ['sf', 'action', 'thriller', 'mystery', 'fast', 'deep'], '꿈속의 꿈을 설계하는 치밀한 구조와 거대한 몰입감의 지적 블록버스터'), (2014, '위플래쉬', 'Whiplash', 244786, 'en', 106, ['music', 'catharsis', 'thriller', 'fast', 'deep', 'night'], '광기 어린 드럼 비트와 숨 막히는 대결이 마지막 순간 폭발하는 전율'), (2015, '베테랑', 'Veteran', 0, 'ko', 123, ['ko', 'action', 'crime', 'catharsis', 'comedy', 'fast'], '답답한 현실을 통쾌하게 뚫어주는 시원한 사이다 형사 액션'), (2017, '범죄도시', 'The Outlaws', 0, 'ko', 121, ['ko', 'action', 'crime', 'catharsis', 'fast'], '묵직한 타격감과 거침없는 전개로 스트레스 해소에 제격인 범죄 액션'), (2019, '극한직업', 'Extreme Job', 0, 'ko', 111, ['ko', 'comedy', 'action', 'catharsis', 'light', 'fast', 'food'], '아무 생각 없이 실컷 웃고 싶을 때 딱 맞는 쉴 틈 없는 코믹 수사극'), (2013, '신세계', 'New World', 0, 'ko', 134, ['ko', 'crime', 'thriller', 'dark', 'fast'], '피 튀기는 권력 암투와 차가운 브로맨스가 묵직하게 꽂히는 한국 누아르'), (2006, '타짜', 'Tazza: The High Rollers', 0, 'ko', 139, ['ko', 'crime', 'catharsis', 'witty', 'fast'], '찰진 대사와 현란한 리듬으로 시간 가는 줄 모르고 빠져드는 도박 활극'), (2017, '베이비 드라이버', 'Baby Driver', 0, 'en', 113, ['action', 'music', 'fast', 'catharsis', 'crime', 'light'], '플레이리스트 박자에 맞춰 도로를 가르는 경쾌하고 세련된 카 체이싱'), (2022, '탑건: 매버릭', 'Top Gun: Maverick', 361743, 'en', 130, ['action', 'catharsis', 'uplift', 'fast', 'recent'], '스크린을 뚫고 나오는 비행 쾌감과 벅찬 성취감을 안겨주는 정통 블록버스터'), (2014, '엣지 오브 투모로우', 'Edge of Tomorrow', 137113, 'en', 113, ['sf', 'action', 'fast', 'catharsis', 'witty'], '죽고 깨어나며 점점 강해지는 쾌속 타임루프 SF 액션'), (2015, '킹스맨: 시크릿 에이전트', 'Kingsman: The Secret Service', 0, 'en', 129, ['action', 'comedy', 'catharsis', 'fast', 'witty', 'europe'], '신사의 슈트 차림으로 시원하게 판을 뒤집는 발칙하고 화끈한 스파이 액션'), (2003, '올드보이', 'Oldboy', 670, 'ko', 120, ['ko', 'thriller', 'mystery', 'dark', 'action', 'deep'], '충격적인 반전과 뜨거운 복수의 미학이 휘몰아치는 한국 스릴러의 이정표'), (2016, '부산행', 'Train to Busan', 0, 'ko', 118, ['ko', 'action', 'thriller', 'fast', 'sad'], '달리는 열차 안에서 한순간도 눈을 뗄 수 없는 긴박한 생존 질주'), (2000, '글래디에이터', 'Gladiator', 98, 'en', 155, ['action', 'history', 'catharsis', 'sad', 'war'], '장엄한 서사와 비장한 복수가 가슴을 뜨겁게 울리는 대서사극'), (2019, '기생충', 'Parasite', 496243, 'ko', 132, ['ko', 'thriller', 'witty', 'dark', 'deep', 'fast', 'rain'], '웃음으로 시작해 서늘한 긴장과 충격으로 치닫는 완벽한 계급 우화'), (2003, '살인의 추억', 'Memories of Murder', 11423, 'ko', 131, ['ko', 'crime', 'mystery', 'thriller', 'rain', 'dark', 'lingering'], '비 오는 밤의 서늘한 공기와 끝내 풀리지 않는 여운을 남기는 수사극'), (2000, '메멘토', 'Memento', 0, 'en', 113, ['mystery', 'thriller', 'deep', 'dark', 'fast'], '기억을 거꾸로 조립하며 관객의 뒤통수를 치는 치밀한 퍼즐 스릴러'), (2010, '셔터 아일랜드', 'Shutter Island', 0, 'en', 138, ['mystery', 'thriller', 'dark', 'sea', 'rain', 'deep'], '안개 낀 외딴섬 정신병원에서 진실과 환상이 뒤엉키는 압도적 반전극'), (1995, '세븐', 'Se7en', 807, 'en', 127, ['crime', 'thriller', 'mystery', 'rain', 'dark', '90s', 'night'], '끝없이 비가 내리는 도시에서 7대 죄악을 쫓는 숨 막히는 범죄 스릴러'), (2007, '조디악', 'Zodiac', 0, 'en', 157, ['crime', 'mystery', 'thriller', 'deep', '70s', 'dark'], '집요한 추적의 강박을 차갑고 정교하게 쌓아 올린 실화 미스터리'), (2013, '프리즈너스', 'Prisoners', 0, 'en', 153, ['thriller', 'mystery', 'crime', 'dark', 'rain', 'winter'], '어두운 겨울 하늘 아래 도덕의 한계까지 몰아붙이는 묵직한 서스펜스'), (2014, '나를 찾아줘', 'Gone Girl', 0, 'en', 149, ['thriller', 'mystery', 'dark', 'witty', 'fast'], '결혼의 이면과 언론의 광기를 날카롭게 비트는 중독성 강한 심리전'), (2001, '멀홀랜드 드라이브', 'Mulholland Drive', 0, 'en', 147, ['mystery', 'deep', 'night', 'dark', 'aesthetic', 'thriller'], '할리우드의 꿈과 악몽이 미로처럼 얽히는 매혹적인 초현실 미스터리'), (1960, '싸이코', 'Psycho', 539, 'en', 109, ['thriller', 'horror', 'mystery', 'bw', 'classic', 'rain', 'night'], '서스펜스의 문법을 새로 쓴 히치콕의 서늘한 흑백 심리 스릴러'), (1958, '현기증', 'Vertigo', 426, 'en', 128, ['mystery', 'thriller', 'romance', 'classic', 'deep', 'aesthetic'], '집착과 환상 속으로 빠져드는 최면 같은 시선, 영화사의 영원한 미스터리'), (1954, '이창', 'Rear Window', 567, 'en', 112, ['mystery', 'thriller', 'classic', 'summer', 'witty', 'night'], '창문 너머 이웃을 지켜보는 것만으로 극한의 긴장을 뽑아내는 밀실 서스펜스'), (2018, '버닝', 'Burning', 491584, 'ko', 148, ['ko', 'mystery', 'slow', 'deep', 'lonely', 'lingering', 'autumn'], '노을빛 아래 보이지 않는 진실을 둘러싸고 서서히 조여오는 미스터리'), (2016, '아가씨', 'The Handmaiden', 290098, 'ko', 145, ['ko', 'thriller', 'romance', 'mystery', 'aesthetic', 'witty'], '속고 속이는 반전과 황홀한 미장센이 어우러진 매혹적인 스릴러'), (2023, '추락의 해부', 'Anatomy of a Fall', 0, 'fr', 151, ['mystery', 'thriller', 'deep', 'winter', 'snow', 'fr', 'europe', 'recent'], '눈 덮인 산장의 추락 사건을 통해 관계의 균열을 해부하는 날카로운 법정극'), (2019, '나이브스 아웃', 'Knives Out', 0, 'en', 130, ['mystery', 'comedy', 'witty', 'fast', 'light', 'autumn'], '무겁지 않고 재치 넘치는 대화로 끝까지 흥미진진한 현대판 추리극'), (2017, '겟 아웃', 'Get Out', 419430, 'en', 104, ['thriller', 'horror', 'mystery', 'witty', 'fast', 'dark'], '기묘한 불쾌감과 날카로운 풍자가 소름 돋는 반전으로 이어지는 수작'), (1997, '큐어', 'Cure', 0, 'ja', 111, ['horror', 'mystery', 'thriller', 'dark', 'ja', '90s', 'slow', 'night'], '잔인한 장치 없이 정적과 최면만으로 등골을 서늘하게 만드는 심리 공포'), (2016, '곡성', 'The Wailing', 293670, 'ko', 156, ['ko', 'horror', 'mystery', 'thriller', 'rain', 'dark'], '빗소리 가득한 산골 마을에서 의심과 공포가 폭주하는 한국 오컬트의 정점'), (2024, '파묘', 'Exhuma', 0, 'ko', 134, ['ko', 'horror', 'mystery', 'thriller', 'fast', 'recent'], '풍수지리와 굿판의 리듬으로 몰입감을 끌어올리는 오컬트 미스터리'), (2018, '유전', 'Hereditary', 493922, 'en', 127, ['horror', 'dark', 'family', 'night', 'thriller'], '가족의 비극을 집요하고 서늘하게 조여오는 현대 오컬트 호러의 문제작'), (2019, '미드소마', 'Midsommar', 530385, 'en', 148, ['horror', 'summer', 'aesthetic', 'dark', 'europe', 'thriller'], '눈부신 백야의 꽃밭에서 펼쳐지는 기묘하고 섬뜩한 대낮의 공포'), (2015, '더 위치', 'The Witch', 0, 'en', 92, ['horror', 'dark', 'slow', 'winter', 'short', 'night'], '어두운 숲 가장자리에서 서서히 스며드는 고딕 민속 호러'), (1980, '샤이닝', 'The Shining', 694, 'en', 146, ['horror', 'winter', 'snow', 'classic', '80s', 'dark', 'thriller'], '눈에 고립된 거대한 호텔에서 광기가 깨어나는 스탠리 큐브릭의 공포 걸작'), (2008, '렛 미 인', 'Let the Right One In', 0, 'sv', 114, ['horror', 'winter', 'snow', 'lonely', 'romance', 'europe', 'night', 'lingering'], '눈 내리는 스웨덴의 밤, 외로운 두 아이가 나누는 시리고 서늘한 동화'), (1979, '에이리언', 'Alien', 348, 'en', 117, ['horror', 'sf', 'thriller', 'dark', 'classic', '70s', 'night'], '아무도 비명을 들을 수 없는 깊은 우주선 안의 숨 막히는 생존 공포'), (2014, '그랜드 부다페스트 호텔', 'The Grand Budapest Hotel', 120467, 'en', 99, ['comedy', 'witty', 'aesthetic', 'light', 'europe', 'winter', 'short'], '파스텔톤 대칭 미학 속에 유쾌하고 아련한 모험을 담은 동화 같은 걸작'), (2012, '프란시스 하', 'Frances Ha', 0, 'en', 86, ['youth', 'comedy', 'witty', 'bw', 'light', 'short', 'urban', 'healing'], '서툴고 불안해도 뉴욕 거리를 신나게 뛰어가는 청춘의 흑백 스케치'), (1998, '트루먼 쇼', 'The Truman Show', 37165, 'en', 103, ['comedy', 'witty', 'deep', 'uplift', '90s', 'light', 'sf'], '유쾌한 설정 너머로 자유와 진짜 삶의 의미를 묻는 따뜻한 풍자극'), (2003, '스쿨 오브 락', 'School of Rock', 0, 'en', 109, ['comedy', 'music', 'uplift', 'light', 'youth', 'catharsis'], '무기력한 기분을 단번에 깨워주는 신나는 록 사운드와 유쾌한 에너지'), (2016, '싱 스트리트', 'Sing Street', 0, 'en', 106, ['music', 'youth', 'romance', 'uplift', '80s', 'europe', 'light'], '좋아하는 마음 하나로 밴드를 꾸려 노래하는 눈부신 청춘의 성장기'), (2007, '원스', 'Once', 0, 'en', 86, ['music', 'romance', 'calm', 'lingering', 'europe', 'short', 'urban'], '더블린 거리에서 기타와 피아노로 마음을 나누는 담백한 음악 로맨스'), (2009, '500일의 썸머', '500 Days of Summer', 0, 'en', 95, ['romance', 'comedy', 'witty', 'youth', 'light', 'short', 'music'], '설렘과 이별의 온도차를 감각적인 음악과 위트로 풀어낸 현실 로맨스'), (1999, '노팅 힐', 'Notting Hill', 0, 'en', 124, ['romance', 'comedy', 'light', '90s', 'europe', 'healing'], '런던의 작은 서점에서 시작되는 포근하고 기분 좋은 클래식 로코'), (2003, '러브 액츄얼리', 'Love Actually', 0, 'en', 135, ['winter', 'snow', 'romance', 'comedy', 'healing', 'light', 'europe'], '겨울 연말 공기가 그리워질 때 꺼내 보는 여러 빛깔의 사랑 이야기'), (1986, '스탠 바이 미', 'Stand by Me', 0, 'en', 89, ['summer', 'youth', 'travel', '80s', 'lingering', 'short', 'classic'], '여름 철길을 함께 걸었던 어린 시절의 우정과 아련한 성장의 기억'), (2019, '엑시트', 'Exit', 0, 'ko', 103, ['ko', 'action', 'comedy', 'catharsis', 'fast', 'light'], '긴장감과 웃음을 동시에 잡으며 답답함 없이 끝까지 달리는 재난 탈출극'), (2013, '족구왕', 'The King of Jokgu', 0, 'ko', 104, ['ko', 'comedy', 'youth', 'witty', 'uplift', 'light'], '스펙 경쟁 대신 족구장 위에서 반짝이는 유쾌하고 사랑스러운 청춘 코미디'), (2023, '블루 자이언트', 'Blue Giant', 0, 'ja', 120, ['anime', 'ja', 'music', 'uplift', 'catharsis', 'youth', 'recent'], '온몸을 던져 색소폰을 불어대는 뜨거운 재즈의 열기와 벅찬 전율'), (2014, '인터스텔라', 'Interstellar', 157336, 'en', 169, ['sf', 'deep', 'sad', 'family', 'music', 'aesthetic'], '광활한 우주의 경이로움과 시공간을 넘는 그리움이 교차하는 SF 대서사'), (2016, '컨택트', 'Arrival', 329865, 'en', 116, ['sf', 'deep', 'calm', 'lingering', 'sad', 'mystery'], '언어와 시간의 의미를 조용하고 아름답게 풀어내는 지적인 SF 드라마'), (2017, '블레이드 러너 2049', 'Blade Runner 2049', 335984, 'en', 164, ['sf', 'rain', 'night', 'lonely', 'slow', 'aesthetic', 'deep', 'urban'], '비와 네온, 거대한 고독 속에서 인간의 조건을 묻는 압도적 영상미'), (1968, '2001: 스페이스 오디세이', '2001: A Space Odyssey', 62, 'en', 149, ['sf', 'deep', 'slow', 'classic', 'aesthetic', 'music'], '침묵의 우주 속에서 인류의 기원과 미래를 사유하는 압도적 시네마 체험'), (2013, '그녀', 'Her', 152601, 'en', 126, ['sf', 'romance', 'lonely', 'night', 'calm', 'lingering', 'urban', 'aesthetic'], '따뜻한 색감 속에 현대인의 외로움과 사랑의 본질을 녹여낸 미래 로맨스'), (1999, '매트릭스', 'The Matrix', 603, 'en', 136, ['sf', 'action', 'deep', 'fast', '90s', 'catharsis'], '현실의 경계를 뒤흔드는 철학적 질문과 혁명적 액션의 완벽한 결합'), (2022, '에브리씽 에브리웨어 올 앳 원스', 'Everything Everywhere All at Once', 0, 'en', 139, ['sf', 'comedy', 'family', 'action', 'healing', 'sad', 'witty', 'recent'], '기상천외한 멀티버스 난장 끝에 다정한 가족애와 위로로 착지하는 에너지'), (2023, '오펜하이머', 'Oppenheimer', 872585, 'en', 180, ['deep', 'history', 'thriller', 'fast', 'bw', 'recent'], '천재의 야망과 시대의 죄책감을 숨 가쁜 편집으로 몰아치는 거대한 인물극'), (2021, '듄', 'Dune', 438631, 'en', 155, ['sf', 'aesthetic', 'adventure', 'deep', 'slow', 'music'], '광활한 사막의 사운드와 장엄한 스케일에 온전히 압도되는 SF 서사시'), (2007, '노인을 위한 나라는 없다', 'No Country for Old Men', 6977, 'en', 122, ['crime', 'thriller', 'deep', 'dark', 'slow', 'lingering'], '음악 없는 정적 속에서 무자비한 운명의 무게를 응시하는 걸작 스릴러'), (2007, '데어 윌 비 블러드', 'There Will Be Blood', 0, 'en', 158, ['deep', 'dark', 'history', 'slow', 'lingering'], '인간의 탐욕과 고독을 화산처럼 분출하는 압도적 연기와 미장센'), (2012, '아무르', 'Amour', 0, 'fr', 127, ['deep', 'sad', 'slow', 'fr', 'europe', 'lingering', 'romance'], '삶의 마지막 계절 앞에서 사랑과 존엄을 정면으로 마주하는 묵직한 걸작'), (2011, '씨민과 나데르의 별거', 'A Separation', 0, 'fa', 123, ['deep', 'mystery', 'family', 'lingering', 'asia'], '누구도 완전히 악하지 않은 현실의 딜레마를 스릴러처럼 팽팽하게 엮은 걸작'), (2023, '존 오브 인터레스트', 'The Zone of Interest', 0, 'de', 105, ['deep', 'dark', 'history', 'war', 'slow', 'europe', 'recent'], '평온한 정원 담장 너머의 소리로 악의 평범성을 서늘하게 폭로하는 문제작'), (2019, '1917', '1917', 530915, 'en', 119, ['war', 'action', 'thriller', 'fast', 'history', 'aesthetic'], '전장을 가로지르는 원테이크의 긴박감과 처절한 몰입감')]

MOOD_RULES = {
    "rain": {
        "label": "비 오는 날",
        "words": ["비 오", "비오", "장마", "빗소리", "우산", "비내리", "비 내리", "흐린 날", "흐린날", "안개", "촉촉"],
        "genres": [],
    },
    "winter": {
        "label": "겨울 · 눈",
        "words": ["겨울", "눈 오", "눈오", "눈 내리", "추운", "춥", "크리스마스", "연말", "찬 바람", "찬바람", "설원", "시린"],
        "genres": [],
    },
    "summer": {
        "label": "여름 · 청량",
        "words": ["여름", "더운", "덥", "바캉스", "휴가", "청량", "초록", "매미", "여름밤", "여름 밤", "햇살"],
        "genres": [],
    },
    "autumn": {
        "label": "가을 · 노을",
        "words": ["가을", "낙엽", "단풍", "노을", "선선"],
        "genres": [],
    },
    "spring": {
        "label": "봄 · 산뜻함",
        "words": ["봄날", "봄바람", "벚꽃", "새학기", "산뜻", "포근한 봄"],
        "genres": [],
    },
    "sea": {
        "label": "바다 · 파도",
        "words": ["바다", "파도", "해변", "바닷가", "항구"],
        "genres": [],
    },
    "night": {
        "label": "심야 · 새벽",
        "words": ["새벽", "심야", "밤에", "밤 ", "야밤", "잠 안", "잠이 안", "불면", "늦은 밤", "자정", "혼술", "밤샘"],
        "genres": [],
    },
    "lonely": {
        "label": "쓸쓸함 · 고독",
        "words": ["쓸쓸", "외로", "고독", "혼자", "공허", "허전", "우울", "무기력", "허무", "적막", "센치", "센티", "울적", "처지"],
        "genres": [18],
    },
    "sad": {
        "label": "먹먹함 · 눈물",
        "words": ["울고", "눈물", "슬픈", "슬프", "먹먹", "애절", "아련", "그리움", "그립", "이별", "헤어", "상실", "가슴 아", "비극", "뭉클", "펑펑"],
        "genres": [18],
    },
    "healing": {
        "label": "위로 · 힐링",
        "words": ["위로", "힐링", "따뜻", "포근", "치유", "지쳤", "지친", "지칠", "힘들", "힘든", "번아웃", "피곤", "쉬고", "마음 편", "다정", "온기", "편안"],
        "genres": [18, 35],
    },
    "calm": {
        "label": "잔잔한 분위기",
        "words": ["잔잔", "조용", "평온", "차분", "담담", "고요", "소소", "일상", "나른"],
        "genres": [18],
    },
    "slow": {
        "label": "슬로우 · 관조",
        "words": ["느린", "느긋", "슬로우", "관조", "정적", "여유", "천천히", "서서히"],
        "genres": [18],
    },
    "lingering": {
        "label": "긴 여운",
        "words": ["여운", "오래 남", "생각나", "곱씹", "아름다운", "시적", "감성"],
        "genres": [18],
    },
    "romance": {
        "label": "로맨스 · 설렘",
        "words": ["사랑", "로맨스", "로맨틱", "설레", "설렘", "두근", "연애", "멜로", "첫사랑", "짝사랑", "달달", "연인", "애틋"],
        "genres": [10749],
    },
    "catharsis": {
        "label": "통쾌함 · 스트레스 해소",
        "words": ["통쾌", "시원", "사이다", "스트레스", "짜증", "화나", "열받", "답답", "화끈", "박진감", "속 시원", "속시원", "폭발", "짜릿", "복수"],
        "genres": [28, 53],
    },
    "action": {
        "label": "액션 · 질주",
        "words": ["액션", "격투", "총격", "싸움", "질주", "블록버스터", "화려한", "스케일", "전투"],
        "genres": [28],
    },
    "fast": {
        "label": "빠른 몰입감",
        "words": ["몰입", "빠른", "속도감", "지루하지", "시간 순삭", "눈을 뗄", "긴박", "쫄깃", "흥미진진"],
        "genres": [53, 28],
    },
    "comedy": {
        "label": "유쾌 · 코미디",
        "words": ["웃고", "웃긴", "웃음", "코미디", "코믹", "유쾌", "재밌", "기분 전환", "기분전환", "신나", "빵 터", "킬링타임", "병맛"],
        "genres": [35],
    },
    "light": {
        "label": "가볍고 산뜻하게",
        "words": ["가볍", "부담 없", "부담없", "아무 생각", "생각 없이", "멍하니", "편하게", "산뜻", "밝은", "기분 좋"],
        "genres": [35],
    },
    "witty": {
        "label": "위트 · 감각적",
        "words": ["위트", "재치", "센스", "세련", "감각적", "톡톡", "풍자", "블랙 코미디", "블랙코미디"],
        "genres": [35],
    },
    "uplift": {
        "label": "응원 · 벅참",
        "words": ["응원", "용기", "동기부여", "희망", "벅찬", "벅차", "도전", "열정", "꿈", "성장", "다시 시작"],
        "genres": [18],
    },
    "mystery": {
        "label": "미스터리 · 반전",
        "words": ["반전", "추리", "미스터리", "두뇌", "퍼즐", "수사", "범인", "비밀", "의문", "추적"],
        "genres": [9648, 53],
    },
    "thriller": {
        "label": "서스펜스 · 긴장감",
        "words": ["스릴러", "스릴", "긴장", "서스펜스", "심리전", "손에 땀", "조여오", "불안"],
        "genres": [53],
    },
    "crime": {
        "label": "범죄 · 누아르",
        "words": ["범죄", "누아르", "느와르", "마피아", "조폭", "형사", "도박", "강도"],
        "genres": [80],
    },
    "horror": {
        "label": "호러 · 오컬트",
        "words": ["무서운", "무섭", "공포", "호러", "오컬트", "귀신", "소름", "섬뜩", "오싹", "기괴", "악령", "좀비"],
        "genres": [27],
    },
    "dark": {
        "label": "어둡고 서늘한 톤",
        "words": ["어두운", "어둡", "서늘", "차가운", "암울", "묵직", "무거운", "무겁", "처절", "광기"],
        "genres": [53, 80],
    },
    "deep": {
        "label": "깊은 사유 · 철학",
        "words": ["깊은", "깊이", "철학", "사유", "생각할", "생각에 잠", "의미", "인생", "본질", "예술", "아트하우스", "묵직한", "질문", "난해"],
        "genres": [18],
    },
    "sf": {
        "label": "SF · 우주 · 미래",
        "words": ["우주", "sf", "에스에프", "미래", "외계", "시간 여행", "타임루프", "인공지능", "사이버펑크", "디스토피아", "멀티버스"],
        "genres": [878],
    },
    "music": {
        "label": "음악 · 재즈 · OST",
        "words": ["음악", "재즈", "뮤지컬", "노래", "밴드", "피아노", "드럼", "ost", "선율", "사운드"],
        "genres": [10402],
    },
    "travel": {
        "label": "여행 · 로드무비",
        "words": ["여행", "떠나", "로드무비", "기차", "이국", "도망", "낯선 곳", "파리", "도쿄", "유럽 여행"],
        "genres": [12],
    },
    "food": {
        "label": "음식 · 요리",
        "words": ["음식", "요리", "먹방", "배고", "식당", "커피", "술", "와인", "밥"],
        "genres": [],
    },
    "family": {
        "label": "가족 · 온기",
        "words": ["가족", "부모", "엄마", "아빠", "어린 시절", "어린시절", "아이"],
        "genres": [10751, 18],
    },
    "youth": {
        "label": "청춘 · 성장",
        "words": ["청춘", "학교", "학생", "성장", "첫사랑", "20대", "스무", "여름방학", "방황"],
        "genres": [18],
    },
    "aesthetic": {
        "label": "압도적 영상미",
        "words": ["영상미", "색감", "예쁜", "미장센", "시각", "눈이 즐", "아름다운 화면", "촬영"],
        "genres": [],
    },
    "bw": {
        "label": "흑백 · 모노크롬",
        "words": ["흑백", "모노크롬", "무채색"],
        "genres": [],
    },
    "classic": {
        "label": "고전 · 클래식",
        "words": ["고전", "클래식", "옛날", "올드", "레트로", "명작"],
        "genres": [],
    },
    "anime": {
        "label": "애니메이션",
        "words": ["애니", "지브리", "픽사", "만화", "동화"],
        "genres": [16],
    },
    "war": {
        "label": "전쟁 · 역사",
        "words": ["전쟁", "역사", "시대극", "실화", "세계대전"],
        "genres": [10752, 36],
    },
    "urban": {
        "label": "도시의 정서",
        "words": ["도시", "서울", "뉴욕", "도쿄", "네온", "퇴근", "지하철"],
        "genres": [],
    },
}

NEGATION_PATTERNS = [
    ("horror", [r"(안|않|말고|빼고|없는)\s*(무섭|무서운|공포|호러|잔인|오싹)", r"(무섭|공포|호러|잔인)[가-힣]*\s*(지\s*않|않은|않고|말고|싫)"]),
    ("dark",   [r"(안|않|말고|너무)\s*(무겁|무거운|어둡|어두운|암울)", r"(무겁|어둡|암울|무거)[가-힣]*\s*(지\s*않|않은|않고|말고|싫)"]),
    ("sad",    [r"(안|않|말고)\s*(슬프|슬픈|우울|눈물)", r"(슬프|슬픈|우울)[가-힣]*\s*(지\s*않|않은|않고|말고|싫)"]),
    ("lonely", [r"(안|않|말고)\s*(우울|쓸쓸)", r"(우울|쓸쓸)[가-힣]*\s*(지\s*않|않은|않고|말고|싫)"]),
    ("slow",   [r"(안|않|말고)\s*(지루|느린)", r"(지루|느리)[가-힣]*\s*(지\s*않|않은|않고|말고|싫)"]),
]

LANG_PATTERNS = [
    ("ko", "한국 영화", ["한국", "국내", "국산", "우리나라"]),
    ("ja", "일본 영화", ["일본", "재팬", "도쿄", "오타루", "지브리"]),
    ("fr", "프랑스 영화", ["프랑스", "파리", "누벨바그"]),
    ("cn", "홍콩 영화", ["홍콩", "왕가위"]),
    ("it", "이탈리아 영화", ["이탈리아", "로마"]),
    ("en", "영미권 영화", ["미국", "할리우드", "영국", "런던", "뉴욕"]),
]


def _seeded_jitter(tid_or_title, salt):
    h = hashlib.md5(f"{tid_or_title}:{salt}".encode("utf-8")).hexdigest()
    return (int(h[:8], 16) / 0xFFFFFFFF) - 0.5


def parse_mood_sentence(raw_text):
    text = str(raw_text or "").strip()
    low = text.lower()

    negated = set()
    for tag, pats in NEGATION_PATTERNS:
        for pat in pats:
            if re.search(pat, low):
                negated.add(tag)
                break

    scores = {}
    matched_labels = []

    for tag, rule in MOOD_RULES.items():
        if tag in negated:
            continue
        hits = 0
        for w in rule["words"]:
            if w in low:
                hits += 1
        if hits > 0:
            scores[tag] = scores.get(tag, 0) + min(3, hits) * 2.4
            matched_labels.append((scores[tag], tag, rule["label"]))

    if "dark" in negated or "sad" in negated or "lonely" in negated:
        scores["light"] = scores.get("light", 0) + 1.4
        scores["healing"] = scores.get("healing", 0) + 1.2
    if "slow" in negated:
        scores["fast"] = scores.get("fast", 0) + 1.6

    want_lang = ""
    lang_label = ""
    for code, lbl, kws in LANG_PATTERNS:
        if any(k in low for k in kws):
            want_lang = code
            lang_label = lbl
            if code in ("ko", "ja", "fr"):
                scores[code] = scores.get(code, 0) + 2.5
            break
    if any(k in low for k in ["유럽", "북유럽", "프랑스", "이탈리아"]):
        scores["europe"] = scores.get("europe", 0) + 1.8

    max_runtime = 0
    m_rt = re.search(r"(\d{2,3})\s*분", low)
    if m_rt:
        rt_v = int(m_rt.group(1))
        if 60 <= rt_v <= 140:
            max_runtime = rt_v
            scores["short"] = scores.get("short", 0) + 2.2
    elif any(k in low for k in ["짧은", "짧게", "1시간 반", "한 시간 반", "부담 없이", "부담없이"]):
        max_runtime = 100
        scores["short"] = scores.get("short", 0) + 2.0

    era_from, era_to, era_label = "", "", ""
    if any(k in low for k in ["60년대", "1960"]):
        era_from, era_to, era_label = "1960-01-01", "1969-12-31", "1960년대"
    elif any(k in low for k in ["70년대", "1970"]):
        era_from, era_to, era_label = "1970-01-01", "1979-12-31", "1970년대"
        scores["70s"] = scores.get("70s", 0) + 2.5
    elif any(k in low for k in ["80년대", "1980"]):
        era_from, era_to, era_label = "1980-01-01", "1989-12-31", "1980년대"
        scores["80s"] = scores.get("80s", 0) + 2.5
    elif any(k in low for k in ["90년대", "1990"]):
        era_from, era_to, era_label = "1990-01-01", "1999-12-31", "1990년대"
        scores["90s"] = scores.get("90s", 0) + 2.5
    elif any(k in low for k in ["2000년대"]):
        era_from, era_to, era_label = "2000-01-01", "2009-12-31", "2000년대"
    elif any(k in low for k in ["2010년대"]):
        era_from, era_to, era_label = "2010-01-01", "2019-12-31", "2010년대"
    elif any(k in low for k in ["최근", "요즘", "신작", "2020년대"]):
        era_from, era_to, era_label = "2020-01-01", "2026-12-31", "2020년대"
        scores["recent"] = scores.get("recent", 0) + 2.2
    elif "classic" in scores:
        era_to, era_label = "1989-12-31", "고전 명작"

    if not scores:
        if any(k in low for k in ["심심", "뭐 보", "뭐보", "추천", "그냥"]):
            scores = {"witty": 1.6, "fast": 1.4, "healing": 1.2}
        else:
            scores = {"lingering": 1.6, "calm": 1.4, "deep": 1.2}

    matched_labels.sort(key=lambda x: -x[0])
    tags = []
    for _, _t, lbl in matched_labels:
        if lbl not in tags:
            tags.append(lbl)
    if lang_label and lang_label not in tags:
        tags.append(lang_label)
    if era_label and era_label not in tags:
        tags.append(era_label)
    if max_runtime and f"{max_runtime}분 이내" not in tags:
        tags.append(f"{max_runtime}분 이내")
    if "horror" in negated:
        tags.append("공포 제외")
    if "dark" in negated:
        tags.append("무거운 분위기 제외")
    if not tags:
        tags = ["오늘의 분위기", "여운 있는 추천"]
    tags = tags[:5]

    genre_scores = {}
    for tag, w in scores.items():
        rule = MOOD_RULES.get(tag)
        if not rule:
            continue
        for gid in rule.get("genres") or []:
            genre_scores[gid] = genre_scores.get(gid, 0.0) + w

    sorted_g = sorted(genre_scores.items(), key=lambda x: -x[1])
    top_genres = [str(g) for g, _ in sorted_g[:2]]

    without_g = ["10770"]
    if "horror" in negated or ("horror" not in scores and ("healing" in scores or "light" in scores or "comedy" in scores)):
        without_g.append("27")
    if "anime" not in scores and ("dark" in scores or "crime" in scores or "thriller" in scores):
        without_g.append("16")

    discover = {
        "sort": "vote_average.desc",
        "minVotes": 350 if want_lang else 900,
        "minAvg": 7.1 if want_lang else 7.3,
        "withoutGenres": ",".join(without_g),
    }
    if top_genres:
        discover["genre"] = ",".join(top_genres) if len(top_genres) == 1 else "|".join(top_genres)
    if want_lang:
        discover["lang"] = want_lang
    if era_from:
        discover["from"] = era_from
    if era_to:
        discover["to"] = era_to
    if max_runtime:
        discover["maxRuntime"] = max_runtime

    if len(tags) >= 2:
        summary = f"{tags[0]} · {tags[1]} 결에 어울리는 작품들을 추렸습니다."
    else:
        summary = f"{tags[0]} 분위기에 어울리는 작품들을 골랐습니다."

    return {
        "scores": scores,
        "negated": negated,
        "tags": tags,
        "summary": summary,
        "want_lang": want_lang,
        "max_runtime": max_runtime,
        "era_from": era_from,
        "era_to": era_to,
        "discover": discover,
    }


@bp.route("/api/mood-recommend", methods=["POST"])
def api_mood_recommend():
    """기분·상황 문장을 분석해 무드 아틀라스 매칭 + TMDB 보조 쿼리를 반환합니다."""
    body = request.get_json(silent=True) or {}
    text = str(body.get("text") or "").strip()[:300]
    if len(text) < 2:
        return jsonify({"ok": False, "error": "기분이나 상황을 두 글자 이상 적어 주세요"}), 400

    salt = int(body.get("salt") or 0)
    raw_ex = body.get("exclude_ids") or []
    ex_ids = set()
    for x in raw_ex:
        try:
            ex_ids.add(int(x))
        except Exception:
            pass

    parsed = parse_mood_sentence(text)
    scores = parsed["scores"]
    negated = parsed["negated"]
    want_lang = parsed["want_lang"]
    max_rt = parsed["max_runtime"]
    era_from_y = int(parsed["era_from"][:4]) if parsed["era_from"] else 0
    era_to_y = int(parsed["era_to"][:4]) if parsed["era_to"] else 0

    ranked = []
    for yr, ko, en, tid, lang, rt, mtags, reason in MOOD_ATLAS:
        if tid and tid in ex_ids:
            continue
        tset = set(mtags)
        if negated & tset:
            continue

        sc = 0.0
        matched_cnt = 0
        for tg, w in scores.items():
            if tg in tset:
                sc += w
                matched_cnt += 1

        if want_lang and lang == want_lang:
            sc += 3.0
        elif want_lang and lang != want_lang:
            sc -= 1.5

        if max_rt:
            if rt <= max_rt:
                sc += 2.2
            elif rt > max_rt + 20:
                sc -= 2.5

        if era_from_y and yr < era_from_y:
            sc -= 1.8
        if era_to_y and yr > era_to_y:
            sc -= 1.8
        if (era_from_y or era_to_y) and (not era_from_y or yr >= era_from_y) and (not era_to_y or yr <= era_to_y):
            sc += 2.0

        if matched_cnt == 0 and sc <= 0:
            continue

        jitter = _seeded_jitter(f"{tid or ko}", salt) * (1.8 if salt > 0 else 0.45)
        ranked.append((sc + jitter, sc, yr, ko, en, tid, lang, rt, reason))

    ranked.sort(key=lambda x: -x[0])

    if len(ranked) < 8:
        used_ko = {r[3] for r in ranked}
        for yr, ko, en, tid, lang, rt, mtags, reason in MOOD_ATLAS:
            if ko in used_ko or (tid and tid in ex_ids) or (negated & set(mtags)):
                continue
            j = _seeded_jitter(f"fb:{tid or ko}", salt)
            ranked.append((j, 0.5, yr, ko, en, tid, lang, rt, reason))
            if len(ranked) >= 12:
                break

    curated = []
    for _, raw_sc, yr, ko, en, tid, lang, rt, reason in ranked[:14]:
        curated.append({
            "year": yr,
            "ko": ko,
            "en": en,
            "tmdbId": tid,
            "lang": lang,
            "runtime": rt,
            "fit": round(max(0.1, raw_sc), 2),
            "reason": reason,
        })

    return jsonify({
        "ok": True,
        "text": text,
        "tags": parsed["tags"],
        "summary": parsed["summary"],
        "discover": parsed["discover"],
        "curated": curated,
    })
