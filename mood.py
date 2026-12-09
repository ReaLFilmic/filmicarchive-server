# mood.py — 5계층 시맨틱 정서·줄거리 공명 영화 추천 엔진 (무프리셋 · 개방형 · v348)
# 어떤 단어나 문장("여름밤", "고양이와 재즈", "퇴근길 버스 창밖", "고장 난 엘리베이터" 등)이 들어와도
# 1) 복합 감성어·에너지/온도/현실성 정서 축 프로파일링 + 오염 장르 자동 차단
# 2) 다채널 병렬 TMDB 탐색 (복합어/토큰 검색 → 시드 연관작 → 정밀 키워드 AND/장르 결합 → 영문 감성 검색 → 인물)
# 3) 실제 한국어 줄거리(overview)·제목 시맨틱 매칭 + 장르 오염 페널티 + 베이지안 평점 보정 재정렬
# 4) 선택적 Gemini 개방형 큐레이터 병렬 융합

import concurrent.futures as _cf
import hashlib
import json
import math
import os
import re
import threading
import time
import requests
from flask import Blueprint, jsonify, request

bp = Blueprint("mood", __name__)

_SESSION = requests.Session()
_ADAPTER = requests.adapters.HTTPAdapter(pool_connections=32, pool_maxsize=64)
_SESSION.mount("https://", _ADAPTER)
_SESSION.mount("http://", _ADAPTER)
_POOL = _cf.ThreadPoolExecutor(max_workers=8, thread_name_prefix="mood-v350")

_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36"
_TMDB_FALLBACK = "03d13268fd8493feaf306767a3791f7a"

_KW_ID_CACHE = {}
_MOOD_RESP_CACHE = {}
_LOCK = threading.Lock()

# 단독으로 쓰면 액션/애니/공포가 대량 오염되는 지나치게 광범위한 TMDB 키워드 목록
_TOO_BROAD_KWS = {"night", "day", "man", "woman", "life", "love", "city", "family", "death", "world", "time"}

# ── 복합 감성어/상황 표현 사전 (단순 키워드 쪼개기 전에 정서·장르·회피장르·줄거리 어근·영문 쿼리를 통째로 해석) ──
# 형식: (정규식, 표시태그, 영문TMDB키워드들, 영문검색구, 추천장르ID, 회피장르ID, 줄거리 한국어 공명 어근들)
_COMPOUND_VIBES = [
    (
        r"여름\s*밤|한여름\s*밤|열대야",
        "여름밤",
        ["summer", "coming of age", "nostalgia", "vacation", "youth", "beach", "small town", "first love"],
        ["summer night", "midsummer", "before sunrise", "summer vacation"],
        [18, 10749],
        [28, 80, 10752, 27, 16, 878],
        ["여름", "한여름", "밤", "열대야", "바다", "해변", "휴가", "방학", "청춘", "첫사랑", "소나기", "매미", "별", "불꽃", "바람", "시골", "산책", "여행", "그해", "소년", "소녀", "사랑", "추억"],
    ),
    (
        r"겨울\s*밤|눈\s*오는\s*밤|첫눈|설경",
        "겨울밤",
        ["winter", "snow", "loneliness", "romance", "melancholy", "small town"],
        ["winter night", "love letter snow"],
        [18, 10749],
        [28, 10752, 27, 16],
        ["겨울", "눈", "폭설", "첫눈", "추위", "밤", "벽난로", "기차", "편지", "사랑", "이별", "그리움", "외로움", "조용", "온기", "크리스마스"],
    ),
    (
        r"가을\s*밤|가을\s*산책|단풍|낙엽",
        "가을밤",
        ["autumn", "melancholy", "nostalgia", "romance", "walking"],
        ["autumn romance", "autumn drama"],
        [18, 10749],
        [28, 80, 10752, 27, 16],
        ["가을", "낙엽", "단풍", "바람", "산책", "이별", "기억", "사랑", "쓸쓸", "오후", "노을", "편지", "인생"],
    ),
    (
        r"봄\s*밤|봄날|벚꽃",
        "봄밤",
        ["spring", "first love", "youth", "romance", "coming of age"],
        ["spring romance", "cherry blossom"],
        [18, 10749],
        [28, 80, 10752, 27, 16],
        ["봄", "벚꽃", "꽃", "첫사랑", "설렘", "청춘", "시작", "바람", "산책", "사랑", "따뜻"],
    ),
    (
        r"비\s*오는\s*(새벽|밤|날)|빗소리|장마",
        "비 오는 밤",
        ["rain", "loneliness", "melancholy", "insomnia", "umbrella", "noir"],
        ["rainy night", "monsoon love"],
        [18, 10749],
        [16, 10751],
        ["비", "빗소리", "장마", "우산", "새벽", "밤", "안개", "고독", "쓸쓸", "그리움", "기억", "창밖", "젖은", "여운"],
    ),
    (
        r"새벽\s*(감성|혼자|불면|산책)|잠\s*안\s*오|불면",
        "새벽 감성",
        ["insomnia", "loneliness", "solitude", "midnight", "walking", "nightlife"],
        ["insomnia night", "lost in translation"],
        [18, 10749],
        [28, 10752, 16, 10751],
        ["새벽", "밤", "불면", "혼자", "고독", "외로움", "도시", "불빛", "대화", "산책", "우연", "만남", "쓸쓸", "침묵"],
    ),
    (
        r"밤\s*바다|바닷가|해변|바다\s*보",
        "바다의 여운",
        ["beach", "sea", "coast", "island", "lighthouse", "summer"],
        ["by the sea", "ocean beach drama"],
        [18, 10749],
        [28, 80, 10752, 16],
        ["바다", "해변", "파도", "섬", "항구", "등대", "어부", "배", "여름", "바람", "안개", "수평선", "물결"],
    ),
    (
        r"퇴근길|지친\s*하루|번아웃|퇴사|위로",
        "하루의 위로",
        ["burnout", "healing", "friendship", "new life", "slice of life", "food"],
        ["healing slice of life", "comfort drama"],
        [18, 35],
        [28, 27, 80, 10752, 53],
        ["위로", "일상", "하루", "퇴근", "식사", "요리", "친구", "치유", "삶", "직장", "휴식", "따뜻", "작은", "행복", "마을"],
    ),
    (
        r"밤\s*산책|심야\s*산책|도시\s*야경|네온",
        "심야 산책",
        ["neon", "nightlife", "walking", "hong kong", "tokyo", "loneliness"],
        ["neon night city", "midnight walk"],
        [18, 10749],
        [10752, 16, 10751],
        ["밤", "도시", "네온", "골목", "산책", "거리", "심야", "불빛", "홍콩", "도쿄", "만남", "사랑", "외로움"],
    ),
    (
        r"밤\s*기차|완행열차|기차\s*여행|로드\s*무비|떠나고\s*싶",
        "길 위의 여행",
        ["road trip", "train", "travel", "journey", "freedom", "strangers"],
        ["road trip drama", "train journey"],
        [18, 12],
        [27, 10752, 16],
        ["여행", "기차", "열차", "도로", "길", "자유", "떠나", "낯선", "도시", "만남", "풍경", "모험", "여정"],
    ),
    (
        r"슬로우\s*시네마|롱테이크|대사\s*적|여백|관조|정적",
        "슬로우 시네마",
        ["slow cinema", "long take", "minimalism", "contemplative", "solitude", "nature"],
        ["slow cinema contemplative"],
        [18],
        [28, 16, 35, 10751],
        ["침묵", "시간", "고독", "자연", "풍경", "일상", "기억", "바다", "안개", "인간", "시선", "여운", "삶"],
    ),
    (
        r"흑백|모노크롬",
        "흑백 미학",
        ["black and white", "film noir", "classic", "jazz", "memory"],
        ["black and white drama"],
        [18],
        [16, 10751],
        ["흑백", "그림자", "기억", "시대", "사랑", "재즈", "예술", "전쟁", "고독", "인생"],
    ),
    (
        r"혼술|심야\s*식당|야식|술\s*한\s*잔|와인|위스키",
        "심야의 한 잔",
        ["bar", "cooking", "food", "restaurant", "drinking", "friendship"],
        ["midnight diner food", "wine cooking drama"],
        [18, 35],
        [28, 27, 10752, 16],
        ["요리", "음식", "식당", "술", "와인", "바", "심야", "밤", "손님", "이야기", "식사", "위로", "맛"],
    ),
    (
        r"이별|헤어짐|실연|짝사랑|그리움",
        "이별과 여운",
        ["breakup", "heartbreak", "unrequited love", "memory", "nostalgia"],
        ["heartbreak breakup romance"],
        [18, 10749],
        [28, 27, 80, 10752, 16],
        ["이별", "사랑", "연인", "기억", "헤어", "그리움", "추억", "재회", "마음", "눈물", "시간", "후회"],
    ),
]

