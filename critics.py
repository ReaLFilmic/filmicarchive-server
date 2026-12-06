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

DEFAULT_OMDB_KEY = os.environ.get("OMDB_API_KEY") or "b81b71a0"
DEFAULT_TMDB_KEY = os.environ.get("TMDB_API_KEY") or "e53ea7068757d4d6b5cc2304714492d9"

_CACHE_VER = "v3"
_IMDB_BIN_PATH = "/tmp/fa_imdb_ratings_v1.bin"
_SEED_LIST = [(157336, 'Interstellar', 2014), (27205, 'Inception', 2010), (155, 'The Dark Knight', 2008), (603, 'The Matrix', 1999), (19995, 'Avatar', 2009), (286217, 'The Martian', 2015), (438631, 'Dune', 2021), (280, 'Terminator 2: Judgment Day', 1991), (299534, 'Avengers: Endgame', 2019), (673, 'Harry Potter and the Prisoner of Azkaban', 2004), (22, 'Pirates of the Caribbean: The Curse of the Black Pearl', 2003), (98, 'Gladiator', 2000), (530915, '1917', 2019), (361743, 'Top Gun: Maverick', 2022), (353081, 'Mission: Impossible - Fallout', 2018), (37724, 'Skyfall', 2012), (76341, 'Mad Max: Fury Road', 2015), (419430, 'Get Out', 2017), (496243, 'Parasite', 2019), (11423, 'Memories of Murder', 2003), (670, 'Oldboy', 2003), (278, 'The Shawshank Redemption', 1994), (597, 'Titanic', 1997), (37165, 'The Truman Show', 1998), (872585, 'Oppenheimer', 2023), (313369, 'La La Land', 2016), (129, 'Spirited Away', 2001), (372058, 'Your Name.', 2016), (150540, 'Inside Out', 2015), (354912, 'Coco', 2017), (508442, 'Soul', 2020), (335984, 'Blade Runner 2049', 2017), (329865, 'Arrival', 2016), (62, '2001: A Space Odyssey', 1968), (348, 'Alien', 1979), (49047, 'Gravity', 2013), (180, 'Minority Report', 2002), (374720, 'Dunkirk', 2017), (539, 'Psycho', 1960), (694, 'The Shining', 1980), (274, 'The Silence of the Lambs', 1991), (530385, 'Midsommar', 2019), (493922, 'Hereditary', 2018), (9552, 'The Exorcist', 1973), (1091, 'The Thing', 1982), (705996, 'Decision to Leave', 2022), (290098, 'The Handmaiden', 2016), (293670, 'The Wailing', 2016), (238, 'The Godfather', 1972), (680, 'Pulp Fiction', 1994), (807, 'Se7en', 1995), (103, 'Taxi Driver', 1976), (6977, 'No Country for Old Men', 2007), (244786, 'Whiplash', 2014), (120467, 'Grand Budapest Hotel', 2014), (11216, 'Cinema Paradiso', 1988), (76, 'Before Sunrise', 1995), (38, 'Eternal Sunshine of the Spotless Mind', 2004), (152601, 'Her', 2013), (128, 'Princess Mononoke', 1997), (1398, 'Stalker', 1979), (593, 'Solaris', 1972), (426, 'Vertigo', 1958), (567, 'Rear Window', 1954), (805, "Rosemary's Baby", 1968), (15, 'Citizen Kane', 1941), (832, 'M', 1931), (491584, 'Burning', 2018), (1396, 'Mirror', 1975), (440298, 'Cold War', 2018), (843, 'In the Mood for Love', 2000), (11104, 'Chungking Express', 1994), (25538, 'Yi Yi', 2000), (18148, 'Tokyo Story', 1953), (505192, 'Shoplifters', 2018), (758866, 'Drive My Car', 2021), (531428, 'Portrait of a Lady on Fire', 2019), (123377, 'Pieta', 2012), (586863, 'Les Misérables', 2021), (36095, 'CURE', 2022), (14633, 'Ten', 2002), (414, 'Batman Forever', 1995), (9268, 'Eraser', 1996), (10545, 'The Hunchback of Notre Dame', 1996), (2668, 'Sleepy Hollow', 1999), (9946, 'End of Days', 1999), (2277, 'Bicentennial Man', 1999), (2655, 'What Lies Beneath', 2000), (11688, "The Emperor's New Groove", 2000), (644, 'A.I. Artificial Intelligence', 2001), (869, 'Planet of the Apes', 2001), (8665, 'K-19: The Widowmaker', 2002), (11692, 'The Adventures of Pluto Nash', 2002), (672, 'Harry Potter and the Chamber of Secrets', 2002), (3131, 'Gangs of New York', 2002), (10601, 'Peter Pan', 2003), (2023, 'Hidalgo', 2004), (314, 'Catwoman', 2004), (2059, 'National Treasure', 2004), (561, 'Constantine', 2005), (9738, 'Fantastic Four', 2005), (7552, 'Fun with Dick and Jane', 2005), (9836, 'Happy Feet', 2006), (1372, 'Blood Diamond', 2006), (2486, 'Eragon', 2006), (4982, 'American Gangster', 2007), (5375, 'Fred Claus', 2007), (18162, 'Land of the Lost', 2009), (18487, 'The Taking of Pelham 1 2 3', 2009), (11322, 'Public Enemies', 2009), (22794, 'Cloudy with a Chance of Meatballs', 2009), (16523, 'Where the Wild Things Are', 2009), (22972, 'Green Zone', 2010), (37786, 'Sex and the City 2', 2010), (27581, 'The Other Guys', 2010), (44048, 'Unstoppable', 2010), (37710, 'The Tourist', 2010), (39451, 'Little Fockers', 2010), (76163, 'The Expendables 2', 2012), (68718, 'Django Unchained', 2012), (116711, 'Epic', 2013), (106646, 'The Wolf of Wall Street', 2013), (76649, 'Pompeii', 2014), (157353, 'Transcendence', 2014), (184315, 'Hercules', 2014), (302429, 'Strange Magic', 2015), (205775, 'In the Heart of the Sea', 2015), (271969, 'Ben-Hur', 2016), (375588, 'Robin Hood', 2018), (428078, 'Mortal Engines', 2018), (400157, 'Wonder Park', 2019), (458253, 'Missing Link', 2019), (522162, 'Midway', 2019), (431693, 'Spies in Disguise', 2019), (527774, 'Raya and the Last Dragon', 2021), (617653, 'The Last Duel', 2021), (511809, 'West Side Story', 2021), (476669, "The King's Man", 2021), (755566, 'Day Shift', 2022), (629176, 'Samaritan', 2022), (744594, 'White Noise', 2022), (603692, 'John Wick: Chapter 4', 2023), (502356, 'The Super Mario Bros. Movie', 2023), (569094, 'Spider-Man: Across the Spider-Verse', 2023), (299054, 'Expend4bles', 2023), (695721, 'The Hunger Games: The Ballad of Songbirds & Snakes', 2023), (1229349, '热辣滚烫', 2024), (967847, 'Ghostbusters: Frozen Empire', 2024), (614933, 'Atlas', 2024), (573435, 'Bad Boys: Ride or Die', 2024), (519182, 'Despicable Me 4', 2024), (956842, 'Fly Me to the Moon', 2024), (831815, 'Saving Bikini Bottom: The Sandy Cheeks Movie', 2024), (1233413, 'Sinners', 2025), (552524, 'Lilo & Stitch', 2025), (803796, 'KPop Demon Hunters', 2025), (1408, 'Cutthroat Island', 1995), (9705, 'Swordfish', 2001), (83542, 'Cloud Atlas', 2012), (109439, 'The Hangover Part III', 2013), (172385, 'Rio 2', 2014), (407451, 'A Wrinkle in Time', 2018), (343668, 'Kingsman: The Golden Circle', 2017), (565770, 'Blue Beetle', 2023), (563, 'Starship Troopers', 1997), (2789, 'The Chronicles of Riddick', 2004), (7840, '10,000 BC', 2008), (10198, 'The Princess and the Frog', 2009), (64682, 'The Great Gatsby', 2013), (77931, 'The Smurfs 2', 2013), (257088, 'Point Break', 2015), (278154, 'Ice Age: Collision Course', 2016), (305470, 'Power Rangers', 2017), (1242898, 'Predator: Badlands', 2025), (369885, 'Allied', 2016), (8489, 'Ali', 2001), (10733, 'The Alamo', 2004), (10588, 'The Cat in the Hat', 2003), (481848, 'The Call of the Wild', 2020), (714, 'Tomorrow Never Dies', 1997), (2024, 'The Patriot', 2000), (36658, 'X2', 2003), (13700, 'Home on the Range', 2004), (10204, 'Around the World in 80 Days', 2004), (163, "Ocean's Twelve", 2004), (2567, 'The Aviator', 2004), (787, 'Mr. & Mrs. Smith', 2005), (1593, 'Night at the Museum', 2006), (1250, 'Ghost Rider', 2007), (1571, 'Live Free or Die Hard', 2007), (34544, 'The A-Team', 2010), (27576, 'Salt', 2010), (41513, 'The Smurfs', 2011), (39254, 'Real Steel', 2011), (50619, 'The Twilight Saga: Breaking Dawn - Part 1', 2011), (80274, "Ender's Game", 2013), (53182, '300: Rise of an Empire', 2014), (262500, 'Insurgent', 2015), (254128, 'San Andreas', 2015), (262504, 'Allegiant', 2016), (296524, 'Deepwater Horizon', 2016), (283366, "Miss Peregrine's Home for Peculiar Children", 2016), (274870, 'Passengers', 2016), (315837, 'Ghost in the Shell', 2017), (383498, 'Deadpool 2', 2018), (479455, 'Men in Black: International', 2019), (550988, 'Free Guy', 2021), (580489, 'Venom: Let There Be Carnage', 2021), (675353, 'Sonic the Hedgehog 2', 2022), (594767, 'Shazam! Fury of the Gods', 2023), (639720, 'IF', 2024), (799766, 'Better Man', 2024), (798645, 'The Running Man', 2025), (364689, 'Ferdinand', 2017), (38745, "Gulliver's Travels", 2010), (1895, 'Star Wars: Episode III - Revenge of the Sith', 2005), (36955, 'True Lies', 1994), (1893, 'Star Wars: Episode I - The Phantom Menace', 1999), (1995, 'Lara Croft: Tomb Raider', 2001), (585, 'Monsters, Inc.', 2001), (1535, 'Spy Game', 2001), (12100, 'Windtalkers', 2002), (68724, 'Elysium', 2013), (290595, "The Huntsman: Winter's War", 2016), (399361, 'Triple Frontier', 2019), (365177, 'Borderlands', 2024), (9619, "Dante's Peak", 1997), (335983, 'Venom', 2018), (696806, 'The Adam Project', 2022), (37834, 'Knight and Day', 2010), (602666, '唐人街探案3', 2021), (696506, 'Mickey 17', 2025), (1911, 'The 13th Warrior', 1999), (10865, 'Atlantis: The Lost Empire', 2001), (1894, 'Star Wars: Episode II - Attack of the Clones', 2002), (10996, 'Stuart Little 2', 2002), (9471, "Charlie's Angels: Full Throttle", 2003), (9477, 'King Arthur', 2004), (2048, 'I, Robot', 2004), (920, 'Cars', 2006), (7459, 'Speed Racer', 2008), (42888, 'How Do You Know', 2010), (40805, 'The Green Hornet', 2011), (50620, 'The Twilight Saga: Breaking Dawn - Part 2', 2012), (87827, 'Life of Pi', 2012), (75612, 'Oblivion', 2013), (76170, 'The Wolverine', 2013), (97020, 'RoboCop', 2014), (166424, 'Fantastic Four', 2015), (291805, 'Now You See Me 2', 2016), (324668, 'Jason Bourne', 2016), (274855, 'Geostorm', 2017), (427641, 'Rampage', 2018), (426543, 'The Nutcracker and the Four Realms', 2018), (335787, 'Uncharted', 2022), (592831, 'Megalopolis', 2024), (912649, 'Venom: The Last Dance', 2024), (1155281, '封神第二部：战火西岐', 2025), (1062722, 'Frankenstein', 2025), (939243, 'Sonic the Hedgehog 3', 2024), (8871, 'How the Grinch Stole Christmas', 2000), (415, 'Batman & Robin', 1997), (955, 'Mission: Impossible II', 2000), (671, "Harry Potter and the Philosopher's Stone", 2001), (435, 'The Day After Tomorrow', 2004), (591, 'The Da Vinci Code', 2006), (18823, 'Clash of the Titans', 2010), (51497, 'Fast Five', 2011), (12445, 'Harry Potter and the Deathly Hallows: Part 2', 2011), (58574, 'Sherlock Holmes: A Game of Shadows', 2011), (64635, 'Total Recall', 2012), (86834, 'Noah', 2014), (98566, 'Teenage Mutant Ninja Turtles', 2014), (131631, 'The Hunger Games: Mockingjay - Part 1', 2014), (136799, 'Trolls', 2016), (262841, 'Monster Trucks', 2016), (121856, "Assassin's Creed", 2016), (295693, 'The Boss Baby', 2017), (282035, 'The Mummy', 2017), (447200, 'Skyscraper', 2018), (512200, 'Jumanji: The Next Level', 2019), (475430, 'Artemis Fowl', 2020), (412656, 'Chaos Walking', 2021), (787699, 'Wonka', 2023), (746036, 'The Fall Guy', 2024), (1635, 'The Island', 2005), (181533, 'Night at the Museum: Secret of the Tomb', 2014), (10567, 'Dinosaur', 2000), (10009, 'Brother Bear', 2003), (166428, 'How to Train Your Dragon: The Hidden World', 2019), (615656, 'Meg 2: The Trench', 2023), (929, 'Godzilla', 1998), (37135, 'Tarzan', 1999), (2133, 'The Perfect Storm', 2000), (8961, 'Bad Boys II', 2003), (7364, 'Sahara', 2005), (1495, 'Kingdom of Heaven', 2005), (1979, 'Fantastic Four: Rise of the Silver Surfer', 2007), (6637, 'National Treasure: Book of Secrets', 2007), (9502, 'Kung Fu Panda', 2008), (6972, 'Australia', 2008), (13183, 'Watchmen', 2009), (38055, 'Megamind', 2010), (17578, 'The Adventures of Tintin', 2011), (417859, 'Puss in Boots', 2011), (65759, 'Happy Feet Two', 2011), (70981, 'Prometheus', 2012), (49040, 'The Bourne Legacy', 2012), (72559, 'G.I. Joe: Retaliation', 2013), (82700, 'After Earth', 2013), (49524, 'R.I.P.D.', 2013), (101299, 'The Hunger Games: Catching Fire', 2013), (102899, 'Ant-Man', 2015), (400650, 'Mary Poppins Returns', 2018), (539972, 'Kraven the Hunter', 2024), (74, 'War of the Worlds', 2005), (270946, 'Penguins of Madagascar', 2014), (10137, 'Stuart Little', 1999), (36643, 'The World Is Not Enough', 1999), (10048, 'Stealth', 2005), (82, 'Miami Vice', 2006), (44896, 'Rango', 2011), (49519, 'The Croods', 2013), (77950, 'Turbo', 2013), (228161, 'Home', 2015), (281957, 'The Revenant', 2015), (308531, 'Teenage Mutant Ninja Turtles: Out of the Shadows', 2016), (424783, 'Bumblebee', 2018), (2114, 'Final Fantasy: The Spirits Within', 2001), (1927, 'Hulk', 2003), (557, 'Spider-Man', 2002), (95, 'Armageddon', 1998), (944, 'Lethal Weapon 4', 1998), (676, 'Pearl Harbor', 2001), (608, 'Men in Black II', 2002), (9016, 'Treasure Planet', 2002), (616, 'The Last Samurai', 2003), (11774, "Lemony Snicket's A Series of Unfortunate Events", 2004), (5174, 'Rush Hour 3', 2007), (1726, 'Iron Man', 2008), (1771, 'Captain America: The First Avenger', 2011), (147441, 'Exodus: Gods and Kings', 2014), (205584, 'Gods of Egypt', 2016), (267935, 'The BFG', 2016), (363088, 'Ant-Man and the Wasp', 2018), (453405, 'Gemini Man', 2019), (36669, 'Die Another Day', 2002), (43074, 'Ghostbusters', 2016), (1735, 'The Mummy: Tomb of the Dragon Emperor', 2008), (56292, 'Mission: Impossible - Ghost Protocol', 2011), (80321, "Madagascar 3: Europe's Most Wanted", 2012), (81188, 'Rise of the Guardians', 2012), (82703, 'Mr. Peabody & Sherman', 2014), (82702, 'How to Train Your Dragon 2', 2014), (140300, 'Kung Fu Panda 3', 2016), (346698, 'Barbie', 2023), (406759, 'Moonfall', 2022), (11619, 'Flushed Away', 2006), (297762, 'Wonder Woman', 2017), (604, 'The Matrix Reloaded', 2003), (605, 'The Matrix Revolutions', 2003), (8619, 'Master and Commander: The Far Side of the World', 2003), (809, 'Shrek 2', 2004), (272, 'Batman Begins', 2005), (118, 'Charlie and the Chocolate Factory', 2005), (9982, 'Chicken Little', 2005), (674, 'Harry Potter and the Goblet of Fire', 2005), (956, 'Mission: Impossible III', 2006), (36557, 'Casino Royale', 2006), (1267, 'Meet the Robinsons', 2007), (1858, 'Transformers', 2007), (2062, 'Ratatouille', 2007), (675, 'Harry Potter and the Order of the Phoenix', 2007), (5559, 'Bee Movie', 2007), (6479, 'I Am Legend', 2007), (1724, 'The Incredible Hulk', 2008), (8960, 'Hancock', 2008), (10527, 'Madagascar: Escape 2 Africa', 2008), (13053, 'Bolt', 2008), (4922, 'The Curious Case of Benjamin Button', 2008), (13448, 'Angels & Demons', 2009), (2080, 'X-Men Origins: Wolverine', 2009), (13475, 'Star Trek', 2009), (18360, 'Night at the Museum: Battle of the Smithsonian', 2009), (19585, 'G-Force', 2009), (7978, 'The Wolfman', 2010), (10196, 'The Last Airbender', 2010), (27022, "The Sorcerer's Apprentice", 2010), (50321, 'Mars Needs Moms', 2011), (10195, 'Thor', 2011), (49444, 'Kung Fu Panda 2', 2011), (57165, 'Wrath of the Titans', 2012), (62213, 'Dark Shadows', 2012), (117251, 'White House Down', 2013), (109445, 'Frozen', 2013), (135397, 'Jurassic World', 2015), (177677, 'Mission: Impossible - Rogue Nation', 2015), (266647, 'Pan', 2015), (269149, 'Zootopia', 2016), (277834, 'Moana', 2016), (311324, 'The Great Wall', 2016), (281338, 'War for the Planet of the Apes', 2017), (268896, 'Pacific Rim: Uprising', 2018), (345940, 'The Meg', 2018), (447404, 'Pokémon Detective Pikachu', 2019), (330457, 'Frozen II', 2019), (509967, '6 Underground', 2019), (379686, 'Space Jam: A New Legacy', 2021), (566525, 'Shang-Chi and the Legend of the Ten Rings', 2021), (568124, 'Encanto', 2021), (532639, 'Pinocchio', 2022), (823464, 'Godzilla x Kong: The New Empire', 2024), (280180, 'Beverly Hills Cop: Axel F', 2024), (402431, 'Wicked', 2024), (1241982, 'Moana 2', 2024), (950387, 'A Minecraft Movie', 2025), (1087192, 'How to Train Your Dragon', 2025), (1022787, 'Elio', 2025), (967941, 'Wicked: For Good', 2025), (1084242, 'Zootopia 2', 2025), (493529, 'Dungeons & Dragons: Honor Among Thieves', 2023), (299537, 'Captain Marvel', 2019), (1263256, 'Happy Gilmore 2', 2025), (1966, 'Alexander', 2004), (10140, 'The Chronicles of Narnia: The Voyage of the Dawn Treader', 2010), (87101, 'Terminator Genisys', 2015), (718821, 'Twisters', 2024), (616747, 'Haunted Mansion', 2023), (749170, 'Heads of State', 2025), (993710, 'Back in Action', 2025), (398978, 'The Irishman', 2019), (1639, 'Speed 2: Cruise Control', 1997), (7131, 'Van Helsing', 2004), (503, 'Poseidon', 2006), (810, 'Shrek the Third', 2007), (2310, 'Beowulf', 2007), (49538, 'X-Men: First Class', 2011), (82992, 'Fast & Furious 6', 2013), (124905, 'Godzilla', 2014), (131634, 'The Hunger Games: Mockingjay - Part 2', 2015), (68735, 'Warcraft', 2016), (321612, 'Beauty and the Beast', 2017), (297802, 'Aquaman', 2018), (429617, 'Spider-Man: Far From Home', 2019), (512195, 'Red Notice', 2021), (653346, 'Kingdom of the Planet of the Apes', 2024), (49849, 'Cowboys & Aliens', 2011), (5255, 'The Polar Express', 2004), (10191, 'How to Train Your Dragon', 2010), (10192, 'Shrek Forever After', 2010), (82690, 'Wreck-It Ralph', 2012), (177572, 'Big Hero 6', 2014), (47933, 'Independence Day: Resurgence', 2016), (753342, 'Napoleon', 2023), (786892, 'Furiosa: A Mad Max Saga', 2024), (8487, 'Wild Wild West', 1999), (20526, 'TRON: Legacy', 2010), (44826, 'Hugo', 2011), (58595, 'Snow White and the Huntsman', 2012), (76338, 'Thor: The Dark World', 2013), (100402, 'Captain America: The Winter Soldier', 2014), (119450, 'Dawn of the Planet of the Apes', 2014), (118340, 'Guardians of the Galaxy', 2014), (241259, 'Alice Through the Looking Glass', 2016), (351286, 'Jurassic World: Fallen Kingdom', 2018), (399579, 'Alita: Battle Angel', 2019), (329996, 'Dumbo', 2019), (373571, 'Godzilla: King of the Monsters', 2019), (9804, 'Waterworld', 1995), (652, 'Troy', 2004), (2698, 'Evan Almighty', 2007), (15512, 'Monsters vs Aliens', 2009), (14160, 'Up', 2009), (14869, 'G.I. Joe: The Rise of Cobra', 2009), (64686, '47 Ronin', 2013), (105864, 'The Good Dinosaur', 2015), (278927, 'The Jungle Book', 2016), (297761, 'Suicide Squad', 2016), (274857, 'King Arthur: Legend of the Sword', 2017), (260514, 'Cars 3', 2017), (315635, 'Spider-Man: Homecoming', 2017), (333339, 'Ready Player One', 2018), (404368, 'Ralph Breaks the Internet', 2018), (407436, 'Mowgli: Legend of the Jungle', 2018), (301528, 'Toy Story 4', 2019), (448119, 'Dolittle', 2020), (508947, 'Turning Red', 2022), (800158, 'The Killer', 2023), (1022796, 'Wish', 2023), (1054867, 'One Battle After Another', 2025), (76757, 'Jupiter Ascending', 2015), (339964, 'Valerian and the City of a Thousand Planets', 2017), (137113, 'Edge of Tomorrow', 2014), (246655, 'X-Men: Apocalypse', 2016), (411, 'The Chronicles of Narnia: The Lion, the Witch and the Wardrobe', 2005), (2268, 'The Golden Compass', 2007), (10681, 'WALL·E', 2008), (68726, 'Pacific Rim', 2013), (102651, 'Maleficent', 2014), (258489, 'The Legend of Tarzan', 2016), (284052, 'Doctor Strange', 2016), (259316, 'Fantastic Beasts and Where to Find Them', 2016), (284053, 'Thor: Ragnarok', 2017), (877269, 'Strange World', 2022), (822119, 'Captain America: Brave New World', 2025), (986056, 'Thunderbolts*', 2025), (1234821, 'Jurassic World Rebirth', 2025), (420817, 'Aladdin', 2019), (217, 'Indiana Jones and the Kingdom of the Crystal Skull', 2008), (62177, 'Brave', 2012), (188927, 'Star Trek Beyond', 2016), (293167, 'Kong: Skull Island', 2017), (420809, 'Maleficent: Mistress of Evil', 2019), (290859, 'Terminator: Dark Fate', 2019), (436969, 'The Suicide Squad', 2021), (414906, 'The Batman', 2022), (54138, 'Star Trek Into Darkness', 2013), (168259, 'Furious 7', 2015), (158852, 'Tomorrowland', 2015), (624860, 'The Matrix Resurrections', 2021), (693134, 'Dune: Part Two', 2024), (889737, 'Joker: Folie à Deux', 2024), (38356, 'Transformers: Dark of the Moon', 2011), (81005, 'Jack the Giant Slayer', 2013), (667538, 'Transformers: Rise of the Beasts', 2023), (296, 'Terminator 3: Rise of the Machines', 2003), (558, 'Spider-Man 2', 2004), (58, "Pirates of the Caribbean: Dead Man's Chest", 2006), (10764, 'Quantum of Solace', 2008), (534, 'Terminator Salvation', 2009), (8373, 'Transformers: Revenge of the Fallen', 2009), (14161, '2012', 2009), (17979, 'A Christmas Carol', 2009), (12155, 'Alice in Wonderland', 2010), (10138, 'Iron Man 2', 2010), (20662, 'Robin Hood', 2010), (9543, 'Prince of Persia: The Sands of Time', 2010), (10193, 'Toy Story 3', 2010), (49013, 'Cars 2', 2011), (44912, 'Green Lantern', 2011), (68728, 'Oz the Great and Powerful', 2013), (68721, 'Iron Man 3', 2013), (72190, 'World War Z', 2013), (62211, 'Monsters University', 2013), (102382, 'The Amazing Spider-Man 2', 2014), (127380, 'Finding Dory', 2016), (330459, 'Rogue One: A Star Wars Story', 2016), (283995, 'Guardians of the Galaxy Vol. 2', 2017), (284054, 'Black Panther', 2018), (260513, 'Incredibles 2', 2018), (338952, 'Fantastic Beasts: The Crimes of Grindelwald', 2018), (320288, 'Dark Phoenix', 2019), (384018, 'Fast & Furious Presents: Hobbs & Shaw', 2019), (508439, 'Onward', 2020), (337401, 'Mulan', 2020), (464052, 'Wonder Woman 1984', 2020), (399566, 'Godzilla vs. Kong', 2021), (385128, 'F9', 2021), (337404, 'Cruella', 2021), (508943, 'Luca', 2021), (497698, 'Black Widow', 2021), (451048, 'Jungle Cruise', 2021), (588228, 'The Tomorrow War', 2021), (779029, '长津湖', 2021), (524434, 'Eternals', 2021), (634649, 'Spider-Man: No Way Home', 2021), (928123, '长津湖之水门桥', 2022), (338953, 'Fantastic Beasts: The Secrets of Dumbledore', 2022), (718789, 'Lightyear', 2022), (725201, 'The Gray Man', 2022), (436270, 'Black Adam', 2022), (640146, 'Ant-Man and the Wasp: Quantumania', 2023), (976573, 'Elemental', 2023), (466420, 'Killers of the Flower Moon', 2023), (848538, 'Argylle', 2024), (1022789, 'Inside Out 2', 2024), (533535, 'Deadpool & Wolverine', 2024), (762509, 'Mufasa: The Lion King', 2024), (617126, 'The Fantastic 4: First Steps', 2025), (577922, 'Tenet', 2020), (572802, 'Aquaman and the Lost Kingdom', 2023), (254, 'King Kong', 2005), (44833, 'Battleship', 2012), (36668, 'X-Men: The Last Stand', 2006), (91314, 'Transformers: Age of Extinction', 2014), (812583, 'Wake Up Dead Man: A Knives Out Mystery', 2025), (1930, 'The Amazing Spider-Man', 2012), (57201, 'The Lone Ranger', 2013), (335988, 'Transformers: The Last Knight', 2017), (24428, 'The Avengers', 2012), (298618, 'The Flash', 2023), (575264, 'Mission: Impossible - Dead Reckoning Part One', 2023), (533533, 'TRON: Ares', 2025), (1452, 'Superman Returns', 2006), (2454, 'The Chronicles of Narnia: Prince Caspian', 2008), (41154, 'Men in Black 3', 2012), (49521, 'Man of Steel', 2013), (1061474, 'Superman', 2025), (166426, 'Pirates of the Caribbean: Dead Men Tell No Tales', 2017), (99861, 'Avengers: Age of Ultron', 2015), (206647, 'Spectre', 2015), (140607, 'Star Wars: The Force Awakens', 2015), (767, 'Harry Potter and the Half-Blood Prince', 2009), (12444, 'Harry Potter and the Deathly Hallows: Part 1', 2010), (49026, 'The Dark Knight Rises', 2012), (49051, 'The Hobbit: An Unexpected Journey', 2012), (57158, 'The Hobbit: The Desolation of Smaug', 2013), (127585, 'X-Men: Days of Future Past', 2014), (122917, 'The Hobbit: The Battle of the Five Armies', 2014), (209112, 'Batman v Superman: Dawn of Justice', 2016), (271110, 'Captain America: Civil War', 2016), (337339, 'The Fate of the Furious', 2017), (348350, 'Solo: A Star Wars Story', 2018), (370172, 'No Time to Die', 2021), (616037, 'Thor: Love and Thunder', 2022), (505642, 'Black Panther: Wakanda Forever', 2022), (447365, 'Guardians of the Galaxy Vol. 3', 2023), (845781, 'Red One', 2024), (559, 'Spider-Man 3', 2007), (38757, 'Tangled', 2010), (420818, 'The Lion King', 2019), (49529, 'John Carter', 2012), (447273, 'Snow White', 2025), (609681, 'The Marvels', 2023), (335977, 'Indiana Jones and the Dial of Destiny', 2023), (453395, 'Doctor Strange in the Multiverse of Madness', 2022), (447277, 'The Little Mermaid', 2023), (285, "Pirates of the Caribbean: At World's End", 2007), (141052, 'Justice League', 2017), (181808, 'Star Wars: The Last Jedi', 2017), (299536, 'Avengers: Infinity War', 2018), (911430, 'F1', 2025), (558449, 'Gladiator II', 2024), (777443, 'The Electric State', 2025), (385687, 'Fast X', 2023), (83533, 'Avatar: Fire and Ash', 2025), (1865, 'Pirates of the Caribbean: On Stranger Tides', 2011), (575265, 'Mission: Impossible - The Final Reckoning', 2025), (76600, 'Avatar: The Way of Water', 2022), (181812, 'Star Wars: The Rise of Skywalker', 2019), (507086, 'Jurassic World Dominion', 2022)]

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
}
_MC_HEADERS = {
    "User-Agent": _UA,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
    "Referer": "https://www.metacritic.com/",
}

