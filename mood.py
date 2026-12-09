# mood.py — 무프리셋 · 무한 개방형 자연어 기분/키워드 영화 추천 엔진 (v346)
# 어떤 단어·소품·장소·감독·기분·문장을 입력해도 고정 프리셋 없이
# Gemini(선택) + TMDB 실시간 키워드(/search/keyword) + 인물(/search/person) +
# 유사작(/recommendations) + 다중 축 Discover(/discover/movie)를 병렬 합성합니다.

import concurrent.futures as _cf
import hashlib
import json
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
_POOL = _cf.ThreadPoolExecutor(max_workers=20, thread_name_prefix="mood-open")

_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36"
_TMDB_FALLBACK = (
    "eyJhbGciOiJIUzI1NiJ9.eyJhdWQiOiIzMjhjMWZiNTBlOGI0NmZiM2Y5YzUxNjFl"
    "OTk3ZjM3NyIsIm5iZiI6MTc3NjM2MDA1NS40MTg5OTk5LCJzdWIiOiI2OWUxM2Fi"
    "Nzg4OWM2NWYwMGY0MTlkYTkiLCJzY29wZXMiOlsiYXBpX3JlYWQiXSwidmVyc2lv"
    "biI6MX0.d5z5W610uW0Y8gX42725i_9bH2mB5_v0q7J2tL2V0L8"
)

_KW_ID_CACHE = {}     # query_en -> (exp, [(kid, name), ...])
_MOOD_RESP_CACHE = {} # (norm_text, salt) -> (exp, payload)
_LOCK = threading.Lock()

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

# ── 장르 자동 추론 (TMDB genre IDs) ──
_GENRE_RULES = [
    (r"액션|통쾌|타격|싸움|격투|복수|추격|총격|카체이스|폭발|히어로|스파이|첩보|무술|킬러|암살", 28, "액션"),
    (r"모험|탐험|어드벤처|보물|정글|항해|표류|사막|등산|원정", 12, "모험"),
    (r"애니|만화|지브리|픽사|디즈니|클레이|스톱모션", 16, "애니메이션"),
    (r"코미디|웃긴|웃음|유쾌|병맛|블랙코미디|풍자|시트콤|유머|가볍|산뜻|기분\s*좋|신나", 35, "코미디"),
    (r"범죄|느와르|누아르|마피아|갱스터|조폭|형사|경찰|강도|하이스트|사기|도둑|교도소|감옥", 80, "범죄"),
    (r"다큐|실화\s*기록|르포|자연\s*다큐", 99, "다큐멘터리"),
    (r"드라마|여운|잔잔|위로|먹먹|눈물|울고|슬픈|쓸쓸|고독|외로|인생|성장|가족|관계|침묵|사색|철학|예술|독립|슬로우", 18, "드라마"),
    (r"가족|어린이|동심|따뜻|힐링|포근", 10751, "가족"),
    (r"판타지|마법|요정|동화|몽환|초현실|이세계|드래곤|신화", 14, "판타지"),
    (r"역사|시대극|사극|중세|고대|19세기|전통|실존", 36, "역사"),
    (r"공포|호러|무서|귀신|유령|오컬트|좀비|슬래셔|괴담|악령|저주|기괴|섬뜩|소름", 27, "공포"),
    (r"음악|뮤지컬|재즈|피아노|클래식|밴드|록|노래|오페라|바이올린|첼로|콘서트|춤|발레|레코드|LP", 10402, "음악"),
    (r"미스터리|추리|반전|수사|실종|비밀|단서|탐정|의문|미궁|수수께끼", 9648, "미스터리"),
    (r"로맨스|사랑|연애|첫사랑|이별|멜로|설레|키스|커플|짝사랑|재회|그리움", 10749, "로맨스"),
    (r"SF|우주|미래|사이버펑크|인공지능|AI|로봇|타임루프|시간여행|외계|평행우주|디스토피아|복제", 878, "SF"),
    (r"스릴러|긴장|서스펜스|심리|밀실|고립|납치|생존|추적|집착|광기|불안|압박", 53, "스릴러"),
    (r"전쟁|군대|전투|참호|폭격|저격|포로|2차대전|베트남전", 10752, "전쟁"),
    (r"서부|카우보이|황야|결투|보안관", 37, "서부"),
]