# ── 언어/국가 자동 감지 ──
_LANG_RULES = [
    (r"한국|국산|충무로|서울|부산|영도|제주|강원|대구|인천|광주|조선|경성|한강|포차|소주", "ko", "한국"),
    (r"일본|도쿄|교토|오사카|삿포로|오타루|오키나와|지브리|애니메|다다미|라멘|온천|신칸센", "ja", "일본"),
    (r"프랑스|파리|누벨바그|칸느|마르세유|프로방스|세느강", "fr", "프랑스"),
    (r"홍콩|구룡|광둥|왕가위|침사추이|중경", "cn", "홍콩"),
    (r"대만|타이베이|중국|상하이|베이징|중화|무협", "zh", "중화권"),
    (r"이탈리아|로마|베니스|밀라노|나폴리|네오리얼리즘|피렌체", "it", "이탈리아"),
    (r"스페인|마드리드|바르셀로나|알모도바르|남미|멕시코|아르헨티나", "es", "스페인어권"),
    (r"독일|베를린|뮌헨|함부르크", "de", "독일"),
    (r"스웨덴|북유럽|노르웨이|덴마크|핀란드|베르그만", "sv", "북유럽"),
    (r"폴란드|바르샤바|크라쿠프|동유럽", "pl", "폴란드"),
    (r"러시아|소련|모스크바|타르코프스키", "ru", "러시아"),
    (r"이란|테헤란|키아로스타미", "fa", "이란"),
    (r"태국|방콕|아피찻퐁", "th", "태국"),
    (r"인도|발리우드|뭄바이", "hi", "인도"),
    (r"영국|런던|스코틀랜드|브리티시|미국|할리우드|뉴욕|시카고|로스앤젤레스|캘리포니아|텍사스", "en", "영미권"),
]

# ── 명시적 장르 추론 ──
_GENRE_RULES = [
    (r"액션|통쾌|타격|싸움|격투|복수|추격|총격|카체이스|폭발|히어로|스파이|첩보|무술|킬러|암살|스트레스", 28, "액션"),
    (r"모험|탐험|어드벤처|보물|정글|항해|표류|사막|원정", 12, "모험"),
    (r"애니|만화|지브리|픽사|디즈니|클레이|스톱모션", 16, "애니메이션"),
    (r"코미디|웃긴|웃음|유쾌|병맛|블랙코미디|풍자|시트콤|유머|가볍|산뜻|기분\s*좋|신나", 35, "코미디"),
    (r"범죄|느와르|누아르|마피아|갱스터|조폭|형사|경찰|강도|하이스트|사기|도둑|교도소|감옥", 80, "범죄"),
    (r"다큐|실화\s*기록|르포", 99, "다큐멘터리"),
    (r"드라마|여운|잔잔|위로|먹먹|눈물|울고|슬픈|쓸쓸|고독|외로|인생|성장|관계|침묵|사색|철학|예술|독립", 18, "드라마"),
    (r"가족|어린이|동심|따뜻|힐링|포근", 10751, "가족"),
    (r"판타지|마법|요정|동화|몽환|초현실|이세계|드래곤|신화", 14, "판타지"),
    (r"역사|시대극|사극|중세|고대|19세기|전통", 36, "역사"),
    (r"공포|호러|무서|귀신|유령|오컬트|좀비|슬래셔|괴담|악령|저주|기괴|섬뜩|소름", 27, "공포"),
    (r"음악|뮤지컬|재즈|피아노|클래식|밴드|록|노래|오페라|바이올린|첼로|콘서트|춤|발레|레코드|LP", 10402, "음악"),
    (r"미스터리|추리|반전|수사|실종|비밀|단서|탐정|의문|미궁|수수께끼", 9648, "미스터리"),
    (r"로맨스|사랑|연애|첫사랑|이별|멜로|설레|키스|커플|짝사랑|재회|그리움", 10749, "로맨스"),
    (r"SF|우주|미래|사이버펑크|인공지능|AI|로봇|타임루프|시간여행|외계|평행우주|디스토피아|복제", 878, "SF"),
    (r"스릴러|긴장|서스펜스|심리|밀실|고립|납치|생존|추적|집착|광기|불안|압박", 53, "스릴러"),
    (r"전쟁|군대|전투|참호|폭격|저격|포로|2차대전|베트남전", 10752, "전쟁"),
    (r"서부|카우보이|황야|결투|보안관", 37, "서부"),
]

_EXCLUDE_RULES = [
    (r"(안\s*무서|무섭지\s*않|공포\s*(제외|빼고|말고|싫)|호러\s*(제외|빼고|말고))", 27),
    (r"(로맨스\s*(제외|빼고|말고|없)|연애\s*(제외|빼고|말고|없))", 10749),
    (r"(액션\s*(제외|빼고|말고|없)|폭력\s*(제외|빼고|말고|없))", 28),
    (r"(애니\s*(제외|빼고|말고))", 16),
]