_POOL = concurrent.futures.ThreadPoolExecutor(max_workers=28, thread_name_prefix="critics")

_CACHE = {}           # cache_key -> (expires_at, data_dict)
_CACHE_LOCK = threading.Lock()
_CACHE_MAX = 4000

_SNAP_VER = 0
_SNAP_CACHE = (None, None, None)  # (ver, etag, json_bytes)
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


def _load_imdb_dataset_sync():
    global _IMDB_DS_IDS, _IMDB_DS_VALS, _IMDB_DS_LOADED_AT, _IMDB_DS_LOADING
    with _IMDB_DS_LOCK:
        if _IMDB_DS_LOADING:
            return
        _IMDB_DS_LOADING = True
    try:
        if _try_load_imdb_bin():
            return
        r = _SESSION.get(
            "https://datasets.imdbws.com/title.ratings.tsv.gz",
            headers={"User-Agent": _UA},
            stream=True,
            timeout=(6.0, 25.0),
        )
        if not r.ok:
            return
        r.raw.decode_content = False
        ids = array.array("I")
        vals = array.array("B")
        prev_id = -1
        sorted_ok = True
        line_no = 0
        with gzip.GzipFile(fileobj=r.raw) as gz:
            gz.readline()
            for raw_line in gz:
                line_no += 1
                if (line_no & 0x7FFF) == 0:
                    time.sleep(0.002)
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
                    if int(votes_b) < 50:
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
        if not ids:
            return
        if not sorted_ok:
            pairs = sorted(zip(ids, vals), key=lambda x: x[0])
            ids = array.array("I", (p[0] for p in pairs))
            vals = array.array("B", (p[1] for p in pairs))
        with _IMDB_DS_LOCK:
            _IMDB_DS_IDS = ids
            _IMDB_DS_VALS = vals
            _IMDB_DS_LOADED_AT = time.time()
        _save_imdb_bin(ids, vals)
    except Exception:
        pass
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