# ── 제외 조건 감지 ("안 무서운", "공포 빼고", "로맨스 말고" 등) ──
_EXCLUDE_RULES = [
    (r"(안\s*무서|무섭지\s*않|공포\s*(제외|빼고|말고|싫)|호러\s*(제외|빼고|말고))", 27),
    (r"(안\s*슬픈|슬프지\s*않|신파\s*(제외|빼고|말고))", None),
    (r"(로맨스\s*(제외|빼고|말고|없)|연애\s*(제외|빼고|말고|없))", 10749),
    (r"(액션\s*(제외|빼고|말고|없)|폭력\s*(제외|빼고|말고|없))", 28),
    (r"(애니\s*(제외|빼고|말고))", 16),
]

# ── 한국어 자유 단어 → TMDB 영문 키워드/개념 확장 사전 (320+ 모티프: 사물·장소·날씨·동물·직업·음식·색감·감정·연출) ──
_KO_EN_CONCEPTS = {
    # 날씨·자연·계절·시간
    "비": ["rain", "rainstorm"], "빗소리": ["rain"], "장마": ["rain", "monsoon"], "폭우": ["rainstorm", "flood"],
    "눈": ["snow", "winter"], "폭설": ["blizzard", "snow"], "겨울": ["winter", "snow"], "여름": ["summer"],
    "봄": ["spring"], "가을": ["autumn"], "안개": ["fog", "mist"], "해무": ["fog", "sea"],
    "바다": ["sea", "ocean", "beach"], "해변": ["beach", "coast"], "섬": ["island"], "파도": ["ocean", "beach"],
    "등대": ["lighthouse"], "항구": ["harbor", "port"], "부두": ["dock", "harbor"], "배": ["ship", "boat"],
    "산": ["mountain"], "숲": ["forest", "woods"], "사막": ["desert"], "호수": ["lake"], "강": ["river"],
    "새벽": ["night", "insomnia", "loneliness"], "밤": ["night", "midnight"], "심야": ["midnight", "night"],
    "노을": ["sunset"], "황혼": ["twilight"], "달": ["moon"], "별": ["stars"], "태양": ["sun"], "폭풍": ["storm"],
    "화재": ["fire"], "불": ["fire"], "물": ["water"], "얼음": ["ice"], "바람": ["wind"],
    # 공간·건축·교통
    "엘리베이터": ["elevator", "claustrophobia"], "승강기": ["elevator"], "지하철": ["subway", "metro"],
    "기차": ["train", "railway"], "열차": ["train"], "버스": ["bus"], "택시": ["taxi"], "자동차": ["car", "road trip"],
    "비행기": ["airplane", "flight"], "공항": ["airport"], "호텔": ["hotel"], "모텔": ["motel"],
    "아파트": ["apartment"], "골목": ["alley"], "옥상": ["rooftop"], "지하": ["basement", "underground"],
    "터널": ["tunnel"], "다리": ["bridge"], "병원": ["hospital"], "학교": ["school", "high school"],
    "대학": ["college", "university"], "도서관": ["library"], "서점": ["bookstore"], "박물관": ["museum"],
    "미술관": ["art gallery", "museum"], "극장": ["cinema", "movie theater"], "영화관": ["cinema", "movie theater"],
    "영사실": ["projectionist", "cinema"], "카페": ["cafe", "coffee shop"], "술집": ["bar"], "바": ["bar", "jazz"],
    "식당": ["restaurant"], "편의점": ["convenience store"], "세탁소": ["laundromat"], "목욕탕": ["bathhouse"],
    "감옥": ["prison"], "교도소": ["prison"], "법정": ["courtroom", "trial"], "성당": ["church"], "절": ["monastery", "temple"],
    "우주": ["space", "outer space"], "우주선": ["spaceship"], "달나라": ["moon"], "화성": ["mars"],
    "잠수함": ["submarine"], "놀이공원": ["amusement park"], "서커스": ["circus"], "카지노": ["casino"],
    "시장": ["market"], "공장": ["factory"], "폐가": ["abandoned house"], "저택": ["mansion"], "별장": ["cabin"],
    "온실": ["greenhouse"], "정원": ["garden"], "묘지": ["cemetery"], "지붕": ["rooftop"], "창문": ["window"],
    "거울": ["mirror"], "복도": ["hallway"], "계단": ["stairs"], "방": ["room", "claustrophobia"], "밀실": ["locked room", "claustrophobia"],
    # 동물
    "고양이": ["cat"], "강아지": ["dog"], "개": ["dog"], "고래": ["whale"], "새": ["bird"], "까마귀": ["crow"],
    "말": ["horse"], "늑대": ["wolf"], "곰": ["bear"], "호랑이": ["tiger"], "상어": ["shark"], "물고기": ["fish"],
    "나비": ["butterfly"], "거미": ["spider"], "뱀": ["snake"], "여우": ["fox"], "사슴": ["deer"], "공룡": ["dinosaur"],
    "토끼": ["rabbit"], "당나귀": ["donkey"], "원숭이": ["monkey"], "벌": ["bee"],
    # 음식·음료
    "음식": ["food", "cooking"], "요리": ["cooking", "chef"], "라면": ["noodles", "ramen"], "국수": ["noodles"],
    "초밥": ["sushi"], "커피": ["coffee"], "와인": ["wine"], "위스키": ["whiskey"], "맥주": ["beer"],
    "빵": ["bakery", "bread"], "케이크": ["cake"], "귤": ["orange", "fruit"], "사과": ["apple"], "복숭아": ["peach"],
    "식사": ["dinner"], "만찬": ["dinner party"], "술": ["drinking", "alcohol"], "담배": ["smoking"],
    # 예술·음악·소품·미디어
    "피아노": ["piano", "pianist"], "바이올린": ["violin"], "첼로": ["cello"], "기타": ["guitar"],
    "재즈": ["jazz"], "클래식": ["classical music"], "오페라": ["opera"], "록": ["rock music"], "힙합": ["hip hop"],
    "카세트": ["cassette", "music"], "테이프": ["tape"], "라디오": ["radio"], "전화": ["telephone", "phone"],
    "공중전화": ["payphone", "telephone"], "편지": ["letter"], "엽서": ["postcard"], "일기": ["diary"],
    "책": ["book", "writer"], "소설": ["novel", "writer"], "시": ["poetry", "poet"], "만화": ["comic book"],
    "사진": ["photograph", "photographer"], "카메라": ["camera", "photography"], "필름": ["film", "cinema"],
    "그림": ["painting", "painter"], "화가": ["painter", "artist"], "조각": ["sculpture"], "건축": ["architecture"],
    "패션": ["fashion"], "시계": ["clock", "time"], "열쇠": ["key"], "우산": ["umbrella", "rain"],
    "자전거": ["bicycle"], "오토바이": ["motorcycle"], "총": ["gun"], "칼": ["knife", "sword"],
    "바둑": ["go game", "board game"], "체스": ["chess"], "카드": ["gambling", "poker"], "도박": ["gambling"],
    "게임": ["video game", "game"], "컴퓨터": ["computer", "hacker"], "해커": ["hacker"], "로봇": ["robot", "artificial intelligence"],
    "인공지능": ["artificial intelligence"], "AI": ["artificial intelligence"], "드론": ["drone"],
    # 직업·인물·관계
    "형사": ["detective", "police"], "탐정": ["detective"], "살인마": ["serial killer"], "킬러": ["hitman", "assassin"],
    "스파이": ["spy", "espionage"], "기자": ["journalist"], "변호사": ["lawyer"], "의사": ["doctor"],
    "간호사": ["nurse"], "선생님": ["teacher"], "교사": ["teacher"], "학생": ["student"], "과학자": ["scientist"],
    "우주인": ["astronaut"], "요리사": ["chef"], "셰프": ["chef"], "음악가": ["musician"], "배우": ["actor", "actress"],
    "감독": ["film director", "filmmaking"], "작가": ["writer"], "번역가": ["translator"], "도둑": ["thief", "heist"],
    "해녀": ["diver", "sea"], "어부": ["fisherman"], "군인": ["soldier"], "승려": ["monk"], "신부": ["priest"],
    "노인": ["elderly", "aging"], "할머니": ["grandmother", "elderly"], "할아버지": ["grandfather", "elderly"],
    "아이": ["child", "childhood"], "소년": ["boy", "coming of age"], "소녀": ["girl", "coming of age"],
    "청춘": ["youth", "coming of age"], "부부": ["marriage", "couple"], "친구": ["friendship"], "우정": ["friendship"],
    "이웃": ["neighbor"], "쌍둥이": ["twins"], "도플갱어": ["doppelganger"], "외계인": ["alien"],
    "뱀파이어": ["vampire"], "좀비": ["zombie"], "유령": ["ghost"], "귀신": ["ghost"], "마녀": ["witch"],
    # 스포츠·활동
    "복싱": ["boxing"], "축구": ["soccer", "football"], "야구": ["baseball"], "농구": ["basketball"],
    "테니스": ["tennis"], "수영": ["swimming"], "달리기": ["running", "marathon"], "춤": ["dance"], "발레": ["ballet"],
    "여행": ["travel", "road trip"], "로드무비": ["road trip"], "산책": ["walking"], "캠핑": ["camping"],
    "낚시": ["fishing"], "등산": ["climbing", "mountain"], "서핑": ["surfing"],
    # 감정·주제·시각 스타일·색감
    "고독": ["loneliness", "solitude"], "외로움": ["loneliness"], "외로": ["loneliness"], "쓸쓸": ["loneliness", "melancholy"],
    "우울": ["depression", "melancholy"], "불면": ["insomnia"], "꿈": ["dream", "surrealism"], "악몽": ["nightmare"],
    "기억": ["memory", "amnesia"], "망각": ["amnesia", "memory"], "시간": ["time travel", "time loop"],
    "타임루프": ["time loop"], "시간여행": ["time travel"], "평행우주": ["parallel universe", "multiverse"],
    "운명": ["fate", "destiny"], "우연": ["coincidence"], "죽음": ["death", "grief"], "애도": ["grief", "mourning"],
    "복수": ["revenge"], "배신": ["betrayal"], "집착": ["obsession"], "질투": ["jealousy"], "광기": ["madness"],
    "불안": ["paranoia", "anxiety"], "트라우마": ["trauma"], "치유": ["healing"], "위로": ["healing", "hope"],
    "희망": ["hope"], "자유": ["freedom"], "탈출": ["escape"], "생존": ["survival"], "고립": ["isolation"],
    "계급": ["class differences", "poverty"], "자본주의": ["capitalism"], "노동": ["working class"],
    "전쟁": ["war"], "분단": ["cold war", "border"], "혁명": ["revolution"], "독재": ["dictatorship"],
    "종교": ["religion", "faith"], "신": ["god", "faith"], "영혼": ["soul", "afterlife"], "환생": ["reincarnation"],
    "흑백": ["black and white"], "모노크롬": ["black and white"], "네온": ["neon", "cyberpunk"],
    "사이버펑크": ["cyberpunk"], "초현실": ["surrealism"], "몽환": ["dreamlike", "surrealism"],
    "롱테이크": ["long take", "slow cinema"], "슬로우": ["slow cinema", "contemplative"],
    "미니멀": ["minimalism"], "대칭": ["symmetry"], "파란": ["blue", "melancholy"], "빨간": ["red", "passion"],
    "초록": ["green", "nature"], "노란": ["yellow"], "분홍": ["pink"], "어두운": ["dark", "noir"],
    "스트레스": ["action", "revenge", "heist"], "통쾌": ["revenge", "heist"], "힐링": ["friendship", "nature", "healing"],
    "반전": ["plot twist"], "추리": ["whodunit", "detective"], "미스터리": ["mystery"],
    "첫사랑": ["first love"], "이별": ["breakup", "heartbreak"], "불륜": ["affair"], "짝사랑": ["unrequited love"],
    "성장": ["coming of age"], "사춘기": ["adolescence", "coming of age"], "중년": ["midlife crisis"],
    "회사": ["office", "workplace"], "퇴사": ["burnout", "new life"], "백수": ["unemployment"],
    "시험": ["exam", "student"], "이사": ["moving"], "결혼": ["wedding", "marriage"], "이혼": ["divorce"],
    "크리스마스": ["christmas"], "할로윈": ["halloween"], "생일": ["birthday"], "휴가": ["vacation"],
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
    try:
        r = _SESSION.get(
            f"https://api.themoviedb.org/3/{subpath.lstrip('/')}",
            params=p, headers=headers, timeout=timeout,
        )
        return r.json() if r.ok else None
    except Exception:
        return None


def _extract_tokens(text):
    """어떤 한국어/영어 자유 문장에서도 조사·불용어를 걷어내고 핵심 단어(명사·형용사·고유명사)를 추출."""
    raw = re.findall(r"[가-힣A-Za-z0-9]+", text or "")
    tokens = []
    seen = set()
    for w in raw:
        w = w.strip()
        if not w:
            continue
        if re.fullmatch(r"\d+", w):
            continue
        # 영어 단어는 그대로 유지
        if re.fullmatch(r"[A-Za-z0-9]+", w):
            lw = w.lower()
            if len(lw) >= 2 and lw not in seen:
                seen.add(lw)
                tokens.append(lw)
            continue
        # 한국어 조사 제거
        stem = _PARTICLE_RE.sub("", w) if len(w) >= 2 else w
        cand = stem if len(stem) >= 1 else w
        if cand in _KO_STOPWORDS or w in _KO_STOPWORDS:
            continue
        if cand not in seen:
            seen.add(cand)
            tokens.append(cand)
    return tokens[:10]


def _parse_open_query(text):
    """고정 프리셋 없이 자유 텍스트에서 시대·러닝타임·언어·장르·제외·영문 키워드·원시 명사를 분해."""
    s = str(text or "").strip()
    genres = []
    exclude_genres = []
    tags = []
    lang = ""
    date_gte = ""
    date_lte = ""
    rt_lte = 0
    rt_gte = 0

    # 1) 시대 / 연도 추출
    m_dec = re.search(r"(19\d0|20\d0)년대", s)
    if m_dec:
        y0 = int(m_dec.group(1))
        date_gte = f"{y0}-01-01"
        date_lte = f"{y0 + 9}-12-31"
        tags.append(f"{y0}년대")
    else:
        m_2d = re.search(r"(?<!\d)([56789]0)년대", s)
        if m_2d:
            y0 = 1900 + int(m_2d.group(1))
            date_gte = f"{y0}-01-01"
            date_lte = f"{y0 + 9}-12-31"
            tags.append(f"{y0}년대")
        else:
            m_yr = re.search(r"(19[2-9]\d|20[0-2]\d)년", s)
            if m_yr:
                y0 = int(m_yr.group(1))
                date_gte = f"{max(1920, y0 - 2)}-01-01"
                date_lte = f"{min(2026, y0 + 2)}-12-31"
                tags.append(f"{y0}년 전후")
    if not date_lte and re.search(r"고전|올드|클래식\s*영화|옛날\s*영화|흑백", s):
        date_lte = "1979-12-31"
        tags.append("고전·클래식")
    elif not date_gte and re.search(r"최신|최근|신작|요즘\s*나온", s):
        date_gte = "2022-01-01"
        tags.append("최신작")

    # 2) 러닝타임 제약 추출
    m_min = re.search(r"(\d{2,3})\s*분\s*(이내|이하|미만|안쪽|짜리)?", s)
    if m_min:
        val = int(m_min.group(1))
        if 45 <= val <= 240:
            if m_min.group(2) in (None, "이내", "이하", "미만", "안쪽"):
                rt_lte = val
                tags.append(f"{val}분 이내")
            else:
                rt_lte = val + 15
    elif re.search(r"1시간\s*반|짧은|가볍게\s*볼|빨리\s*끝", s):
        rt_lte = 100
        tags.append("100분 이내")
    elif re.search(r"긴\s*영화|대서사|3시간|장편", s):
        rt_gte = 145
        tags.append("장편 대서사")

    # 3) 언어/국가 감지
    for pat, lcode, llbl in _LANG_RULES:
        if re.search(pat, s, re.I):
            lang = lcode
            if llbl not in tags:
                tags.append(llbl)
            break

    # 4) 제외 장르 감지
    for pat, gid in _EXCLUDE_RULES:
        if re.search(pat, s, re.I) and gid and gid not in exclude_genres:
            exclude_genres.append(gid)

    # 5) 장르 추론
    for pat, gid, glbl in _GENRE_RULES:
        if gid in exclude_genres:
            continue
        if re.search(pat, s, re.I):
            if gid not in genres:
                genres.append(gid)
            if glbl not in tags:
                tags.append(glbl)

    # 6) 모든 사용자 단어 → 영문 TMDB 키워드 확장 + 원시 토큰 보존
    raw_tokens = _extract_tokens(s)
    en_keywords = []
    seen_en = set()

    def _add_en(kw):
        k = str(kw or "").strip().lower()
        if k and k not in seen_en:
            seen_en.add(k)
            en_keywords.append(k)

    # 사전의 복합어/단일어 매칭 (긴 키 우선)
    for ko_k, en_list in _KO_EN_CONCEPTS.items():
        if ko_k in s:
            for ek in en_list:
                _add_en(ek)
            if ko_k not in tags and len(tags) < 6:
                tags.append(ko_k)

    # 사용자가 직접 입력한 영어 단어도 즉시 TMDB 키워드로 추가
    for tok in raw_tokens:
        if re.fullmatch(r"[a-z0-9]{2,}", tok):
            _add_en(tok)
        elif tok not in tags and len(tags) < 6:
            tags.append(tok)

    return {
        "raw": s,
        "tokens": raw_tokens,
        "en_keywords": en_keywords[:8],
        "genres": genres[:3],
        "exclude_genres": exclude_genres,
        "lang": lang,
        "date_gte": date_gte,
        "date_lte": date_lte,
        "rt_lte": rt_lte,
        "rt_gte": rt_gte,
        "tags": tags[:5] or raw_tokens[:3] or ["자유 탐색"],
    }


def _try_gemini_open_mood(text, salt=0):
    """GEMINI_API_KEY가 설정되어 있으면 어떤 초현실·은유 문장도 무한대 자유 해석으로 영화 큐레이션."""
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        return None
    prompt = (
        "너는 전 세계 영화사(고전·예술·독립·상업·아시아·유럽·미국)에 통달한 수석 영화 프로그래머다.\n"
        f"사용자가 입력한 자유 문장/단어: \"{text}\"\n"
        f"변주 시드: {salt} (시드가 0보다 크면 매번 뻔한 대표작을 피하고 색다른 명작·숨은 걸작을 골라라)\n"
        "어떤 엉뚱하거나 시적인 단어가 들어와도 그 정서·이미지·소품·공간·리듬과 정확히 공명하는 실존 영화 10편과 "
        "TMDB 검색용 영문 키워드 3~5개를 JSON으로 출력해라.\n"
        '출력 형식(순수 JSON만): {"summary":"사용자 입력을 해석한 한 줄 큐레이션 코멘트",'
        '"tags":["태그1","태그2","태그3"],'
        '"tmdb_keywords":["english keyword 1","english keyword 2"],'
        '"movies":[{"ko":"한국어 제목","en":"English or Original Title","year":2000,"reason":"사용자 단어와 연결되는 1줄 추천 이유"}]}'
    )
    for model in ("gemini-2.5-flash", "gemini-2.0-flash"):
        try:
            r = _SESSION.post(
                f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}",
                json={
                    "contents": [{"parts": [{"text": prompt}]}],
                    "generationConfig": {"temperature": 0.85, "responseMimeType": "application/json"},
                },
                timeout=6.5,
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
    rows = (d.get("results") or [])[:3]
    out = [(int(r["id"]), str(r.get("name") or k)) for r in rows if r and r.get("id")]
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
            out["_moodFit"] = 6.0
            return out
    return None


def _run_open_universe_search(parsed, salt=0, gemini_obj=None):
    """고정 프리셋 0개 — 전 세계 TMDB(키워드·제목·인물·유사작·다중축 Discover)를 병렬 탐색."""
    page_main = 1 + (int(salt or 0) % 5)
    ex_g_str = ",".join(str(g) for g in parsed["exclude_genres"])

    # Gemini가 생성한 추가 영문 키워드 합류
    en_kws = list(parsed["en_keywords"])
    if gemini_obj and isinstance(gemini_obj.get("tmdb_keywords"), list):
        for gk in gemini_obj["tmdb_keywords"]:
            s_gk = str(gk or "").strip().lower()
            if s_gk and s_gk not in en_kws:
                en_kws.append(s_gk)

    # 1단계 병렬: (A) 영문 키워드 ID 조회, (B) 원시 단어 영화 검색, (C) 감독/배우 인물 검색, (D) Gemini 영화 리졸브
    kw_futs = [_POOL.submit(_lookup_tmdb_keyword_ids, kw) for kw in en_kws[:5]]
    search_tokens = [t for t in parsed["tokens"] if len(t) >= 2][:3]
    mv_search_futs = [
        _POOL.submit(
            _tmdb_get, "search/movie",
            {"language": "ko-KR", "include_adult": "false", "query": tok, "page": "1"}, 2.1,
        )
        for tok in search_tokens
    ]
    # 사용자가 전체 문장이 짧을 때(예: "타르코프스키", "왕가위 느낌", "기생충 같은") 인물·참조작 확장
    person_futs = [
        _POOL.submit(_tmdb_get, "search/person", {"language": "ko-KR", "include_adult": "false", "query": tok, "page": "1"}, 2.0)
        for tok in search_tokens[:2]
    ]
    gem_futs = []
    if gemini_obj and isinstance(gemini_obj.get("movies"), list):
        gem_futs = [_POOL.submit(_resolve_gemini_movie, m) for m in gemini_obj["movies"][:10] if isinstance(m, dict)]

    # 기본 동적 Discover 파라미터 조립
    disc_base = {
        "language": "ko-KR",
        "include_adult": "false",
        "include_video": "false",
        "sort_by": "vote_average.desc" if (salt % 2 == 1) else "popularity.desc",
        "vote_count.gte": "120" if (parsed["lang"] or parsed["date_lte"] or parsed["rt_lte"]) else "250",
        "page": str(page_main),
    }
    if parsed["genres"]:
        disc_base["with_genres"] = ",".join(str(g) for g in parsed["genres"][:2])
    if ex_g_str:
        disc_base["without_genres"] = ex_g_str
    if parsed["lang"]:
        disc_base["with_original_language"] = parsed["lang"]
    if parsed["date_gte"]:
        disc_base["primary_release_date.gte"] = parsed["date_gte"]
    if parsed["date_lte"]:
        disc_base["primary_release_date.lte"] = parsed["date_lte"]
    if parsed["rt_lte"]:
        disc_base["with_runtime.lte"] = str(parsed["rt_lte"])
    if parsed["rt_gte"]:
        disc_base["with_runtime.gte"] = str(parsed["rt_gte"])

    disc_main_fut = _POOL.submit(_tmdb_get, "discover/movie", disc_base, 2.3)

    # 1단계 결과 수거
    kw_ids = []
    kw_names = {}
    for fut in kw_futs:
        try:
            for kid, kname in (fut.result(timeout=2.3) or []):
                if kid not in kw_names:
                    kw_ids.append(kid)
                    kw_names[kid] = kname
        except Exception:
            pass

    direct_search_hits = []
    seed_movie_ids = []
    for idx, fut in enumerate(mv_search_futs):
        tok = search_tokens[idx]
        try:
            res = fut.result(timeout=2.3) or {}
            rows = [r for r in (res.get("results") or []) if r and r.get("id") and r.get("poster_path")]
            for r in rows[:6]:
                if float(r.get("vote_count") or 0) >= 15:
                    direct_search_hits.append((tok, r))
            if rows and float(rows[0].get("popularity") or 0) >= 5:
                seed_movie_ids.append((tok, int(rows[0]["id"]), str(rows[0].get("title") or tok)))
        except Exception:
            pass

    person_movies = []
    for idx, fut in enumerate(person_futs):
        tok = search_tokens[idx]
        try:
            res = fut.result(timeout=2.2) or {}
            prows = res.get("results") or []
            if prows:
                top_p = prows[0]
                if float(top_p.get("popularity") or 0) >= 3.0:
                    pname = str(top_p.get("name") or tok)
                    for km in (top_p.get("known_for") or []):
                        if km and km.get("media_type") == "movie" and km.get("id") and km.get("poster_path"):
                            person_movies.append((pname, km))
        except Exception:
            pass

    # 2단계 병렬: (A) 키워드 기반 TMDB Discover (교집합 + 합집합), (B) 참조 영화 유사작 추천
    stage2_futs = []
    if kw_ids:
        # 키워드 합집합(OR) Discover — 전 세계 모든 영화에서 해당 모티프 작품 탐색
        p_or = dict(disc_base)
        p_or["with_keywords"] = "|".join(str(k) for k in kw_ids[:5])
        p_or["vote_count.gte"] = "40"
        p_or["sort_by"] = "vote_average.desc" if (salt % 2 == 0) else "popularity.desc"
        p_or["page"] = str(1 + (int(salt or 0) % 4))
        p_or.pop("with_genres", None)  # 키워드 정확도를 높이기 위해 장르 제약 완화
        stage2_futs.append(("kw_or", _POOL.submit(_tmdb_get, "discover/movie", p_or, 2.4)))

        # 키워드 2개 이상이면 교집합(AND)도 병렬 시도 -> 초정밀 매칭!
        if len(kw_ids) >= 2:
            p_and = dict(p_or)
            p_and["with_keywords"] = f"{kw_ids[0]},{kw_ids[1]}"
            p_and["vote_count.gte"] = "15"
            p_and["page"] = "1"
            stage2_futs.append(("kw_and", _POOL.submit(_tmdb_get, "discover/movie", p_and, 2.2)))

        # 장르 + 키워드 동시 결합 Discover
        if parsed["genres"]:
            p_kg = dict(p_or)
            p_kg["with_genres"] = str(parsed["genres"][0])
            p_kg["page"] = "1"
            stage2_futs.append(("kw_genre", _POOL.submit(_tmdb_get, "discover/movie", p_kg, 2.2)))

    for tok, smid, stitle in seed_movie_ids[:2]:
        stage2_futs.append(
            (f"sim:{stitle}", _POOL.submit(_tmdb_get, f"movie/{smid}/recommendations", {"language": "ko-KR", "page": "1"}, 2.1))
        )

    # 최종 후보 병합 및 다중 신호 점수화
    bag = {}  # tid -> {"m": dict, "score": float, "reasons": [str]}
    user_label = parsed["raw"][:24]

    def _add_cand(m, boost, reason):
        if not isinstance(m, dict) or not m.get("id") or not m.get("poster_path"):
            return
        tid = int(m["id"])
        g_ids = m.get("genre_ids") or []
        if any(eg in g_ids for eg in parsed["exclude_genres"]):
            return
        if parsed["lang"] and str(m.get("original_language") or "") == parsed["lang"]:
            boost += 1.4
        if parsed["date_gte"] and str(m.get("release_date") or "") >= parsed["date_gte"]:
            boost += 0.6
        if parsed["date_lte"] and str(m.get("release_date") or "") and str(m.get("release_date") or "") <= parsed["date_lte"]:
            boost += 0.6
        vote = float(m.get("vote_average") or 0)
        vc = float(m.get("vote_count") or 0)
        qual = (vote * 0.25) + min(1.5, vc / 800.0)
        entry = bag.get(tid)
        if not entry:
            bag[tid] = {"m": dict(m), "score": boost + qual, "reasons": [reason] if reason else []}
        else:
            entry["score"] += boost * 0.72
            if reason and reason not in entry["reasons"]:
                entry["reasons"].append(reason)

    # Gemini 추천작 최우선 반영
    for fut in gem_futs:
        try:
            gm = fut.result(timeout=2.6)
            if gm:
                _add_cand(gm, 7.5, gm.get("_moodReason") or f"'{user_label}' 감성과 맞닿은 추천")
        except Exception:
            pass

    # 인물 필모그래피 반영
    for pname, km in person_movies:
        _add_cand(km, 6.2, f"'{pname}' 관련 핵심 대표작")

    # 원시 단어 직접 검색 결과 반영
    for tok, rm in direct_search_hits:
        _add_cand(rm, 4.6, f"'{tok}' 키워드와 직접 맞닿은 작품")

    # 2단계 키워드/유사작 결과 반영
    for tag, fut in stage2_futs:
        try:
            res = fut.result(timeout=2.6) or {}
            rows = res.get("results") or []
            if tag == "kw_and":
                for r in rows[:10]:
                    _add_cand(r, 6.8, f"'{user_label}' 핵심 모티프가 복합적으로 담긴 작품")
            elif tag == "kw_genre":
                for r in rows[:10]:
                    _add_cand(r, 5.4, f"'{user_label}'의 분위기와 장르가 맞물린 작품")
            elif tag == "kw_or":
                for r in rows[:14]:
                    _add_cand(r, 4.4, f"'{user_label}' 모티프가 살아있는 작품")
            elif tag.startswith("sim:"):
                ref_t = tag[4:]
                for r in rows[:8]:
                    _add_cand(r, 5.2, f"<{ref_t}>의 결을 이어가는 연관 추천작")
        except Exception:
            pass

    # 동적 Discover 결과 반영
    try:
        d_res = disc_main_fut.result(timeout=2.5) or {}
        for r in (d_res.get("results") or [])[:14]:
            _add_cand(r, 2.8, f"'{user_label}' 톤과 조건에 맞는 추천작")
    except Exception:
        pass

    # 결과 정렬 (+ salt 기반 결정적 변주)
    ranked = []
    for tid, ent in bag.items():
        h_val = int(hashlib.md5(f"{tid}|{salt}|{parsed['raw']}".encode("utf-8")).hexdigest()[:8], 16) / 0xFFFFFFFF
        jitter = (h_val - 0.5) * (2.6 if salt > 0 else 0.45)
        m = ent["m"]
        m["_moodFit"] = round(ent["score"], 2)
        m["_moodReason"] = ent["reasons"][0] if ent["reasons"] else f"'{user_label}' 분위기에 어울리는 작품"
        ranked.append((ent["score"] + jitter, m))

    ranked.sort(key=lambda x: x[0], reverse=True)
    direct_items = [m for _, m in ranked[:18]]

    # 프론트엔드 호환용 discover 힌트도 함께 반환
    disc_hint = {
        "sort": "vote_average.desc",
        "minVotes": 150,
    }
    if parsed["genres"]:
        disc_hint["genres"] = parsed["genres"]
    if parsed["exclude_genres"]:
        disc_hint["withoutGenres"] = parsed["exclude_genres"]
    if parsed["lang"]:
        disc_hint["lang"] = parsed["lang"]

    summary = (
        (gemini_obj.get("summary") if isinstance(gemini_obj, dict) else "")
        or f"'{parsed['raw']}'에서 읽어낸 결({', '.join(parsed['tags'][:4])})을 바탕으로 전 세계 영화에서 골라낸 추천입니다."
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
        "discover": disc_hint,
        "source": "gemini+tmdb_open" if gemini_obj else "tmdb_open",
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

    ck = (text.lower(), salt)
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