# ── 한국어 단일 개념 → 영문 TMDB 키워드 + 줄거리 한국어 어근 매핑 ──
_KO_EN_CONCEPTS = {
    "비": ["rain", "rainstorm"], "빗소리": ["rain"], "장마": ["rain", "monsoon"], "폭우": ["rainstorm"],
    "눈": ["snow", "winter"], "폭설": ["blizzard", "snow"], "겨울": ["winter", "snow"], "여름": ["summer", "vacation"],
    "봄": ["spring"], "가을": ["autumn"], "안개": ["fog", "mist"], "해무": ["fog", "sea"],
    "바다": ["sea", "ocean", "beach"], "해변": ["beach", "coast"], "섬": ["island"], "파도": ["ocean", "beach"],
    "등대": ["lighthouse"], "항구": ["harbor", "port"], "부두": ["dock", "harbor"], "배": ["ship", "boat"],
    "산": ["mountain"], "숲": ["forest", "woods"], "사막": ["desert"], "호수": ["lake"], "강": ["river"],
    "새벽": ["insomnia", "loneliness", "dawn"], "밤": ["midnight", "nocturnal"], "심야": ["midnight", "nightlife"],
    "노을": ["sunset", "twilight"], "황혼": ["twilight"], "달": ["moon"], "별": ["stars", "stargazing"],
    "폭풍": ["storm"], "불": ["fire"], "물": ["water"], "얼음": ["ice"], "바람": ["wind"],
    "엘리베이터": ["elevator", "claustrophobia"], "승강기": ["elevator"], "지하철": ["subway", "metro"],
    "기차": ["train", "railway"], "열차": ["train"], "버스": ["bus"], "택시": ["taxi"], "자동차": ["car", "road trip"],
    "비행기": ["airplane", "flight"], "공항": ["airport"], "호텔": ["hotel"], "모텔": ["motel"],
    "아파트": ["apartment"], "골목": ["alley"], "옥상": ["rooftop"], "지하": ["basement", "underground"],
    "터널": ["tunnel"], "다리": ["bridge"], "병원": ["hospital"], "학교": ["school", "high school"],
    "대학": ["college", "university"], "도서관": ["library"], "서점": ["bookstore"], "박물관": ["museum"],
    "미술관": ["art gallery", "museum"], "극장": ["cinema", "movie theater"], "영화관": ["cinema", "movie theater"],
    "영사실": ["projectionist", "cinema"], "카페": ["cafe", "coffee shop"], "술집": ["bar"],
    "식당": ["restaurant"], "편의점": ["convenience store"], "세탁소": ["laundromat"], "목욕탕": ["bathhouse"],
    "감옥": ["prison"], "교도소": ["prison"], "법정": ["courtroom", "trial"], "성당": ["church"], "절": ["monastery", "temple"],
    "우주": ["space", "outer space"], "우주선": ["spaceship"], "화성": ["mars"], "잠수함": ["submarine"],
    "놀이공원": ["amusement park"], "서커스": ["circus"], "카지노": ["casino"], "시장": ["market"],
    "공장": ["factory"], "폐가": ["abandoned house"], "저택": ["mansion"], "별장": ["cabin"],
    "온실": ["greenhouse"], "정원": ["garden"], "묘지": ["cemetery"], "창문": ["window"], "거울": ["mirror"],
    "복도": ["hallway"], "계단": ["stairs"], "밀실": ["locked room", "claustrophobia"],
    "고양이": ["cat"], "강아지": ["dog"], "개": ["dog"], "고래": ["whale"], "새": ["bird"], "까마귀": ["crow"],
    "말": ["horse"], "늑대": ["wolf"], "곰": ["bear"], "호랑이": ["tiger"], "상어": ["shark"], "물고기": ["fish"],
    "나비": ["butterfly"], "거미": ["spider"], "뱀": ["snake"], "여우": ["fox"], "사슴": ["deer"], "공룡": ["dinosaur"],
    "토끼": ["rabbit"], "당나귀": ["donkey"], "원숭이": ["monkey"],
    "음식": ["food", "cooking"], "요리": ["cooking", "chef"], "라면": ["noodles", "ramen"], "국수": ["noodles"],
    "초밥": ["sushi"], "커피": ["coffee"], "와인": ["wine"], "위스키": ["whiskey"], "맥주": ["beer"],
    "빵": ["bakery", "bread"], "케이크": ["cake"], "귤": ["orange", "citrus"], "사과": ["apple"], "복숭아": ["peach"],
    "식사": ["dinner"], "만찬": ["dinner party"], "술": ["drinking", "bar"], "담배": ["smoking"],
    "피아노": ["piano", "pianist"], "바이올린": ["violin"], "첼로": ["cello"], "기타": ["guitar"],
    "재즈": ["jazz"], "클래식": ["classical music"], "오페라": ["opera"], "록": ["rock music"], "힙합": ["hip hop"],
    "카세트": ["cassette", "music"], "테이프": ["tape"], "라디오": ["radio"], "전화": ["telephone"],
    "공중전화": ["payphone", "telephone"], "편지": ["letter"], "엽서": ["postcard"], "일기": ["diary"],
    "책": ["book", "writer"], "소설": ["novel", "writer"], "시": ["poetry", "poet"], "만화": ["comic book"],
    "사진": ["photograph", "photographer"], "카메라": ["camera", "photography"], "필름": ["film", "cinema"],
    "그림": ["painting", "painter"], "화가": ["painter", "artist"], "조각": ["sculpture"], "건축": ["architecture"],
    "패션": ["fashion"], "시계": ["clock"], "열쇠": ["key"], "우산": ["umbrella", "rain"],
    "자전거": ["bicycle"], "오토바이": ["motorcycle"], "바둑": ["board game"], "체스": ["chess"],
    "도박": ["gambling"], "게임": ["video game"], "해커": ["hacker"], "로봇": ["robot", "artificial intelligence"],
    "인공지능": ["artificial intelligence"], "AI": ["artificial intelligence"],
    "형사": ["detective", "police"], "탐정": ["detective"], "살인마": ["serial killer"], "킬러": ["hitman", "assassin"],
    "스파이": ["spy", "espionage"], "기자": ["journalist"], "변호사": ["lawyer"], "의사": ["doctor"],
    "선생님": ["teacher"], "교사": ["teacher"], "학생": ["student"], "과학자": ["scientist"],
    "우주인": ["astronaut"], "요리사": ["chef"], "셰프": ["chef"], "음악가": ["musician"],
    "감독": ["film director", "filmmaking"], "작가": ["writer"], "번역가": ["translator"], "도둑": ["thief", "heist"],
    "해녀": ["diver", "sea"], "어부": ["fisherman"], "군인": ["soldier"], "승려": ["monk"], "신부": ["priest"],
    "노인": ["elderly", "aging"], "할머니": ["grandmother", "elderly"], "할아버지": ["grandfather", "elderly"],
    "아이": ["child", "childhood"], "소년": ["boy", "coming of age"], "소녀": ["girl", "coming of age"],
    "청춘": ["youth", "coming of age"], "부부": ["marriage", "couple"], "친구": ["friendship"], "우정": ["friendship"],
    "이웃": ["neighbor"], "쌍둥이": ["twins"], "도플갱어": ["doppelganger"], "외계인": ["alien"],
    "뱀파이어": ["vampire"], "좀비": ["zombie"], "유령": ["ghost"], "귀신": ["ghost"], "마녀": ["witch"],
    "복싱": ["boxing"], "축구": ["soccer", "football"], "야구": ["baseball"], "농구": ["basketball"],
    "테니스": ["tennis"], "수영": ["swimming"], "달리기": ["running", "marathon"], "춤": ["dance"], "발레": ["ballet"],
    "여행": ["travel", "road trip"], "로드무비": ["road trip"], "산책": ["walking"], "캠핑": ["camping"],
    "낚시": ["fishing"], "등산": ["climbing", "mountain"], "서핑": ["surfing"],
    "고독": ["loneliness", "solitude"], "외로움": ["loneliness"], "외로": ["loneliness"], "쓸쓸": ["loneliness", "melancholy"],
    "우울": ["depression", "melancholy"], "불면": ["insomnia"], "꿈": ["dream", "surrealism"], "악몽": ["nightmare"],
    "기억": ["memory", "amnesia"], "망각": ["amnesia", "memory"], "타임루프": ["time loop"],
    "시간여행": ["time travel"], "평행우주": ["parallel universe"], "운명": ["fate"], "우연": ["coincidence"],
    "애도": ["grief", "mourning"], "복수": ["revenge"], "배신": ["betrayal"], "집착": ["obsession"],
    "질투": ["jealousy"], "광기": ["madness"], "불안": ["paranoia", "anxiety"], "트라우마": ["trauma"],
    "치유": ["healing"], "위로": ["healing", "hope"], "희망": ["hope"], "자유": ["freedom"],
    "탈출": ["escape"], "생존": ["survival"], "고립": ["isolation"], "계급": ["class differences", "poverty"],
    "자본주의": ["capitalism"], "노동": ["working class"], "전쟁": ["war"], "분단": ["cold war", "border"],
    "혁명": ["revolution"], "독재": ["dictatorship"], "종교": ["religion", "faith"], "환생": ["reincarnation"],
    "흑백": ["black and white"], "네온": ["neon", "cyberpunk"], "사이버펑크": ["cyberpunk"],
    "초현실": ["surrealism"], "몽환": ["dreamlike", "surrealism"], "롱테이크": ["long take", "slow cinema"],
    "슬로우": ["slow cinema", "contemplative"], "미니멀": ["minimalism"], "대칭": ["symmetry"],
    "스트레스": ["revenge", "heist"], "통쾌": ["revenge", "heist"], "힐링": ["friendship", "nature", "healing"],
    "반전": ["plot twist"], "추리": ["whodunit", "detective"], "첫사랑": ["first love"],
    "이별": ["breakup", "heartbreak"], "불륜": ["affair"], "짝사랑": ["unrequited love"],
    "성장": ["coming of age"], "사춘기": ["adolescence", "coming of age"], "중년": ["midlife crisis"],
    "회사": ["office", "workplace"], "퇴사": ["burnout", "new life"], "백수": ["unemployment"],
    "결혼": ["wedding", "marriage"], "이혼": ["divorce"], "크리스마스": ["christmas"], "할로윈": ["halloween"],
    "휴가": ["vacation", "summer"], "방학": ["summer vacation", "coming of age"],
}