def _parse_rt_movie_html(page_html, target_year=None):
    if not page_html:
        return None
    page_years = set()
    for m in re.finditer(r'"(?:datePublished|dateCreated|releaseYear)"\s*:\s*"?(\d{4})', page_html):
        page_years.add(int(m.group(1)))
    for m in re.finditer(r'<rt-text[^>]*slot="metadataProp"[^>]*>\s*(\d{4})\s*</rt-text>', page_html):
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

    if rt is None:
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
                    ar = obj.get("aggregateRating")
                    if isinstance(ar, dict) and ar.get("ratingValue") is not None:
                        val = _safe_int(ar.get("ratingValue"))
                        if val is not None:
                            rt = val
                            break
                if rt is not None:
                    break
            except Exception:
                continue

    if rt is None:
        for pat in (
            r'<rt-text[^>]*slot=["\']criticsScore["\'][^>]*>\s*(\d{1,3})\s*%',
            r'tomatometerscore=["\'](\d{1,3})["\']',
            r'"criticsScore"\s*:\s*\{[^}]*"score"\s*:\s*"?(\d{1,3})"?',
        ):
            m = re.search(pat, page_html, re.I | re.S)
            if m:
                rt = _safe_int(m.group(1))
                if rt is not None:
                    break

    if rt_aud is None:
        for pat in (
            r'<rt-text[^>]*slot=["\']audienceScore["\'][^>]*>\s*(\d{1,3})\s*%',
            r'audiencescore=["\'](\d{1,3})["\']',
            r'"audienceScore"\s*:\s*\{[^}]*"score"\s*:\s*"?(\d{1,3})"?',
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

        rank = 0
        if target_norm and row_norm:
            if row_norm == target_norm:
                rank += 120
            elif target_norm in row_norm or row_norm in target_norm:
                rank += 50
            else:
                rank -= 40
        if ty and ry:
            diff = abs(ty - ry)
            if diff == 0:
                rank += 90
            elif diff == 1:
                rank += 60
            elif diff == 2:
                rank += 15
            else:
                rank -= 120
        if sc is not None:
            rank += 15

        if rank > best_rank:
            best_rank = rank
            best = {"rt": sc, "rt_url": href, "year": ry, "title": row_title}

    if best and best_rank >= 30:
        return best
    return None


def _probe_rt_url(url, year=""):
    try:
        r = _SESSION.get(url, headers=_RT_HEADERS, timeout=2.6)
        if not r.ok:
            return None
        parsed = _parse_rt_movie_html(r.text, target_year=year)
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
        if hit.get("rt") is not None:
            return {
                "rt": hit["rt"],
                "rt_audience": None,
                "rt_certified": False,
                "rt_url": hit["rt_url"],
            }
        return _probe_rt_url(hit["rt_url"], year=year)
    except Exception:
        return None


def _fetch_rt_direct(en_title, year="", known_url="", orig_title=""):
    if known_url and "rottentomatoes.com/m/" in known_url:
        hit = _probe_rt_url(known_url, year=year)
        if hit:
            return hit, False
    titles = []
    for t in (en_title, orig_title):
        t = str(t or "").strip()
        if t and re.search(r"[A-Za-z]", t) and t not in titles:
            titles.append(t)
    if not titles:
        return {}, False

    slugs = []
    for t in titles[:2]:
        bs = _slugify(t)
        if bs:
            if year and re.match(r"^\d{4}$", str(year)):
                u1 = "https://www.rottentomatoes.com/m/%s_%s" % (bs, year)
                if u1 not in slugs:
                    slugs.append(u1)
            u2 = "https://www.rottentomatoes.com/m/%s" % bs
            if u2 not in slugs:
                slugs.append(u2)
        if ":" in t:
            hs = _slugify(t.split(":", 1)[0])
            if hs and year and re.match(r"^\d{4}$", str(year)):
                u3 = "https://www.rottentomatoes.com/m/%s_%s" % (hs, year)
                if u3 not in slugs:
                    slugs.append(u3)

    tasks = [_POOL.submit(_probe_rt_search, titles[0], year)]
    for u in slugs[:2]:
        tasks.append(_POOL.submit(_probe_rt_url, u, year))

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


def _fetch_meta_direct(imdb_id="", en_title="", year="", orig_title="", need_imdb=False):
    titles = []
    for t in (en_title, orig_title):
        t = str(t or "").strip()
        if t and re.search(r"[A-Za-z]", t) and t not in titles:
            titles.append(t)

    mc_urls = []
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
            tasks.append(_POOL.submit(_fetch_imdb_graphql, imdb_id, 1.8))
        tasks.append(_POOL.submit(_probe_imdb_meta, imdb_id, 2.3))
    for u in mc_urls[:2]:
        tasks.append(_POOL.submit(_probe_mc_url, u, year, 2.0))
    if titles and not _is_mc_dead():
        tasks.append(_POOL.submit(_probe_mc_search, titles[0], year, 2.0))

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


def _store_final(ckey, out, want_rt=False, want_meta=False, rt_timed_out=False, mc_timed_out=False):
    _hydrate_imdb_from_ds(out)
    ds_ready = _imdb_ds_ready()
    imdb_missing_cold = bool(out.get("imdb") is None and out.get("imdbId") and not ds_ready)
    rt_incomplete = bool(want_rt and out.get("rt") is None and rt_timed_out)
    meta_incomplete = bool(want_meta and out.get("meta") is None and mc_timed_out)

    out["_rtDone"] = not rt_incomplete
    out["_metaDone"] = (not meta_incomplete) and (not imdb_missing_cold)
    has_any = any(out.get(k) is not None for k in ("imdb", "meta", "rt", "rtAudience"))
    is_complete = bool(has_any and out["_rtDone"] and out["_metaDone"])
    out["_complete"] = is_complete

    if is_complete:
        has_all = (out.get("imdb") is not None and out.get("meta") is not None and out.get("rt") is not None)
        _cache_set(ckey, out, ram_ttl=86400 if has_all else 14400, db_ttl=86400 * (30 if has_all else 7))
    elif has_any:
        _ram_set(ckey, out, 300 if not imdb_missing_cold else 45, bump_snap=True)
    else:
        _ram_set(ckey, out, 30)
    return out


def _parallel_race(ckey, tmdb_id, imdb_id, en_title, year, omdb_key, tmdb_key, fast_budget=1.15, skip_omdb=False):
    """진정한 1-Pass 병렬 레이스:
       t=0에 TMDB + OMDb + GraphQL + RT + MC를 동시 발사!
       - 3종 모두 모이거나 fast_budget(1.15s)에 도달하면 즉시 반환
       - 아직 진행 중인 RT/MC 퓨처는 재시작 없이 그대로 _RT_BG_EVENTS 백그라운드 마무리로 인계!"""
    has_ascii_en = bool(en_title and re.search(r"[A-Za-z]", en_title))
    use_omdb = (not skip_omdb) and (not _is_omdb_dead(omdb_key))

    out = {
        "imdbId": imdb_id or None,
        "imdb": _imdb_dataset_rating(imdb_id) if imdb_id else None,
        "meta": None,
        "rt": None,
        "rtAudience": None,
        "rtCertified": False,
        "rtUrl": None,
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

    if tmdb_id and tmdb_key and (not imdb_id or not has_ascii_en):
        futs["tm"] = _POOL.submit(_fetch_tmdb_en, tmdb_id, tmdb_key, 2.5)
    if imdb_id:
        if use_omdb:
            futs["om"] = _POOL.submit(_fetch_omdb, imdb_id, en_title, year, omdb_key, 2.2)
            started_om_iid = True
        if not _is_gql_dead():
            futs["gql"] = _POOL.submit(_fetch_imdb_graphql, imdb_id, 1.8)
            started_gql = True
    elif has_ascii_en and use_omdb:
        futs["om_t"] = _POOL.submit(_fetch_omdb, "", en_title, year, omdb_key, 2.0)

    if has_ascii_en:
        futs["rt"] = _POOL.submit(_fetch_rt_direct, en_title, year, "", "")
        started_rt = True
        futs["mc"] = _POOL.submit(_fetch_meta_direct, imdb_id, en_title, year, "", out["imdb"] is None)
        started_mc = True

    def _apply_result(tag, val):
        nonlocal started_rt, started_mc, started_om_iid, started_gql
        if not val:
            return
        if tag == "tm" and isinstance(val, dict):
            if val.get("imdb_id"):
                out["imdbId"] = val["imdb_id"]
                _hydrate_imdb_from_ds(out)
            if val.get("en_title"):
                out["_en"] = val["en_title"]
            if val.get("orig_title"):
                out["_orig"] = val["orig_title"]
            if val.get("year") and not out["_year"]:
                out["_year"] = val["year"]
            iid = out.get("imdbId") or ""
            if iid:
                if use_omdb and not started_om_iid and (out["meta"] is None or out["rt"] is None or out["imdb"] is None):
                    futs["om"] = _POOL.submit(_fetch_omdb, iid, out["_en"], out["_year"], omdb_key, 2.2)
                    started_om_iid = True
                if not started_gql and not _is_gql_dead() and (out["meta"] is None or out["imdb"] is None):
                    futs["gql"] = _POOL.submit(_fetch_imdb_graphql, iid, 1.8)
                    started_gql = True
            if not started_rt and out["rt"] is None and (out["_en"] or out["_orig"]):
                futs["rt"] = _POOL.submit(_fetch_rt_direct, out["_en"], out["_year"], out.get("rtUrl") or "", out["_orig"])
                started_rt = True
            if not started_mc and (out["meta"] is None or out["imdb"] is None) and (iid or out["_en"] or out["_orig"]):
                futs["mc"] = _POOL.submit(_fetch_meta_direct, iid, out["_en"], out["_year"], out["_orig"], out["imdb"] is None)
                started_mc = True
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
            if "tm" in futs and "tm" not in consumed and not out.get("imdbId") and (time.time() - deadline) < 0.45:
                rem = 0.25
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

    _ram_set(ckey, out, 120, bump_snap=any(out.get(k) is not None for k in ("imdb", "meta", "rt")))
    _handoff_bg_finish(ckey, dict(out), rem_futs, started_rt, started_mc)
    return out, True


def _handoff_bg_finish(ckey, base_out, rem_futs, started_rt, started_mc):
    with _RT_BG_LOCK:
        ev = _RT_BG_EVENTS.get(ckey)
        if ev is not None:
            return ev
        ev = threading.Event()
        _RT_BG_EVENTS[ckey] = ev

    def _job():
        try:
            out = _hydrate_imdb_from_ds(dict(base_out))
            futs = dict(rem_futs or {})
            rt_timed_out = False
            mc_timed_out = False

            if "tm" in futs:
                try:
                    tm_val = futs.pop("tm").result(timeout=1.5) or {}
                    if tm_val.get("imdb_id") and not out.get("imdbId"):
                        out["imdbId"] = tm_val["imdb_id"]
                        _hydrate_imdb_from_ds(out)
                    if tm_val.get("en_title") and not out.get("_en"):
                        out["_en"] = tm_val["en_title"]
                    if tm_val.get("orig_title") and not out.get("_orig"):
                        out["_orig"] = tm_val["orig_title"]
                    if tm_val.get("year") and not out.get("_year"):
                        out["_year"] = tm_val["year"]
                except Exception:
                    pass

            if not started_rt and out.get("rt") is None and (out.get("_en") or out.get("_orig") or out.get("rtUrl")):
                futs["rt"] = _POOL.submit(_fetch_rt_direct, out.get("_en") or "", out.get("_year") or "", out.get("rtUrl") or "", out.get("_orig") or "")
                started_rt_local = True
            else:
                started_rt_local = started_rt

            if not started_mc and (out.get("meta") is None or out.get("imdb") is None) and (out.get("imdbId") or out.get("_en") or out.get("_orig")):
                futs["mc"] = _POOL.submit(_fetch_meta_direct, out.get("imdbId") or "", out.get("_en") or "", out.get("_year") or "", out.get("_orig") or "", out.get("imdb") is None)
                started_mc_local = True
            else:
                started_mc_local = started_mc

            if futs:
                done, _ = concurrent.futures.wait(futs.values(), timeout=2.8)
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
                    if tag in ("om", "om_t") and isinstance(val, dict):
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

    _POOL.submit(_job)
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


def _boot_and_idle_seed_loop():
    """부팅 시 DB 캐시 -> RAM 일괄 적재 + IMDb 공식 데이터셋 로딩 + 유휴 시간 핵심작 영구 축적."""
    time.sleep(0.6)
    _preload_db_cache_to_ram()
    _load_imdb_dataset_sync()

    for tid, en_t, yr in _SEED_LIST:
        try:
            ckey = f"{_CACHE_VER}:t:{tid}"
            if _ram_get(ckey) is not None:
                continue
            while time.time() - _LAST_USER_REQ < 4.0:
                time.sleep(1.5)
            out, pending = _parallel_race(
                ckey, str(tid), "", en_t, str(yr), "", DEFAULT_TMDB_KEY,
                fast_budget=1.4, skip_omdb=True
            )
            if pending:
                with _RT_BG_LOCK:
                    ev = _RT_BG_EVENTS.get(ckey)
                if ev:
                    ev.wait(timeout=3.5)
            time.sleep(3.5)
        except Exception:
            time.sleep(5.0)

    while True:
        time.sleep(86400 if _imdb_ds_ready() else 300)
        _load_imdb_dataset_sync()


if os.environ.get("CRITICS_SKIP_BOOT_DS") != "1":
    threading.Thread(target=_boot_and_idle_seed_loop, daemon=True).start()


@bp.route("/api/critics/status", methods=["GET"])
def critics_status():
    with _IMDB_DS_LOCK:
        ds_cnt = len(_IMDB_DS_IDS)
        ds_loading = _IMDB_DS_LOADING
    with _CACHE_LOCK:
        ram_cnt = len(_CACHE)
    return jsonify({
        "ok": True,
        "ver": _CACHE_VER,
        "dsCount": ds_cnt,
        "dsReady": ds_cnt > 10000,
        "dsLoading": ds_loading,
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
        c_ver, c_etag, c_body = _SNAP_CACHE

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
        with _SNAP_LOCK:
            _SNAP_CACHE = (cur_ver, etag, body)
        c_etag, c_body = etag, body

    headers = {"ETag": c_etag, "Cache-Control": "public, max-age=120"}
    if request.headers.get("If-None-Match") == c_etag:
        return Response(status=304, headers=headers)
    return Response(c_body, mimetype="application/json", headers=headers)


@bp.route("/api/critics", methods=["GET"])
def get_critics():
    global _LAST_USER_REQ
    _LAST_USER_REQ = time.time()

    imdb_id = (request.args.get("imdb_id") or "").strip()
    tmdb_id = (request.args.get("tmdb_id") or "").strip()
    en_title = (request.args.get("en") or "").strip()
    year = (request.args.get("year") or "").strip()[:4]
    fast_mode = (request.args.get("fast") or "").strip() == "1"
    rt_only = (request.args.get("rt_only") or "").strip() == "1"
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

    if rt_only:
        with _RT_BG_LOCK:
            bg_ev = _RT_BG_EVENTS.get(ckey)
        if bg_ev is not None:
            bg_ev.wait(timeout=3.4)
            after_bg = _ram_get(ckey)
            if after_bg is not None:
                return jsonify(_public_payload(after_bg, rt_pending=False))

    cached = _cache_get_any(ckey, legacy_key)
    if cached is not None:
        rt_done = bool(cached.get("_rtDone") or cached.get("rt") is not None)
        meta_done = bool(cached.get("_metaDone") or cached.get("meta") is not None)
        need_rt = (not rt_done) and bool(cached.get("_en") or cached.get("_orig") or cached.get("rtUrl"))
        need_meta = (not meta_done) and bool(cached.get("imdbId") or cached.get("_en") or cached.get("_orig"))
        need_enrich = need_rt or need_meta
        if (not need_enrich) or fast_mode:
            if need_enrich and fast_mode:
                _handoff_bg_finish(ckey, cached, {}, False, False)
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
            ev = _handoff_bg_finish(ckey, cached, {}, False, False)
            ev.wait(timeout=3.2)
            done_obj = _ram_get(ckey) or cached
            return jsonify(_public_payload(done_obj, rt_pending=False))

        out, still_pending = _parallel_race(
            ckey, tmdb_id, imdb_id, en_title, year, omdb_key, tmdb_key,
            fast_budget=1.15 if fast_mode else 2.8,
            skip_omdb=False,
        )
        if fast_mode:
            return jsonify(_public_payload(out, rt_pending=still_pending))

        if still_pending:
            with _RT_BG_LOCK:
                ev = _RT_BG_EVENTS.get(ckey)
            if ev is not None:
                ev.wait(timeout=2.6)
            out = _ram_get(ckey) or out
        return jsonify(_public_payload(out, rt_pending=False))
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


@bp.route("/api/critics/batch", methods=["POST"])
def get_critics_batch():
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
        futs = {_POOL.submit(_lookup_meta_fast, tid, en, yr, omdb_key, tmdb_key): tid for (tid, en, yr) in todo[:12]}
        done, _ = concurrent.futures.wait(futs.keys(), timeout=4.2)
        for fut, tid in futs.items():
            if fut in done:
                try:
                    scores[tid] = fut.result()
                except Exception:
                    scores[tid] = {"meta": None, "imdb": None, "rt": None, "imdbId": None}
            else:
                scores[tid] = {"meta": None, "imdb": None, "rt": None, "imdbId": None}

    return jsonify({"ok": True, "scores": scores})