_KO_STOPWORDS = {
    "영화", "추천", "보고", "싶어", "싶은", "싶다", "볼만한", "느낌", "스타일", "분위기", "같은", "비슷한",
    "정말", "진짜", "너무", "아주", "약간", "조금", "완전", "그냥", "오늘", "지금", "요즘", "혼자",
    "함께", "같이", "때", "날", "것", "거", "수", "좀", "잘", "더", "안", "못", "없는", "있는", "되는",
    "하는", "한", "할", "볼", "때에", "에서", "으로", "하고", "그리고", "또는", "근데", "뭔가", "어울리는",
    "어울려", "찾아줘", "골라줘", "보여줘", "알려줘", "해줘", "주세요", "위해", "대한", "통해", "속", "안에서",
}

_PARTICLE_RE = re.compile(
    r"(?:에서|으로|에게|한테|까지|부터|처럼|만큼|보다|라도|마저|조차|이나|든지|이든|인데|라서|이라서|"
    r"은|는|이|가|을|를|의|에|로|와|과|도|만|랑|이랑|야|이야)$"
)


def _tmdb_key():
    return (os.environ.get("TMDB_API_KEY") or _TMDB_FALLBACK or "").strip()


def _tmdb_get(subpath, params=None, timeout=2.4):
    key = _tmdb_key()
    if not key:
        return None
    headers = {"User-Agent": _UA, "Accept": "application/json"}
    p = dict(params or {})
    if len(key) > 80 or key.startswith("eyJ"):
        headers["Authorization"] = "Bearer " + key
    else:
        p["api_key"] = key
    url = f"https://api.themoviedb.org/3/{subpath.lstrip('/')}"
    for attempt in range(2):
        try:
            r = _SESSION.get(url, params=p, headers=headers, timeout=timeout)
            if r.ok:
                return r.json()
            if r.status_code in (429, 500, 502, 503, 504) and attempt == 0:
                time.sleep(0.25)
                continue
            return None
        except Exception:
            if attempt == 0:
                time.sleep(0.15)
                continue
            return None
    return None


def _extract_tokens(text):
    raw = re.findall(r"[가-힣A-Za-z0-9]+", text or "")
    tokens = []
    seen = set()
    for w in raw:
        w = w.strip()
        if not w or re.fullmatch(r"\d+", w):
            continue
        if re.fullmatch(r"[A-Za-z0-9]+", w):
            lw = w.lower()
            if len(lw) >= 2 and lw not in seen:
                seen.add(lw)
                tokens.append(lw)
            continue
        stem = _PARTICLE_RE.sub("", w) if len(w) >= 2 else w
        cand = stem if len(stem) >= 1 else w
        if cand in _KO_STOPWORDS or w in _KO_STOPWORDS:
            continue
        if cand not in seen:
            seen.add(cand)
            tokens.append(cand)
    return tokens[:10]


def _parse_open_query(text):
    """복합 감성 표현 + 정서 축 + 명시 장르 + 자동 회피(오염 방지) 장르 + 줄거리 공명 어근 분해."""
    s = str(text or "").strip()
    genres = []
    exclude_genres = []
    soft_avoid_genres = []
    tags = []
    en_keywords = []
    en_phrases = []
    ko_stems = []
    lang = ""
    date_gte = ""
    date_lte = ""
    rt_lte = 0
    rt_gte = 0

    def _add_unique(lst, val):
        if val and val not in lst:
            lst.append(val)

    # 1) 시대 / 연도 추출
    m_dec = re.search(r"(19\d0|20\d0)년대", s)
    if m_dec:
        y0 = int(m_dec.group(1))
        date_gte, date_lte = f"{y0}-01-01", f"{y0 + 9}-12-31"
        _add_unique(tags, f"{y0}년대")
    else:
        m_2d = re.search(r"(?<!\d)([56789]0)년대", s)
        if m_2d:
            y0 = 1900 + int(m_2d.group(1))
            date_gte, date_lte = f"{y0}-01-01", f"{y0 + 9}-12-31"
            _add_unique(tags, f"{y0}년대")
        else:
            m_yr = re.search(r"(19[2-9]\d|20[0-2]\d)년", s)
            if m_yr:
                y0 = int(m_yr.group(1))
                date_gte, date_lte = f"{max(1920, y0 - 2)}-01-01", f"{min(2026, y0 + 2)}-12-31"
                _add_unique(tags, f"{y0}년 전후")
    if not date_lte and re.search(r"고전|올드|클래식\s*영화|옛날\s*영화", s):
        date_lte = "1979-12-31"
        _add_unique(tags, "고전·클래식")
    elif not date_gte and re.search(r"최신|최근|신작|요즘\s*나온", s):
        date_gte = "2022-01-01"
        _add_unique(tags, "최신작")

    # 2) 러닝타임 제약
    m_min = re.search(r"(\d{2,3})\s*분\s*(이내|이하|미만|안쪽|짜리)?", s)
    if m_min:
        val = int(m_min.group(1))
        if 45 <= val <= 240:
            rt_lte = val if m_min.group(2) in (None, "이내", "이하", "미만", "안쪽") else (val + 15)
            _add_unique(tags, f"{val}분 이내")
    elif re.search(r"1시간\s*반|짧은|가볍게\s*볼|빨리\s*끝", s):
        rt_lte = 100
        _add_unique(tags, "100분 이내")
    elif re.search(r"긴\s*영화|대서사|3시간|장편", s):
        rt_gte = 145
        _add_unique(tags, "장편 대서사")

    # 3) 언어/국가
    for pat, lcode, llbl in _LANG_RULES:
        if re.search(pat, s, re.I):
            lang = lcode
            _add_unique(tags, llbl)
            break

    # 4) 명시 제외 장르
    for pat, gid in _EXCLUDE_RULES:
        if re.search(pat, s, re.I) and gid:
            _add_unique(exclude_genres, gid)

    # 5) 명시 장르 추론
    explicit_genres = []
    for pat, gid, glbl in _GENRE_RULES:
        if gid in exclude_genres:
            continue
        if re.search(pat, s, re.I):
            _add_unique(explicit_genres, gid)
            _add_unique(genres, gid)
            _add_unique(tags, glbl)

    # 6) 복합 감성어/상황 매칭 (예: "여름밤", "겨울밤", "비 오는 새벽", "퇴근길", "밤바다" 등)
    matched_compound = False
    for pat, lbl, ekws, eph, v_genres, v_avoid, stems in _COMPOUND_VIBES:
        if re.search(pat, s, re.I):
            matched_compound = True
            _add_unique(tags, lbl)
            for ek in ekws:
                _add_unique(en_keywords, ek.lower())
            for ep in eph:
                _add_unique(en_phrases, ep)
            for vg in v_genres:
                if vg not in exclude_genres:
                    _add_unique(genres, vg)
            for ag in v_avoid:
                if ag not in explicit_genres:
                    _add_unique(soft_avoid_genres, ag)
            for st in stems:
                _add_unique(ko_stems, st)

    # 7) 원시 토큰 + 300+ 단일 개념 사전 확장
    raw_tokens = _extract_tokens(s)
    for tok in raw_tokens:
        _add_unique(ko_stems, tok)
        if re.fullmatch(r"[a-z0-9]{2,}", tok):
            _add_unique(en_keywords, tok)

    # 긴 키 우선 매칭
    for ko_k in sorted(_KO_EN_CONCEPTS.keys(), key=len, reverse=True):
        if ko_k in s:
            _add_unique(ko_stems, ko_k)
            for ek in _KO_EN_CONCEPTS[ko_k]:
                _add_unique(en_keywords, ek.lower())
            if len(tags) < 5:
                _add_unique(tags, ko_k)

    # 8) 핵심 안전장치: 사용자가 액션·애니·전쟁·공포·범죄를 명시하지 않았는데
    #    계절/시간/감정/일상/자연/예술 계열 단어라면 배틀 애니(16)·액션(28)·전쟁(10752) 오염을 자동 억제!
    if not explicit_genres:
        # 애니메이션은 명시 요청 없으면 기본적으로 소프트 회피 (배틀 극장판이 인기순/평점순을 도배하는 현상 차단!)
        if 16 not in explicit_genres:
            _add_unique(soft_avoid_genres, 16)
        if not matched_compound and any(w in s for w in ("봄", "여름", "가을", "겨울", "바다", "노을", "새벽", "밤", "산책", "창밖", "비", "눈", "바람", "커피", "재즈", "책", "편지", "고양이", "여행", "시골", "골목")):
            _add_unique(genres, 18)
            for ag in (28, 10752, 27, 80):
                _add_unique(soft_avoid_genres, ag)

    # 광범위 오염 키워드 단독 사용 방지용 정밀 키워드 목록 분리
    specific_en_kws = [k for k in en_keywords if k not in _TOO_BROAD_KWS]
    if not specific_en_kws:
        specific_en_kws = en_keywords[:4]

    return {
        "raw": s,
        "tokens": raw_tokens,
        "ko_stems": ko_stems[:24],
        "en_keywords": specific_en_kws[:8],
        "all_en_keywords": en_keywords[:10],
        "en_phrases": en_phrases[:4],
        "genres": genres[:3],
        "explicit_genres": explicit_genres,
        "exclude_genres": exclude_genres,
        "soft_avoid_genres": [g for g in soft_avoid_genres if g not in explicit_genres and g not in genres],
        "lang": lang,
        "date_gte": date_gte,
        "date_lte": date_lte,
        "rt_lte": rt_lte,
        "rt_gte": rt_gte,
        "tags": tags[:5] or raw_tokens[:3] or ["자유 탐색"],
    }


def _try_gemini_open_mood(text, salt=0):
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        return None
    prompt = (
        "너는 전 세계 영화사(예술·독립·고전·상업·아시아·유럽·미국)에 통달한 수석 영화 프로그래머다.\n"
        f"사용자 입력: \"{text}\" (변주 시드: {salt})\n"
        "사용자 입력의 계절감·시간대·정서·공기감·소품·공간과 정확히 공명하는 실존 영화 12편을 골라라.\n"
        "주의: 사용자가 명시적으로 애니/액션/히어로를 요청하지 않았다면 뻔한 배틀 애니메이션이나 범죄 액션 블록버스터를 절대 섞지 마라.\n"
        '순수 JSON만 출력: {"summary":"입력 정서를 짚어주는 1줄 큐레이션 코멘트","tags":["태그1","태그2","태그3"],'
        '"tmdb_keywords":["specific english keyword 1","specific english keyword 2"],'
        '"movies":[{"ko":"한국어 제목","en":"Original/English Title","year":2000,"reason":"사용자 입력과 정확히 연결되는 1줄 이유"}]}'
    )
    for model in ("gemini-2.5-flash", "gemini-2.0-flash"):
        try:
            r = _SESSION.post(
                f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}",
                json={
                    "contents": [{"parts": [{"text": prompt}]}],
                    "generationConfig": {"temperature": 0.85, "responseMimeType": "application/json"},
                },
                timeout=6.0,
            )
            if not r.ok:
                continue
            txt = r.json()["candidates"][0]["content"]["parts"][0]["text"]
            m = re.search(r"\{[\s\S]*\}", txt)
            if not m:
                continue
            obj = json.loads(m.group(0))
            if isinstance(obj, dict) and (obj.get("movies") or obj.get("tmdb_keywords")):
                return obj
        except Exception:
            continue
    return None


def _lookup_tmdb_keyword_ids(kw_en):
    k = str(kw_en or "").strip().lower()
    if not k:
        return []
    now = time.monotonic()
    with _LOCK:
        hit = _KW_ID_CACHE.get(k)
        if hit and hit[0] > now:
            return list(hit[1])
    d = _tmdb_get("search/keyword", {"query": k, "page": "1"}, timeout=2.0) or {}
    rows = d.get("results") or []
    # 정확 일치 키워드를 최우선으로 정렬! (예: "summer" 검색 시 엉뚱한 복합어보다 정확히 "summer"가 맨 앞)
    exact = [r for r in rows if str(r.get("name") or "").strip().lower() == k]
    rest = [r for r in rows if str(r.get("name") or "").strip().lower() != k]
    ordered = (exact + rest)[:2]
    out = [(int(r["id"]), str(r.get("name") or k)) for r in ordered if r and r.get("id")]
    with _LOCK:
        if len(_KW_ID_CACHE) >= 1200:
            _KW_ID_CACHE.clear()
        _KW_ID_CACHE[k] = (now + 86400.0, out)
    return out


def _resolve_gemini_movie(m_obj):
    ko = str(m_obj.get("ko") or "").strip()
    en = str(m_obj.get("en") or "").strip()
    yr = str(m_obj.get("year") or "").strip()[:4]
    q = en or ko
    if not q:
        return None
    p = {"language": "ko-KR", "include_adult": "false", "query": q}
    if yr.isdigit():
        p["primary_release_year"] = yr
    d = _tmdb_get("search/movie", p, timeout=2.2) or {}
    rows = d.get("results") or []
    if not rows and yr.isdigit():
        p.pop("primary_release_year", None)
        d = _tmdb_get("search/movie", p, timeout=2.0) or {}
        rows = d.get("results") or []
    if not rows and ko and ko != q:
        d = _tmdb_get("search/movie", {"language": "ko-KR", "include_adult": "false", "query": ko}, timeout=2.0) or {}
        rows = d.get("results") or []
    for r in rows[:5]:
        if r and r.get("id") and r.get("poster_path"):
            out = dict(r)
            out["_moodReason"] = str(m_obj.get("reason") or "")
            return out
    return None


def _score_movie_semantics(m, parsed, base_boost, raw_reason):
    """실제 한국어 제목 + 줄거리(overview) 시맨틱 공명 + 장르 정합성 + 오염 차단 + 베이지안 평점 보정!"""
    g_ids = set(int(g) for g in (m.get("genre_ids") or []) if g)
    # 1) 명시 제외 장르는 완전 차단
    if any(eg in g_ids for eg in parsed["exclude_genres"]):
        return None

    title_ko = str(m.get("title") or "")
    title_org = str(m.get("original_title") or "")
    overview = str(m.get("overview") or "")
    text_ko = (title_ko + " " + overview).lower()
    text_en = title_org.lower()

    # 2) 줄거리·제목 시맨틱 어근 매칭 (진짜 영화 내용이 입력 정서와 맞닿아 있는지 검사!)
    matched_stems = []
    sem_score = 0.0
    for st in parsed["ko_stems"]:
        if len(st) < 1:
            continue
        in_title = (st in title_ko.lower())
        in_ov = (st in overview.lower())
        if in_title or in_ov:
            if st not in matched_stems:
                matched_stems.append(st)
            # 2글자 이상 구체적 단어 가중치 > 1글자 단어
            w_mult = 1.6 if len(st) >= 2 else 0.75
            if in_title:
                sem_score += 2.6 * w_mult
            if in_ov:
                sem_score += 1.5 * w_mult
    sem_score = min(11.0, sem_score)

    # 원문 전체 문구(예: "여름밤")가 제목이나 줄거리에 직접 등장하면 특대 가산!
    raw_clean = parsed["raw"].replace(" ", "").lower()
    if len(raw_clean) >= 2 and raw_clean in text_ko.replace(" ", ""):
        sem_score += 4.5

    # 영문 제목에 정밀 키워드 일치 시 가산
    for ek in parsed["en_keywords"][:4]:
        if len(ek) >= 4 and ek in text_en:
            sem_score += 2.2
            break

    # 3) 장르 정합성 & 오염 장르 강력 페널티!
    genre_score = 0.0
    for tg in parsed["genres"]:
        if tg in g_ids:
            genre_score += 1.75
    avoid_hits = sum(1 for ag in parsed["soft_avoid_genres"] if ag in g_ids)
    if avoid_hits > 0:
        # 애니메이션(16) + 액션/판타지/어드벤처 조합(배틀 극장판)은 명시 요청 없으면 강력 격리!
        if 16 in g_ids and 16 in parsed["soft_avoid_genres"]:
            if (28 in g_ids or 12 in g_ids or 14 in g_ids) and sem_score < 4.5:
                genre_score -= 10.5
            elif sem_score < 3.5:
                genre_score -= 6.5
        genre_score -= avoid_hits * 3.8

    # 4) 언어/시대 보너스
    ctx_score = 0.0
    if parsed["lang"] and str(m.get("original_language") or "") == parsed["lang"]:
        ctx_score += 2.0
    rd = str(m.get("release_date") or "")
    if parsed["date_gte"] and rd >= parsed["date_gte"]:
        ctx_score += 1.0
    if parsed["date_lte"] and rd and rd <= parsed["date_lte"]:
        ctx_score += 1.0

    # 5) 베이지안 평점 보정 (최신 2025-2026 과열 8.8점짜리 허수 평점 중화 -> 검증된 명작 우대!)
    vote = float(m.get("vote_average") or 0.0)
    vc = float(m.get("vote_count") or 0.0)
    bayes = (vc * vote + 500.0 * 6.8) / (vc + 500.0) if vc > 0 else 6.0
    qual_score = max(0.0, (bayes - 5.5) * 1.15)
    if vc < 35:
        qual_score -= 1.8
    # 미개봉·2026 과열 신작인데 줄거리 공명이 없으면 감점
    if rd >= "2025-06-01" and sem_score < 1.5 and not parsed["date_gte"]:
        qual_score -= 2.2

    total = base_boost + sem_score + genre_score + ctx_score + qual_score

    # 구체적 추천 사유 생성
    reason = raw_reason
    if matched_stems and (not reason or "분위기" in reason or "조건에 맞는" in reason):
        shown = " · ".join(matched_stems[:3])
        reason = f"작품 속에 '{shown}'의 정서가 담긴 영화"
    elif not reason:
        reason = f"'{parsed['raw'][:22]}'의 결이 맞닿은 추천작"

    return total, reason, matched_stems


def _run_open_universe_search(parsed, salt=0, gemini_obj=None):
    """5채널 병렬 개방형 TMDB 탐색 + 시맨틱 줄거리/정서 재정렬 (무프리셋!)."""
    all_without = sorted(set(parsed["exclude_genres"] + parsed["soft_avoid_genres"]))
    without_str = ",".join(str(g) for g in all_without)

    en_kws = list(parsed["en_keywords"])
    if gemini_obj and isinstance(gemini_obj.get("tmdb_keywords"), list):
        for gk in gemini_obj["tmdb_keywords"]:
            s_gk = str(gk or "").strip().lower()
            if s_gk and s_gk not in _TOO_BROAD_KWS and s_gk not in en_kws:
                en_kws.append(s_gk)

    # ── 1단계 병렬: 키워드 ID 조회 · 한국어 원문/토큰 영화검색 · 영문 감성구 검색 · 인물 검색 · Gemini 리졸브 ──
    kw_futs = [_POOL.submit(_lookup_tmdb_keyword_ids, kw) for kw in en_kws[:5]]

    # 한국어 영화 검색: 전체 구절(짧으면) + 핵심 토큰 최대 2개
    ko_queries = []
    if len(parsed["raw"]) <= 12:
        ko_queries.append(parsed["raw"])
    for tok in parsed["tokens"]:
        if len(tok) >= 2 and tok not in ko_queries:
            ko_queries.append(tok)
        if len(ko_queries) >= 3:
            break
    mv_ko_futs = [
        (q, _POOL.submit(_tmdb_get, "search/movie", {"language": "ko-KR", "include_adult": "false", "query": q, "page": "1"}, 2.1))
        for q in ko_queries
    ]

    # 영문 감성구 검색 (예: "summer night", "midsummer", "rainy night") -> 한국어 제목에 단어가 없어도 글로벌 명작 포착!
    mv_en_futs = [
        (ep, _POOL.submit(_tmdb_get, "search/movie", {"language": "ko-KR", "include_adult": "false", "query": ep, "page": "1"}, 2.1))
        for ep in parsed["en_phrases"][:2]
    ]

    person_futs = [
        (tok, _POOL.submit(_tmdb_get, "search/person", {"language": "ko-KR", "include_adult": "false", "query": tok, "page": "1"}, 1.9))
        for tok in parsed["tokens"][:2] if len(tok) >= 2
    ]

    gem_futs = []
    if gemini_obj and isinstance(gemini_obj.get("movies"), list):
        gem_futs = [_POOL.submit(_resolve_gemini_movie, m) for m in gemini_obj["movies"][:12] if isinstance(m, dict)]

    # ── 1단계 수거 ──
    kw_ids = []
    kw_names = {}
    for fut in kw_futs:
        try:
            for kid, kname in (fut.result(timeout=2.2) or []):
                if kid not in kw_names:
                    kw_ids.append(kid)
                    kw_names[kid] = kname
        except Exception:
            pass

    direct_hits = []
    seed_movies = []  # (tid, title) — 가장 정서가 잘 맞는 영화에서 /recommendations 2차 확장!
    for q_label, fut in (mv_ko_futs + mv_en_futs):
        try:
            res = fut.result(timeout=2.2) or {}
            rows = [r for r in (res.get("results") or []) if r and r.get("id") and r.get("poster_path")]
            for r in rows[:6]:
                g_set = set(r.get("genre_ids") or [])
                if any(eg in g_set for eg in parsed["exclude_genres"]):
                    continue
                if float(r.get("vote_count") or 0) >= 20:
                    direct_hits.append((q_label, r))
                # 회피 장르에 걸리지 않고 투표수 충분한 상위 작품을 유사작 확장 시드로 채택!
                if len(seed_movies) < 3 and float(r.get("vote_count") or 0) >= 80 and not any(ag in g_set for ag in parsed["soft_avoid_genres"]):
                    tid_s = int(r["id"])
                    if not any(x[0] == tid_s for x in seed_movies):
                        seed_movies.append((tid_s, str(r.get("title") or q_label)))
        except Exception:
            pass

    person_movies = []
    for tok, fut in person_futs:
        try:
            res = fut.result(timeout=2.0) or {}
            prows = res.get("results") or []
            if prows and float(prows[0].get("popularity") or 0) >= 4.0:
                pname = str(prows[0].get("name") or tok)
                # 실제로 이름과 검색어가 상당히 일치할 때만 인물 필모 채택 (오매칭 방지)
                if tok.lower() in pname.lower() or pname.lower() in parsed["raw"].lower():
                    for km in (prows[0].get("known_for") or []):
                        if km and km.get("media_type") == "movie" and km.get("id") and km.get("poster_path"):
                            person_movies.append((pname, km))
        except Exception:
            pass

    # ── 2단계 병렬: 정밀 키워드 Discover (AND / 장르결합 / OR+오염장르제외) + 시드 영화 연관작 ──
    base_disc = {
        "language": "ko-KR",
        "include_adult": "false",
        "include_video": "false",
        "vote_average.gte": "6.5",
    }
    if without_str:
        base_disc["without_genres"] = without_str
    if parsed["lang"]:
        base_disc["with_original_language"] = parsed["lang"]
    if parsed["date_gte"]:
        base_disc["primary_release_date.gte"] = parsed["date_gte"]
    if parsed["date_lte"]:
        base_disc["primary_release_date.lte"] = parsed["date_lte"]
    if parsed["rt_lte"]:
        base_disc["with_runtime.lte"] = str(parsed["rt_lte"])
    if parsed["rt_gte"]:
        base_disc["with_runtime.gte"] = str(parsed["rt_gte"])

    stage2 = []
    page_s = str(1 + (int(salt or 0) % 4))
    if kw_ids:
        # (A) 핵심 키워드 2개 교집합(AND) — 초정밀!
        if len(kw_ids) >= 2:
            p_and = dict(base_disc, with_keywords=f"{kw_ids[0]},{kw_ids[1]}", vote_count_gte="30", sort_by="vote_average.desc", page="1")
            p_and["vote_count.gte"] = p_and.pop("vote_count_gte")
            if parsed["genres"]:
                p_and["with_genres"] = "|".join(str(g) for g in parsed["genres"][:2])
            stage2.append(("kw_and", _POOL.submit(_tmdb_get, "discover/movie", p_and, 2.3)))

        # (B) 정밀 키워드 + 추론 장르 결합 (인기/평점 검증작)
        p_kg = dict(base_disc, with_keywords="|".join(str(k) for k in kw_ids[:4]), sort_by="vote_count.desc" if (salt % 2 == 0) else "vote_average.desc", page=page_s)
        p_kg["vote_count.gte"] = "180"
        if parsed["genres"]:
            p_kg["with_genres"] = "|".join(str(g) for g in parsed["genres"][:2])
        stage2.append(("kw_genre", _POOL.submit(_tmdb_get, "discover/movie", p_kg, 2.3)))

        # (C) 2번째 페이지/변주 슬라이스 (명작 풀 폭 확대)
        p_k2 = dict(p_kg, sort_by="vote_average.desc", page=str(1 + ((int(salt or 0) + 1) % 3)))
        p_k2["vote_count.gte"] = "350"
        stage2.append(("kw_qual", _POOL.submit(_tmdb_get, "discover/movie", p_k2, 2.3)))

    elif parsed["genres"] or parsed["lang"] or parsed["date_gte"] or parsed["date_lte"] or parsed["rt_lte"]:
        # 키워드가 없더라도 최소 1개 이상의 실제 조건(장르·언어·시대·러닝타임)이 있을 때만 Discover 실행!
        p_gen = dict(base_disc, sort_by="vote_average.desc" if (salt % 2 == 0) else "vote_count.desc", page=page_s)
        p_gen["vote_count.gte"] = "300"
        if parsed["genres"]:
            p_gen["with_genres"] = ",".join(str(g) for g in parsed["genres"][:2])
        stage2.append(("ctx_disc", _POOL.submit(_tmdb_get, "discover/movie", p_gen, 2.3)))

    for smid, stitle in seed_movies[:3]:
        stage2.append((f"sim:{stitle}", _POOL.submit(_tmdb_get, f"movie/{smid}/recommendations", {"language": "ko-KR", "page": "1"}, 2.1)))

    # ── 모든 후보 병합 + 시맨틱 재정렬 ──
    bag = {}  # tid -> {"m": dict, "score": float, "reason": str}

    def _consider(m, boost, reason_hint):
        if not isinstance(m, dict) or not m.get("id") or not m.get("poster_path"):
            return
        res_s = _score_movie_semantics(m, parsed, boost, reason_hint)
        if res_s is None:
            return
        sc, final_reason, _ = res_s
        tid = int(m["id"])
        prev = bag.get(tid)
        if not prev:
            bag[tid] = {"m": dict(m), "score": sc, "reason": final_reason}
        else:
            # 다중 채널(예: 키워드 + 시드 추천 동시 적중)에 걸린 작품은 신뢰도 보너스!
            prev["score"] = max(prev["score"], sc) + 1.8
            if "작품 속에" in final_reason or "결을 이어가는" in final_reason:
                prev["reason"] = final_reason

    for fut in gem_futs:
        try:
            gm = fut.result(timeout=2.5)
            if gm:
                _consider(gm, 9.0, gm.get("_moodReason") or "")
        except Exception:
            pass

    for pname, km in person_movies:
        _consider(km, 7.0, f"'{pname}' 관련 대표작")

    for q_label, rm in direct_hits:
        _consider(rm, 5.2, f"'{q_label}' 키워드와 직접 맞닿은 작품")

    for tag, fut in stage2:
        try:
            res = fut.result(timeout=2.5) or {}
            rows = res.get("results") or []
            if tag == "kw_and":
                k_lbl = " · ".join(kw_names[k] for k in kw_ids[:2] if k in kw_names)
                for r in rows[:12]:
                    _consider(r, 6.2, f"핵심 모티프({k_lbl})가 함께 담긴 작품")
            elif tag == "kw_genre":
                for r in rows[:14]:
                    _consider(r, 4.4, "")
            elif tag == "kw_qual":
                for r in rows[:14]:
                    _consider(r, 4.1, "")
            elif tag == "ctx_disc":
                for r in rows[:14]:
                    _consider(r, 3.6, "")
            elif tag.startswith("sim:"):
                ref_t = tag[4:]
                for r in rows[:10]:
                    _consider(r, 5.0, f"<{ref_t}>의 정서와 결을 이어가는 추천작")
        except Exception:
            pass

    ranked = []
    for tid, ent in bag.items():
        h_val = int(hashlib.md5(f"{tid}|{salt}|{parsed['raw']}".encode("utf-8")).hexdigest()[:8], 16) / 0xFFFFFFFF
        jitter = (h_val - 0.5) * (2.4 if salt > 0 else 0.35)
        m = ent["m"]
        m["_moodFit"] = round(ent["score"], 2)
        m["_moodReason"] = ent["reason"]
        ranked.append((ent["score"] + jitter, m))

    # 안전 구제: 극희귀 단어 등으로 0건일 때 원문/키워드 기반 완화 검색 1회 보강
    if not ranked:
        fb_p = {"language": "ko-KR", "include_adult": "false", "sort_by": "vote_average.desc", "vote_count.gte": "180", "page": str(1 + (int(salt or 0) % 3))}
        if parsed["genres"]:
            fb_p["with_genres"] = str(parsed["genres"][0])
        if without_str:
            fb_p["without_genres"] = without_str
        fb_d = _tmdb_get("discover/movie", fb_p, timeout=2.8) or {}
        for r in (fb_d.get("results") or [])[:12]:
            _consider(r, 3.0, f"'{parsed['raw'][:20]}' 정서에 맞춰 제안한 작품")
        for tid, ent in bag.items():
            m = ent["m"]
            m["_moodFit"] = round(ent["score"], 2)
            m["_moodReason"] = ent["reason"]
            ranked.append((ent["score"], m))

    ranked.sort(key=lambda x: x[0], reverse=True)
    direct_items = [m for _, m in ranked[:16]]

    summary = (
        (gemini_obj.get("summary") if isinstance(gemini_obj, dict) else "")
        or f"'{parsed['raw']}'의 정서({', '.join(parsed['tags'][:4])})와 줄거리·모티프가 실제로 공명하는 영화들입니다."
    )
    tags = (
        (gemini_obj.get("tags") if (isinstance(gemini_obj, dict) and gemini_obj.get("tags")) else None)
        or parsed["tags"]
    )
    return {
        "ok": True,
        "summary": str(summary),
        "tags": [str(t) for t in tags[:5]],
        "direct_items": direct_items,
        "curated": [],
        "discover": None,
        "source": "gemini+semantic_v348" if gemini_obj else "semantic_v348",
    }


@bp.route("/api/mood-recommend", methods=["POST"])
def api_mood_recommend():
    body = request.get_json(silent=True) or {}
    text = str(body.get("text") or "").strip()[:160]
    if len(text) < 1:
        return jsonify({"ok": False, "error": "단어나 문장을 한 글자 이상 입력해 주세요."}), 400
    try:
        salt = max(0, min(9999, int(body.get("salt") or 0)))
    except Exception:
        salt = 0

    ex_set = set()
    for x in (body.get("exclude_ids") or [])[:600]:
        try:
            n = int(x)
            if n > 0:
                ex_set.add(n)
        except Exception:
            pass

    ck = ("v348", text.lower(), salt)
    now = time.monotonic()
    with _LOCK:
        hit = _MOOD_RESP_CACHE.get(ck)
        if hit and hit[0] > now:
            cached = dict(hit[1])
            if ex_set and cached.get("direct_items"):
                cached["direct_items"] = [m for m in cached["direct_items"] if int(m.get("id") or 0) not in ex_set]
            return jsonify(cached)

    parsed = _parse_open_query(text)
    gemini_obj = _try_gemini_open_mood(text, salt=salt)
    payload = _run_open_universe_search(parsed, salt=salt, gemini_obj=gemini_obj)

    if payload.get("direct_items"):
        with _LOCK:
            if len(_MOOD_RESP_CACHE) >= 300:
                _MOOD_RESP_CACHE.clear()
            _MOOD_RESP_CACHE[ck] = (now + 900.0, payload)

    out = dict(payload)
    if ex_set and out.get("direct_items"):
        out["direct_items"] = [m for m in out["direct_items"] if int(m.get("id") or 0) not in ex_set]
    return jsonify(out)
