// architect.js — 마인크래프트식 1인칭 실사 3D 시네마 아키텍트 엔진 (v302)
//   · 220종 실사 PBR 텍스처 & 광학 재질 (지연 로딩 + 캐시 재사용)
//   · 14종 건축 파츠 (블록·벽·슬래브·기둥·아치·유리창·계단·들보·네온·객석·물방울·아쿠아리움·가로수·램프)
//   · 1인칭 자유 비행(WASD/Space/Shift), 좌클릭 배치, 우클릭 삭제, P 페인트, I 스포이드, R 회전, Ctrl+Z/Y
import * as THREE from "/watchroom/vendor/three/build/three.module.js";

const TEX_BASE = "/watchroom/textures/";

export const ARCHITECT_CATEGORIES = [
  { id: "all",    label: "전체 (220)" },
  { id: "wood",   label: "원목 · 우드" },
  { id: "stone",  label: "석재 · 대리석 · 타일" },
  { id: "fabric", label: "벽돌 · 미장 · 벨벳 · 가죽" },
  { id: "metal",  label: "금속 · SF · 인더스트리얼" },
  { id: "glass",  label: "유리 · 아크릴 · 래커" },
  { id: "nature", label: "자연 · 잔디 · 수면" },
  { id: "neon",   label: "네온 · 발광 · 홀로그램" },
  { id: "retro",  label: "레트로 · 시네마 오마주" },
];

export const ARCHITECT_MATERIALS = [{"id":"wd_wal_nat","n":"내추럴 월넛","c":"wood","alb":"lounge/walnut_albedo.webp","nrm":"lounge/walnut_normal.webp","rgh":"lounge/walnut_rough.webp","ao":"lounge/walnut_ao.webp","col":"#9c765a","rough":0.38,"metal":0.04,"cc":0.35,"sw":"#78533b"},{"id":"wd_wal_smk","n":"스모크드 월넛","c":"wood","alb":"lounge/walnut_albedo.webp","nrm":"lounge/walnut_normal.webp","rgh":"lounge/walnut_rough.webp","ao":"lounge/walnut_ao.webp","col":"#5c4234","rough":0.42,"metal":0.04,"cc":0.3,"sw":"#463024"},{"id":"wd_wal_gld","n":"허니 티크","c":"wood","alb":"lounge/walnut_albedo.webp","nrm":"lounge/walnut_normal.webp","rgh":"lounge/walnut_rough.webp","ao":"lounge/walnut_ao.webp","col":"#c99762","rough":0.34,"metal":0.04,"cc":0.48,"sw":"#b07d48"},{"id":"wd_wal_chr","n":"체리 원목","c":"wood","alb":"lounge/walnut_albedo.webp","nrm":"lounge/walnut_normal.webp","rgh":"lounge/walnut_rough.webp","ao":"lounge/walnut_ao.webp","col":"#8d4336","rough":0.32,"metal":0.04,"cc":0.55,"sw":"#743227"},{"id":"wd_wal_ebn","n":"에보니 블랙 우드","c":"wood","alb":"lounge/walnut_albedo.webp","nrm":"lounge/walnut_normal.webp","rgh":"lounge/walnut_rough.webp","ao":"lounge/walnut_ao.webp","col":"#262220","rough":0.36,"metal":0.06,"cc":0.45,"sw":"#221e1c"},{"id":"wd_wal_ash","n":"화이트 애쉬","c":"wood","alb":"lounge/walnut_albedo.webp","nrm":"lounge/walnut_normal.webp","rgh":"lounge/walnut_rough.webp","ao":"lounge/walnut_ao.webp","col":"#dfd3c3","rough":0.48,"metal":0.02,"cc":0.15,"sw":"#cfc1ae"},{"id":"wd_wal_esp","n":"에스프레소 우드","c":"wood","alb":"lounge/walnut_albedo.webp","nrm":"lounge/walnut_normal.webp","rgh":"lounge/walnut_rough.webp","ao":"lounge/walnut_ao.webp","col":"#3c2a22","rough":0.4,"metal":0.04,"cc":0.4,"sw":"#33221a"},{"id":"wd_wal_oli","n":"올리브 우드","c":"wood","alb":"lounge/walnut_albedo.webp","nrm":"lounge/walnut_normal.webp","rgh":"lounge/walnut_rough.webp","ao":"lounge/walnut_ao.webp","col":"#8a8058","rough":0.44,"metal":0.03,"cc":0.25,"sw":"#776d49"},{"id":"wd_drk_std","n":"시네마 다크 우드","c":"wood","alb":"cinema/dark_wood_albedo.webp","nrm":"cinema/dark_wood_normal.webp","rgh":"cinema/dark_wood_rough.webp","ao":"cinema/dark_wood_ao.webp","col":"#7c5a44","rough":0.42,"metal":0.05,"cc":0.3,"sw":"#5c4030"},{"id":"wd_drk_mah","n":"마호가니 래커","c":"wood","alb":"cinema/dark_wood_albedo.webp","nrm":"cinema/dark_wood_normal.webp","rgh":"cinema/dark_wood_rough.webp","ao":"cinema/dark_wood_ao.webp","col":"#662226","rough":0.22,"metal":0.04,"cc":0.85,"sw":"#5a1c20"},{"id":"wd_drk_wsh","n":"화이트워시 우드","c":"wood","alb":"cinema/dark_wood_albedo.webp","nrm":"cinema/dark_wood_normal.webp","rgh":"cinema/dark_wood_rough.webp","ao":"cinema/dark_wood_ao.webp","col":"#e4e0d8","rough":0.56,"metal":0.02,"cc":0.1,"sw":"#d8d4ca"},{"id":"wd_drk_gry","n":"드리프트우드 그레이","c":"wood","alb":"cinema/dark_wood_albedo.webp","nrm":"cinema/dark_wood_normal.webp","rgh":"cinema/dark_wood_rough.webp","ao":"cinema/dark_wood_ao.webp","col":"#8a8884","rough":0.62,"metal":0.02,"cc":0.05,"sw":"#7d7b77"},{"id":"wd_drk_blu","n":"노르딕 블루 우드","c":"wood","alb":"cinema/dark_wood_albedo.webp","nrm":"cinema/dark_wood_normal.webp","rgh":"cinema/dark_wood_rough.webp","ao":"cinema/dark_wood_ao.webp","col":"#4e687c","rough":0.5,"metal":0.03,"cc":0.18,"sw":"#435b6e"},{"id":"wd_drk_grn","n":"세이지 그린 우드","c":"wood","alb":"cinema/dark_wood_albedo.webp","nrm":"cinema/dark_wood_normal.webp","rgh":"cinema/dark_wood_rough.webp","ao":"cinema/dark_wood_ao.webp","col":"#5a7360","rough":0.5,"metal":0.03,"cc":0.18,"sw":"#4e6654"},{"id":"wd_oak_std","n":"호그와트 오크","c":"wood","alb":"hogwarts/oak_albedo.webp","nrm":"hogwarts/oak_normal.webp","rgh":"hogwarts/oak_rough.webp","col":"#a8825a","rough":0.52,"metal":0.03,"cc":0.2,"sw":"#8f6b46"},{"id":"wd_oak_ant","n":"앤티크 다크 오크","c":"wood","alb":"hogwarts/oak_albedo.webp","nrm":"hogwarts/oak_normal.webp","rgh":"hogwarts/oak_rough.webp","col":"#5e4430","rough":0.56,"metal":0.03,"cc":0.15,"sw":"#4c3524"},{"id":"wd_oak_brc","n":"스칸디 버치","c":"wood","alb":"hogwarts/oak_albedo.webp","nrm":"hogwarts/oak_normal.webp","rgh":"hogwarts/oak_rough.webp","col":"#e2cfb4","rough":0.46,"metal":0.02,"cc":0.22,"sw":"#d4be9f"},{"id":"wd_oak_car","n":"캐러멜 오크","c":"wood","alb":"hogwarts/oak_albedo.webp","nrm":"hogwarts/oak_normal.webp","rgh":"hogwarts/oak_rough.webp","col":"#b67844","rough":0.36,"metal":0.04,"cc":0.5,"sw":"#9e6334"},{"id":"wd_red_std","n":"다이너 레드 우드","c":"wood","alb":"jackrabbit/red_wood_albedo.webp","nrm":"jackrabbit/red_wood_normal.webp","col":"#b8443a","rough":0.36,"metal":0.04,"cc":0.55,"sw":"#9c342b"},{"id":"wd_red_pin","n":"빈티지 파인","c":"wood","alb":"jackrabbit/red_wood_albedo.webp","nrm":"jackrabbit/red_wood_normal.webp","col":"#d2a874","rough":0.48,"metal":0.02,"cc":0.25,"sw":"#be925c"},{"id":"wd_wsc_std","n":"고딕 웨인스코팅","c":"wood","alb":"hogwarts/wainscot_albedo.webp","nrm":"hogwarts/wainscot_normal.webp","col":"#7a5a42","rough":0.46,"metal":0.04,"cc":0.3,"sw":"#664834"},{"id":"wd_wsc_crm","n":"크림 몰딩 패널","c":"wood","alb":"hogwarts/wainscot_albedo.webp","nrm":"hogwarts/wainscot_normal.webp","col":"#ede6d8","rough":0.38,"metal":0.02,"cc":0.35,"sw":"#dfd7c8"},{"id":"wd_wsc_nvy","n":"네이비 몰딩 패널","c":"wood","alb":"hogwarts/wainscot_albedo.webp","nrm":"hogwarts/wainscot_normal.webp","col":"#24344c","rough":0.36,"metal":0.04,"cc":0.4,"sw":"#1e2c42"},{"id":"wd_wsc_for","n":"포레스트 몰딩 패널","c":"wood","alb":"hogwarts/wainscot_albedo.webp","nrm":"hogwarts/wainscot_normal.webp","col":"#1e3d30","rough":0.36,"metal":0.04,"cc":0.4,"sw":"#183328"},{"id":"wd_di_dado","n":"용문객잔 고목 하벽","c":"wood","alb":"wonder/di_dado_albedo.webp","nrm":"wonder/di_dado_normal.webp","rgh":"wonder/di_dado_rough.webp","col":"#a8886c","rough":0.64,"sw":"#785c44"},{"id":"wd_di_door","n":"용문객잔 빈티지 목문","c":"wood","alb":"wonder/di_door_albedo.webp","nrm":"wonder/di_door_normal.webp","rgh":"wonder/di_door_rough.webp","col":"#9c7252","rough":0.58,"sw":"#6e4b34"},{"id":"wd_slat_nat","n":"어쿠스틱 우드 슬랫 (내추럴)","c":"wood","col":"#b88858","rough":0.44,"proc":"wood_slat","sw":"repeating-linear-gradient(90deg,#9c7046 0 4px,#1c1612 4px 6px)"},{"id":"wd_slat_drk","n":"어쿠스틱 우드 슬랫 (월넛)","c":"wood","col":"#5e402e","rough":0.4,"proc":"wood_slat","sw":"repeating-linear-gradient(90deg,#523626 0 4px,#120e0c 4px 6px)"},{"id":"st_mrb_wht","n":"칼라카타 화이트 대리석","c":"stone","alb":"lounge/marble_albedo.webp","nrm":"lounge/marble_normal.webp","rgh":"lounge/marble_rough.webp","ao":"lounge/marble_ao.webp","col":"#f8fafc","rough":0.1,"metal":0.06,"cc":1.0,"sw":"#eef2f6"},{"id":"st_mrb_blk","n":"네로 마르퀴나 블랙","c":"stone","alb":"lounge/marble_albedo.webp","nrm":"lounge/marble_normal.webp","rgh":"lounge/marble_rough.webp","ao":"lounge/marble_ao.webp","col":"#22252b","rough":0.12,"metal":0.08,"cc":0.95,"sw":"#1d2026"},{"id":"st_mrb_emr","n":"에메랄드 그린 대리석","c":"stone","alb":"lounge/marble_albedo.webp","nrm":"lounge/marble_normal.webp","rgh":"lounge/marble_rough.webp","ao":"lounge/marble_ao.webp","col":"#266852","rough":0.12,"metal":0.08,"cc":0.95,"sw":"#1f5946"},{"id":"st_mrb_ros","n":"로즈 핑크 대리석","c":"stone","alb":"lounge/marble_albedo.webp","nrm":"lounge/marble_normal.webp","rgh":"lounge/marble_rough.webp","ao":"lounge/marble_ao.webp","col":"#e8c4ca","rough":0.12,"metal":0.05,"cc":0.92,"sw":"#dcb4bc"},{"id":"st_mrb_gld","n":"샴페인 골드 대리석","c":"stone","alb":"lounge/marble_albedo.webp","nrm":"lounge/marble_normal.webp","rgh":"lounge/marble_rough.webp","ao":"lounge/marble_ao.webp","col":"#e8d6b4","rough":0.12,"metal":0.07,"cc":0.95,"sw":"#d8c49e"},{"id":"st_mrb_sap","n":"사파이어 블루 대리석","c":"stone","alb":"lounge/marble_albedo.webp","nrm":"lounge/marble_normal.webp","rgh":"lounge/marble_rough.webp","ao":"lounge/marble_ao.webp","col":"#28527a","rough":0.12,"metal":0.08,"cc":0.95,"sw":"#214668"},{"id":"st_mrb_obs","n":"옵시디언 글로스 스톤","c":"stone","alb":"lounge/marble_albedo.webp","nrm":"lounge/marble_normal.webp","rgh":"lounge/marble_rough.webp","ao":"lounge/marble_ao.webp","col":"#14161c","rough":0.08,"metal":0.12,"cc":1.0,"sw":"#12141a"},{"id":"st_trv_std","n":"89 백화점 트래버틴","c":"stone","alb":"wonder/kd89_travertine_albedo.webp","nrm":"wonder/kd89_travertine_normal.webp","rgh":"wonder/kd89_travertine_rough.webp","col":"#e8dcc8","rough":0.42,"metal":0.03,"cc":0.3,"sw":"#d8cab4"},{"id":"st_trv_wrm","n":"로마 웜 트래버틴","c":"stone","alb":"wonder/kd89_travertine_albedo.webp","nrm":"wonder/kd89_travertine_normal.webp","rgh":"wonder/kd89_travertine_rough.webp","col":"#d4bca0","rough":0.48,"metal":0.02,"cc":0.2,"sw":"#c2a88c"},{"id":"st_trv_sil","n":"실버 트래버틴","c":"stone","alb":"wonder/kd89_travertine_albedo.webp","nrm":"wonder/kd89_travertine_normal.webp","rgh":"wonder/kd89_travertine_rough.webp","col":"#c4c8cc","rough":0.44,"metal":0.04,"cc":0.25,"sw":"#b0b4b8"},{"id":"st_con_raw","n":"노출 콘크리트 (라이트)","c":"stone","alb":"allianz/concrete_albedo.webp","nrm":"allianz/concrete_normal.webp","rgh":"allianz/concrete_rough.webp","col":"#cfd4dc","rough":0.78,"metal":0.04,"cc":0.05,"sw":"#aeb4bc"},{"id":"st_con_drk","n":"안도 다크 콘크리트","c":"stone","alb":"allianz/concrete_albedo.webp","nrm":"allianz/concrete_normal.webp","rgh":"allianz/concrete_rough.webp","col":"#5c626c","rough":0.72,"metal":0.06,"cc":0.1,"sw":"#4c525c"},{"id":"st_con_pol","n":"폴리시드 콘크리트","c":"stone","alb":"allianz/concrete_albedo.webp","nrm":"allianz/concrete_normal.webp","rgh":"allianz/concrete_rough.webp","col":"#8c929c","rough":0.26,"metal":0.08,"cc":0.65,"sw":"#787e88"},{"id":"st_con_snd","n":"샌드스톤 콘크리트","c":"stone","alb":"allianz/concrete_albedo.webp","nrm":"allianz/concrete_normal.webp","rgh":"allianz/concrete_rough.webp","col":"#d6c8b2","rough":0.8,"metal":0.02,"cc":0.05,"sw":"#c0b098"},{"id":"st_hog_std","n":"호그와트 고딕 석재","c":"stone","alb":"hogwarts/stone_albedo.webp","nrm":"hogwarts/stone_normal.webp","rgh":"hogwarts/stone_rough.webp","col":"#c4bcb0","rough":0.86,"metal":0.02,"cc":0.0,"sw":"#8f877b"},{"id":"st_hog_mos","n":"이끼 낀 고성 석재","c":"stone","alb":"hogwarts/stone_albedo.webp","nrm":"hogwarts/stone_normal.webp","rgh":"hogwarts/stone_rough.webp","col":"#8ea084","rough":0.88,"metal":0.02,"cc":0.0,"sw":"#6c7e62"},{"id":"st_hog_slt","n":"다크 슬레이트 석재","c":"stone","alb":"hogwarts/stone_albedo.webp","nrm":"hogwarts/stone_normal.webp","rgh":"hogwarts/stone_rough.webp","col":"#4a525e","rough":0.74,"metal":0.05,"cc":0.1,"sw":"#3b424c"},{"id":"st_hog_flr","n":"고딕 플래그스톤 바닥","c":"stone","alb":"hogwarts/floor_albedo.webp","nrm":"hogwarts/floor_normal.webp","rgh":"hogwarts/floor_rough.webp","col":"#b8b0a4","rough":0.72,"sw":"#787066"},{"id":"st_vlt","n":"샤넬 볼트 콘크리트","c":"stone","alb":"chanel/vault_concrete_albedo.webp","nrm":"chanel/vault_concrete_normal.webp","rgh":"chanel/vault_concrete_rough.webp","ao":"chanel/vault_concrete_ao.webp","col":"#8a8e96","rough":0.68,"sw":"#6a6e76"},{"id":"st_grn","n":"맨해튼 화강암","c":"stone","alb":"starklab/nyc_granite_alb.webp","nrm":"starklab/nyc_granite_nrm.webp","rgh":"starklab/nyc_granite_rgh.webp","col":"#a4a8b0","rough":0.45,"sw":"#82868e"},{"id":"st_ter","n":"뉴욕 테라코타 석재","c":"stone","alb":"starklab/nyc_terracotta_alb.webp","nrm":"starklab/nyc_terracotta_nrm.webp","rgh":"starklab/nyc_terracotta_rgh.webp","col":"#c87a58","rough":0.62,"sw":"#a86244"},{"id":"st_fld","n":"다이너 필드스톤","c":"stone","alb":"jackrabbit/fieldstone_albedo.webp","nrm":"jackrabbit/fieldstone_normal.webp","rgh":"jackrabbit/fieldstone_rough.webp","col":"#b8aa98","rough":0.88,"sw":"#8c7e6c"},{"id":"st_ash","n":"애슐라 석조 블록","c":"stone","alb":"wonder/a16_ashlar_albedo.webp","nrm":"wonder/a16_ashlar_normal.webp","rgh":"wonder/a16_ashlar_rough.webp","ao":"wonder/a16_ashlar_ao.webp","col":"#dad2c4","rough":0.8,"sw":"#beb6a8"},{"id":"st_pav","n":"보도블록 석재","c":"stone","alb":"wonder/a16_pavement_albedo.webp","nrm":"wonder/a16_pavement_normal.webp","rgh":"wonder/a16_pavement_rough.webp","ao":"wonder/a16_pavement_ao.webp","col":"#c4c6cc","rough":0.84,"sw":"#989aa0"},{"id":"st_til_aqu","n":"풀코어 아쿠아 타일","c":"stone","alb":"wonder/pc_tile_albedo.webp","nrm":"wonder/pc_tile_normal.webp","rgh":"wonder/pc_tile_rough.webp","ao":"wonder/pc_tile_ao.webp","col":"#94ecff","rough":0.14,"metal":0.05,"cc":0.9,"sw":"#68d8f4"},{"id":"st_til_wht","n":"스파 화이트 타일","c":"stone","alb":"wonder/pc_tile_albedo.webp","nrm":"wonder/pc_tile_normal.webp","rgh":"wonder/pc_tile_rough.webp","ao":"wonder/pc_tile_ao.webp","col":"#f4f8fc","rough":0.16,"metal":0.04,"cc":0.85,"sw":"#e6eef4"},{"id":"st_til_mnt","n":"민트 세라믹 타일","c":"stone","alb":"wonder/pc_tile_albedo.webp","nrm":"wonder/pc_tile_normal.webp","rgh":"wonder/pc_tile_rough.webp","ao":"wonder/pc_tile_ao.webp","col":"#88e8c8","rough":0.16,"metal":0.04,"cc":0.85,"sw":"#68d4b0"},{"id":"st_til_pnk","n":"파스텔 핑크 타일","c":"stone","alb":"wonder/pc_tile_albedo.webp","nrm":"wonder/pc_tile_normal.webp","rgh":"wonder/pc_tile_rough.webp","ao":"wonder/pc_tile_ao.webp","col":"#f4c2d4","rough":0.18,"metal":0.04,"cc":0.82,"sw":"#e4a8be"},{"id":"st_til_cbl","n":"코발트 블루 타일","c":"stone","alb":"wonder/pc_tile_albedo.webp","nrm":"wonder/pc_tile_normal.webp","rgh":"wonder/pc_tile_rough.webp","ao":"wonder/pc_tile_ao.webp","col":"#2468d8","rough":0.14,"metal":0.06,"cc":0.92,"sw":"#1c54b8"},{"id":"st_hk_til","n":"94 홍콩 그린 타일","c":"stone","alb":"wonder/hk_tile_albedo.webp","nrm":"wonder/hk_tile_normal.webp","rgh":"wonder/hk_tile_rough.webp","ao":"wonder/hk_tile_ao.webp","col":"#98c4a8","rough":0.42,"sw":"#588468"},{"id":"st_ms_til","n":"몰소프트 아트리움 타일","c":"stone","alb":"wonder/ms_tile_albedo.webp","nrm":"wonder/ms_tile_normal.webp","rgh":"wonder/ms_tile_rough.webp","ao":"wonder/ms_tile_ao.webp","col":"#f2e6ea","rough":0.22,"cc":0.8,"sw":"#e2cfd6"},{"id":"st_kd_flr","n":"89 백화점 대리석 바닥","c":"stone","alb":"wonder/kd89_floor_albedo.webp","nrm":"wonder/kd89_floor_normal.webp","rgh":"wonder/kd89_floor_rough.webp","ao":"wonder/kd89_floor_ao.webp","col":"#eee4d6","rough":0.18,"cc":0.85,"sw":"#dcd0be"},{"id":"st_wg_flr","n":"갤러리 화이트 타일","c":"stone","alb":"wonder/wg_tile_floor_albedo.webp","nrm":"wonder/wg_tile_floor_normal.webp","rgh":"wonder/wg_tile_floor_rough.webp","ao":"wonder/wg_tile_floor_ao.webp","col":"#f4f6fa","rough":0.14,"cc":0.9,"sw":"#e4e8f0"},{"id":"st_trz_w","n":"테라조 화이트","c":"stone","col":"#f0eee8","rough":0.2,"cc":0.75,"proc":"terrazzo","sw":"radial-gradient(circle,#c48864 2px,transparent 3px),#eceae2"},{"id":"st_trz_d","n":"테라조 차콜","c":"stone","col":"#2c3038","rough":0.22,"cc":0.75,"proc":"terrazzo","sw":"radial-gradient(circle,#94a3b8 2px,transparent 3px),#2a2e36"},{"id":"st_trz_m","n":"테라조 민트 아쿠아","c":"stone","col":"#c8f2ec","rough":0.18,"cc":0.82,"proc":"terrazzo","sw":"radial-gradient(circle,#38bdf8 2px,transparent 3px),#c2eee6"},{"id":"fb_brk_red","n":"헤리티지 적벽돌","c":"fabric","alb":"lounge/brick_albedo.webp","nrm":"lounge/brick_normal.webp","rgh":"lounge/brick_rough.webp","ao":"lounge/brick_ao.webp","col":"#945446","rough":0.88,"metal":0.02,"cc":0.0,"sw":"#7a3e32"},{"id":"fb_brk_drk","n":"다크 와인바 벽돌","c":"fabric","alb":"lounge/brick_albedo.webp","nrm":"lounge/brick_normal.webp","rgh":"lounge/brick_rough.webp","ao":"lounge/brick_ao.webp","col":"#523f37","rough":0.9,"metal":0.02,"cc":0.0,"sw":"#46342c"},{"id":"fb_brk_wht","n":"화이트워시 벽돌","c":"fabric","alb":"lounge/brick_albedo.webp","nrm":"lounge/brick_normal.webp","rgh":"lounge/brick_rough.webp","ao":"lounge/brick_ao.webp","col":"#e6e4de","rough":0.86,"metal":0.02,"cc":0.0,"sw":"#d8d6ce"},{"id":"fb_brk_chr","n":"차콜 블랙 벽돌","c":"fabric","alb":"lounge/brick_albedo.webp","nrm":"lounge/brick_normal.webp","rgh":"lounge/brick_rough.webp","ao":"lounge/brick_ao.webp","col":"#34363c","rough":0.88,"metal":0.04,"cc":0.0,"sw":"#2c2e34"},{"id":"fb_pls_chr","n":"시네마 차콜 석고","c":"fabric","alb":"cinema/plaster_wall_albedo.webp","nrm":"cinema/plaster_wall_normal.webp","rgh":"cinema/plaster_wall_rough.webp","ao":"cinema/plaster_wall_ao.webp","col":"#2a2d36","rough":0.84,"metal":0.02,"cc":0.0,"sw":"#262932"},{"id":"fb_pls_ivo","n":"아이보리 라임 석고","c":"fabric","alb":"cinema/plaster_wall_albedo.webp","nrm":"cinema/plaster_wall_normal.webp","rgh":"cinema/plaster_wall_rough.webp","ao":"cinema/plaster_wall_ao.webp","col":"#ebe6dc","rough":0.82,"metal":0.02,"cc":0.0,"sw":"#dfd8cc"},{"id":"fb_pls_sag","n":"세이지 그린 석고","c":"fabric","alb":"cinema/plaster_wall_albedo.webp","nrm":"cinema/plaster_wall_normal.webp","rgh":"cinema/plaster_wall_rough.webp","ao":"cinema/plaster_wall_ao.webp","col":"#88a492","rough":0.84,"metal":0.02,"cc":0.0,"sw":"#769280"},{"id":"fb_pls_ter","n":"테라코타 로즈 석고","c":"fabric","alb":"cinema/plaster_wall_albedo.webp","nrm":"cinema/plaster_wall_normal.webp","rgh":"cinema/plaster_wall_rough.webp","ao":"cinema/plaster_wall_ao.webp","col":"#c47c6c","rough":0.84,"metal":0.02,"cc":0.0,"sw":"#b06a5a"},{"id":"fb_pls_nvy","n":"미드나잇 네이비 석고","c":"fabric","alb":"cinema/plaster_wall_albedo.webp","nrm":"cinema/plaster_wall_normal.webp","rgh":"cinema/plaster_wall_rough.webp","ao":"cinema/plaster_wall_ao.webp","col":"#22324c","rough":0.82,"metal":0.03,"cc":0.0,"sw":"#1c2b42"},{"id":"fb_pls_lav","n":"드림 라벤더 석고","c":"fabric","alb":"cinema/plaster_wall_albedo.webp","nrm":"cinema/plaster_wall_normal.webp","rgh":"cinema/plaster_wall_rough.webp","ao":"cinema/plaster_wall_ao.webp","col":"#c8bedc","rough":0.82,"metal":0.02,"cc":0.0,"sw":"#b4a8cc"},{"id":"fb_pls_sky","n":"파스텔 스카이 석고","c":"fabric","alb":"cinema/plaster_wall_albedo.webp","nrm":"cinema/plaster_wall_normal.webp","rgh":"cinema/plaster_wall_rough.webp","ao":"cinema/plaster_wall_ao.webp","col":"#bce0f4","rough":0.8,"metal":0.02,"cc":0.05,"sw":"#a4d0ea"},{"id":"fb_pls_och","n":"웜 머스타드 석고","c":"fabric","alb":"cinema/plaster_wall_albedo.webp","nrm":"cinema/plaster_wall_normal.webp","rgh":"cinema/plaster_wall_rough.webp","ao":"cinema/plaster_wall_ao.webp","col":"#c8a258","rough":0.84,"metal":0.02,"cc":0.0,"sw":"#b48e46"},{"id":"fb_hk_pls","n":"94 홍콩 빈티지 미장","c":"fabric","alb":"wonder/hk_plaster_albedo.webp","nrm":"wonder/hk_plaster_normal.webp","rgh":"wonder/hk_plaster_rough.webp","ao":"wonder/hk_plaster_ao.webp","col":"#d2c8b0","rough":0.88,"sw":"#9c927a"},{"id":"fb_ms_pls","n":"몰소프트 80s 핑크 미장","c":"fabric","alb":"wonder/ms_plaster_albedo.webp","nrm":"wonder/ms_plaster_normal.webp","rgh":"wonder/ms_plaster_rough.webp","col":"#f2d6e0","rough":0.76,"sw":"#e4becc"},{"id":"fb_cnd","n":"90s 시멘트 블록","c":"fabric","alb":"wonder/km90_cinderblock_albedo.webp","nrm":"wonder/km90_cinderblock_normal.webp","rgh":"wonder/km90_cinderblock_rough.webp","col":"#a4a8ae","rough":0.9,"sw":"#7c8086"},{"id":"fb_vlv_crm","n":"클래식 크림슨 벨벳","c":"fabric","alb":"cinema/velvet_seat_albedo.webp","nrm":"cinema/velvet_seat_normal.webp","rgh":"cinema/velvet_seat_rough.webp","ao":"cinema/velvet_seat_ao.webp","col":"#8c1828","rough":0.9,"metal":0.02,"cc":0.0,"sw":"#7c1422"},{"id":"fb_vlv_nvy","n":"로열 네이비 벨벳","c":"fabric","alb":"cinema/velvet_seat_albedo.webp","nrm":"cinema/velvet_seat_normal.webp","rgh":"cinema/velvet_seat_rough.webp","ao":"cinema/velvet_seat_ao.webp","col":"#182c58","rough":0.9,"metal":0.02,"cc":0.0,"sw":"#14244a"},{"id":"fb_vlv_emr","n":"에메랄드 벨벳","c":"fabric","alb":"cinema/velvet_seat_albedo.webp","nrm":"cinema/velvet_seat_normal.webp","rgh":"cinema/velvet_seat_rough.webp","ao":"cinema/velvet_seat_ao.webp","col":"#14543c","rough":0.9,"metal":0.02,"cc":0.0,"sw":"#104632"},{"id":"fb_vlv_gld","n":"앤티크 골드 벨벳","c":"fabric","alb":"cinema/velvet_seat_albedo.webp","nrm":"cinema/velvet_seat_normal.webp","rgh":"cinema/velvet_seat_rough.webp","ao":"cinema/velvet_seat_ao.webp","col":"#b68628","rough":0.88,"metal":0.03,"cc":0.0,"sw":"#9e721e"},{"id":"fb_vlv_plm","n":"딥 플럼 벨벳","c":"fabric","alb":"cinema/velvet_seat_albedo.webp","nrm":"cinema/velvet_seat_normal.webp","rgh":"cinema/velvet_seat_rough.webp","ao":"cinema/velvet_seat_ao.webp","col":"#4e1c4a","rough":0.9,"metal":0.02,"cc":0.0,"sw":"#42163e"},{"id":"fb_vlv_blk","n":"옵시디언 블랙 벨벳","c":"fabric","alb":"cinema/velvet_seat_albedo.webp","nrm":"cinema/velvet_seat_normal.webp","rgh":"cinema/velvet_seat_rough.webp","ao":"cinema/velvet_seat_ao.webp","col":"#1c1c22","rough":0.92,"metal":0.02,"cc":0.0,"sw":"#18181e"},{"id":"fb_tp_vlv","n":"트윈픽스 레드룸 벨벳","c":"fabric","alb":"wonder/tp_velvet_albedo.webp","nrm":"wonder/tp_velvet_normal.webp","rgh":"wonder/tp_velvet_rough.webp","ao":"wonder/tp_velvet_ao.webp","col":"#a41222","rough":0.88,"sw":"#8c0e1c"},{"id":"fb_ch_qlt","n":"샤넬 퀼팅 옥스블러드 가죽","c":"fabric","alb":"chanel/quilted_oxblood_albedo.webp","nrm":"chanel/quilted_leather_normal.webp","rgh":"chanel/quilted_leather_rough.webp","ao":"chanel/quilted_leather_ao.webp","col":"#6c1c24","rough":0.44,"cc":0.25,"sw":"#56141c"},{"id":"fb_lth_tan","n":"새들 탄 풀그레인 가죽","c":"fabric","alb":"cinema/seat_fullgrain_albedo.webp","nrm":"cinema/seat_fullgrain_normal.webp","rgh":"cinema/seat_fullgrain_rough.webp","ao":"cinema/seat_fullgrain_ao.webp","col":"#9e5c30","rough":0.48,"metal":0.04,"cc":0.25,"sw":"#884c24"},{"id":"fb_lth_blk","n":"블랙 나파 가죽","c":"fabric","alb":"cinema/seat_fullgrain_albedo.webp","nrm":"cinema/seat_fullgrain_normal.webp","rgh":"cinema/seat_fullgrain_rough.webp","ao":"cinema/seat_fullgrain_ao.webp","col":"#24262c","rough":0.44,"metal":0.05,"cc":0.3,"sw":"#1e2026"},{"id":"fb_lth_crm","n":"크림 화이트 가죽","c":"fabric","alb":"cinema/seat_fullgrain_albedo.webp","nrm":"cinema/seat_fullgrain_normal.webp","rgh":"cinema/seat_fullgrain_rough.webp","ao":"cinema/seat_fullgrain_ao.webp","col":"#ede8e0","rough":0.42,"metal":0.03,"cc":0.3,"sw":"#dfd8cc"},{"id":"fb_lth_aqu","n":"아쿠아 글로스 가죽","c":"fabric","alb":"cinema/seat_fullgrain_albedo.webp","nrm":"cinema/seat_fullgrain_normal.webp","rgh":"cinema/seat_fullgrain_rough.webp","ao":"cinema/seat_fullgrain_ao.webp","col":"#38c8ea","rough":0.32,"metal":0.04,"cc":0.6,"sw":"#2cb4d6"},{"id":"fb_npa","n":"타공 나파 가죽","c":"fabric","alb":"cinema/seat_nappa_perf_albedo.webp","nrm":"cinema/seat_nappa_perf_normal.webp","rgh":"cinema/seat_nappa_perf_rough.webp","ao":"cinema/seat_nappa_perf_ao.webp","col":"#2e323c","rough":0.52,"sw":"#262a32"},{"id":"fb_wol","n":"어쿠스틱 울 위브","c":"fabric","alb":"cinema/seat_wool_weave_albedo.webp","nrm":"cinema/seat_wool_weave_normal.webp","rgh":"cinema/seat_wool_weave_rough.webp","ao":"cinema/seat_wool_weave_ao.webp","col":"#7c828e","rough":0.92,"sw":"#666c78"},{"id":"fb_crp_std","n":"시네마 다크 카펫","c":"fabric","alb":"cinema/cinema_carpet_albedo.webp","nrm":"cinema/cinema_carpet_normal.webp","rgh":"cinema/cinema_carpet_rough.webp","ao":"cinema/cinema_carpet_ao.webp","col":"#363844","rough":0.92,"metal":0.01,"cc":0.0,"sw":"#2e303a"},{"id":"fb_crp_red","n":"레드 카펫","c":"fabric","alb":"cinema/cinema_carpet_albedo.webp","nrm":"cinema/cinema_carpet_normal.webp","rgh":"cinema/cinema_carpet_rough.webp","ao":"cinema/cinema_carpet_ao.webp","col":"#8c1c28","rough":0.92,"metal":0.01,"cc":0.0,"sw":"#7a1622"},{"id":"fb_crp_nvy","n":"딥 네이비 카펫","c":"fabric","alb":"cinema/cinema_carpet_albedo.webp","nrm":"cinema/cinema_carpet_normal.webp","rgh":"cinema/cinema_carpet_rough.webp","ao":"cinema/cinema_carpet_ao.webp","col":"#1e2c48","rough":0.92,"metal":0.01,"cc":0.0,"sw":"#18243c"},{"id":"fb_crp_grn","n":"에메랄드 카펫","c":"fabric","alb":"cinema/cinema_carpet_albedo.webp","nrm":"cinema/cinema_carpet_normal.webp","rgh":"cinema/cinema_carpet_rough.webp","ao":"cinema/cinema_carpet_ao.webp","col":"#1a4838","rough":0.92,"metal":0.01,"cc":0.0,"sw":"#143c2e"},{"id":"fb_ch_crp","n":"샤넬 크림슨 카펫","c":"fabric","alb":"chanel/crimson_carpet_albedo.webp","nrm":"chanel/crimson_carpet_normal.webp","rgh":"chanel/crimson_carpet_rough.webp","ao":"chanel/crimson_carpet_ao.webp","col":"#961a2a","rough":0.9,"sw":"#821422"},{"id":"mt_brs_alu","n":"브러시드 알루미늄","c":"metal","alb":"cinema/brushed_metal_albedo.webp","nrm":"cinema/brushed_metal_normal.webp","rgh":"cinema/brushed_metal_rough.webp","ao":"cinema/brushed_metal_ao.webp","col":"#dce4ec","rough":0.24,"metal":0.88,"cc":0.35,"sw":"linear-gradient(135deg,#eef2f6,#a8b4c0)"},{"id":"mt_brs_chr","n":"미러 크롬","c":"metal","alb":"cinema/brushed_metal_albedo.webp","nrm":"cinema/brushed_metal_normal.webp","rgh":"cinema/brushed_metal_rough.webp","ao":"cinema/brushed_metal_ao.webp","col":"#f2f7fc","rough":0.08,"metal":0.98,"cc":0.8,"sw":"linear-gradient(135deg,#ffffff,#98a8b8)"},{"id":"mt_brs_gld","n":"브러시드 골드","c":"metal","alb":"cinema/brushed_metal_albedo.webp","nrm":"cinema/brushed_metal_normal.webp","rgh":"cinema/brushed_metal_rough.webp","ao":"cinema/brushed_metal_ao.webp","col":"#e2bc68","rough":0.22,"metal":0.94,"cc":0.45,"sw":"linear-gradient(135deg,#f6dc90,#b88c34)"},{"id":"mt_brs_brs","n":"샴페인 브라스","c":"metal","alb":"cinema/brushed_metal_albedo.webp","nrm":"cinema/brushed_metal_normal.webp","rgh":"cinema/brushed_metal_rough.webp","ao":"cinema/brushed_metal_ao.webp","col":"#d4b482","rough":0.26,"metal":0.9,"cc":0.35,"sw":"linear-gradient(135deg,#e8cfa0,#9c7c4e)"},{"id":"mt_brs_rsg","n":"로즈 골드","c":"metal","alb":"cinema/brushed_metal_albedo.webp","nrm":"cinema/brushed_metal_normal.webp","rgh":"cinema/brushed_metal_rough.webp","ao":"cinema/brushed_metal_ao.webp","col":"#dfa092","rough":0.2,"metal":0.92,"cc":0.45,"sw":"linear-gradient(135deg,#f2beb2,#b47264)"},{"id":"mt_brs_cop","n":"에이지드 코퍼","c":"metal","alb":"cinema/brushed_metal_albedo.webp","nrm":"cinema/brushed_metal_normal.webp","rgh":"cinema/brushed_metal_rough.webp","ao":"cinema/brushed_metal_ao.webp","col":"#b86a48","rough":0.32,"metal":0.88,"cc":0.25,"sw":"linear-gradient(135deg,#d2825e,#7e4228)"},{"id":"mt_brs_tit","n":"다크 티타늄","c":"metal","alb":"cinema/brushed_metal_albedo.webp","nrm":"cinema/brushed_metal_normal.webp","rgh":"cinema/brushed_metal_rough.webp","ao":"cinema/brushed_metal_ao.webp","col":"#4a525e","rough":0.28,"metal":0.86,"cc":0.3,"sw":"linear-gradient(135deg,#626c7a,#2e343e)"},{"id":"mt_brs_gun","n":"건메탈 스틸","c":"metal","alb":"cinema/brushed_metal_albedo.webp","nrm":"cinema/brushed_metal_normal.webp","rgh":"cinema/brushed_metal_rough.webp","ao":"cinema/brushed_metal_ao.webp","col":"#2c323c","rough":0.32,"metal":0.88,"cc":0.2,"sw":"linear-gradient(135deg,#424a56,#1c2028)"},{"id":"mt_brs_irn","n":"블랙 아이언","c":"metal","alb":"cinema/brushed_metal_albedo.webp","nrm":"cinema/brushed_metal_normal.webp","rgh":"cinema/brushed_metal_rough.webp","ao":"cinema/brushed_metal_ao.webp","col":"#1a1c22","rough":0.4,"metal":0.8,"cc":0.1,"sw":"#1c1e24"},{"id":"mt_brs_cyn","n":"아노다이징 아쿠아 메탈","c":"metal","alb":"cinema/brushed_metal_albedo.webp","nrm":"cinema/brushed_metal_normal.webp","rgh":"cinema/brushed_metal_rough.webp","ao":"cinema/brushed_metal_ao.webp","col":"#38b6dc","rough":0.22,"metal":0.86,"cc":0.55,"sw":"linear-gradient(135deg,#66d8f8,#1682a8)"},{"id":"mt_brs_emr","n":"아노다이징 에메랄드","c":"metal","alb":"cinema/brushed_metal_albedo.webp","nrm":"cinema/brushed_metal_normal.webp","rgh":"cinema/brushed_metal_rough.webp","ao":"cinema/brushed_metal_ao.webp","col":"#28b882","rough":0.22,"metal":0.86,"cc":0.55,"sw":"linear-gradient(135deg,#52dfa8,#147e56)"},{"id":"mt_brs_vio","n":"아노다이징 바이올렛","c":"metal","alb":"cinema/brushed_metal_albedo.webp","nrm":"cinema/brushed_metal_normal.webp","rgh":"cinema/brushed_metal_rough.webp","ao":"cinema/brushed_metal_ao.webp","col":"#8664e2","rough":0.22,"metal":0.86,"cc":0.55,"sw":"linear-gradient(135deg,#a88cf6,#5236a8)"},{"id":"mt_sl_wal","n":"스타크 랩 티타늄 벽체","c":"metal","alb":"starklab/wall_panel_albedo.webp","nrm":"starklab/wall_panel_normal.webp","rgh":"starklab/wall_panel_rough.webp","col":"#ced6e0","rough":0.34,"metal":0.72,"sw":"#788494"},{"id":"mt_sl_flr","n":"스타크 랩 메탈 바닥","c":"metal","alb":"starklab/floor_albedo.webp","nrm":"starklab/floor_normal.webp","rgh":"starklab/floor_rough.webp","col":"#545e6c","rough":0.28,"metal":0.68,"sw":"#3c4450"},{"id":"mt_sl_brz","n":"맨해튼 브론즈 커튼월","c":"metal","alb":"starklab/nyc_bronze_alb.webp","nrm":"starklab/nyc_bronze_nrm.webp","rgh":"starklab/nyc_bronze_rgh.webp","col":"#8c6c4e","rough":0.32,"metal":0.78,"sw":"#6c5038"},{"id":"mt_sw_hul","n":"데스스타 헐 그리블","c":"metal","alb":"wonder/sw_hull_greeble_albedo.webp","nrm":"wonder/sw_hull_greeble_normal.webp","rgh":"wonder/sw_hull_greeble_rough.webp","emi":"wonder/sw_hull_greeble_emissive.webp","col":"#6c7482","rough":0.42,"metal":0.75,"emiCol":"#7dd3fc","emiInt":0.8,"sw":"#4c5460"},{"id":"mt_sw_flr","n":"스타디스트로이어 플로어","c":"metal","alb":"wonder/sw_floor_albedo.webp","nrm":"wonder/sw_floor_normal.webp","rgh":"wonder/sw_floor_rough.webp","col":"#343842","rough":0.18,"metal":0.65,"cc":0.85,"sw":"#242830"},{"id":"mt_sw_tie","n":"타이 파이터 솔라 패널","c":"metal","alb":"wonder/sw_tie_solar_albedo.webp","nrm":"wonder/sw_tie_solar_normal.webp","col":"#303846","rough":0.22,"metal":0.82,"sw":"#222a38"},{"id":"mt_y2f_pn","n":"Y2K 퓨처 메탈 패널","c":"metal","alb":"wonder/y2kf_panel_albedo.webp","nrm":"wonder/y2kf_panel_normal.webp","rgh":"wonder/y2kf_panel_rough.webp","col":"#d8e2ec","rough":0.26,"metal":0.68,"sw":"#b4c2d0"},{"id":"mt_y2f_fl","n":"Y2K 퓨처 실버 플로어","c":"metal","alb":"wonder/y2kf_floor_albedo.webp","nrm":"wonder/y2kf_floor_normal.webp","rgh":"wonder/y2kf_floor_rough.webp","col":"#cfd8e4","rough":0.24,"metal":0.62,"sw":"#a8b4c2"},{"id":"mt_km_cor","n":"인더스트리얼 골판 메탈","c":"metal","alb":"wonder/km90_corrugated_albedo.webp","nrm":"wonder/km90_corrugated_normal.webp","col":"#98a0aa","rough":0.46,"metal":0.76,"sw":"#78808a"},{"id":"mt_nc_sht","n":"상가 스틸 셔터","c":"metal","alb":"wonder/nc_shutter_albedo.webp","nrm":"wonder/nc_shutter_normal.webp","rgh":"wonder/nc_shutter_rough.webp","col":"#8c929c","rough":0.52,"metal":0.68,"sw":"#6e747e"},{"id":"mt_y2k_lk","n":"Y2K 메탈 락커","c":"metal","alb":"wonder/y2k_locker_albedo.webp","nrm":"wonder/y2k_locker_normal.webp","rgh":"wonder/y2k_locker_rough.webp","col":"#b8c4d8","rough":0.38,"metal":0.62,"sw":"#98a6bc"},{"id":"mt_spk_gr","n":"스피커 메탈 그릴","c":"metal","alb":"cinema/speaker_grille_albedo.webp","nrm":"cinema/speaker_grille_normal.webp","rgh":"cinema/speaker_grille_rough.webp","ao":"cinema/speaker_grille_ao.webp","col":"#282a30","rough":0.58,"metal":0.65,"sw":"#22242a"},{"id":"mt_spk_cb","n":"스피커 카본 캐비닛","c":"metal","alb":"cinema/speaker_cab_albedo.webp","nrm":"cinema/speaker_cab_normal.webp","rgh":"cinema/speaker_cab_rough.webp","ao":"cinema/speaker_cab_ao.webp","col":"#202228","rough":0.48,"metal":0.42,"sw":"#1a1c22"},{"id":"mt_ceil_g","n":"어쿠스틱 천장 그리드","c":"metal","alb":"cinema/ceiling_grid_albedo.webp","nrm":"cinema/ceiling_grid_normal.webp","rgh":"cinema/ceiling_grid_rough.webp","ao":"cinema/ceiling_grid_ao.webp","col":"#343842","rough":0.68,"metal":0.25,"sw":"#2c303a"},{"id":"mt_crb_wv","n":"카본 파이버 위브","c":"metal","col":"#242830","rough":0.24,"metal":0.55,"cc":0.8,"proc":"carbon","sw":"repeating-linear-gradient(45deg,#2a2e38 0 3px,#14161c 3px 6px)"},{"id":"mt_srv_ms","n":"스타크 서버 메시","c":"metal","alb":"starklab/server_mesh.webp","col":"#384454","rough":0.36,"metal":0.8,"sw":"#263240"},{"id":"mt_hpd_dk","n":"헬리패드 스틸 데크","c":"metal","alb":"starklab/helipad_deck.webp","col":"#545e68","rough":0.55,"metal":0.55,"sw":"#404a54"},{"id":"mt_crb_bn","n":"스타크 카본 벤치","c":"metal","alb":"starklab/carbon_bench.webp","col":"#2c323c","rough":0.26,"metal":0.6,"cc":0.75,"sw":"#222830"},{"id":"gl_clr","n":"크리스탈 클리어 글래스","c":"glass","col":"#e8faff","rough":0.02,"metal":0.05,"cc":1.0,"ccr":0.01,"iri":0.35,"op":0.22,"sw":"linear-gradient(135deg,rgba(232,250,255,.85),rgba(140,220,255,.45))"},{"id":"gl_aqu","n":"로우아이언 아쿠아 유리","c":"glass","col":"#6ee7ff","rough":0.03,"metal":0.06,"cc":1.0,"ccr":0.02,"iri":0.52,"op":0.28,"sw":"linear-gradient(135deg,#9cf2ff,#38bdf8)"},{"id":"gl_frs","n":"프로스트 반투명 유리","c":"glass","col":"#eef6fa","rough":0.36,"metal":0.02,"cc":0.4,"op":0.56,"sw":"linear-gradient(135deg,#f4f8fc,#cbd5e1)"},{"id":"gl_dcr","n":"다이크로익 무지개 유리","c":"glass","col":"#e0f4ff","rough":0.02,"metal":0.1,"cc":1.0,"iri":1.0,"op":0.34,"sw":"linear-gradient(135deg,#38bdf8,#c084fc,#4ade80)"},{"id":"gl_smk","n":"스모크 다크 글래스","c":"glass","col":"#1e2836","rough":0.04,"metal":0.14,"cc":1.0,"op":0.48,"sw":"linear-gradient(135deg,#334155,#0f172a)"},{"id":"gl_emr","n":"에메랄드 틴트 글래스","c":"glass","col":"#22c58b","rough":0.04,"metal":0.08,"cc":1.0,"iri":0.4,"op":0.32,"sw":"linear-gradient(135deg,#6ee7b7,#059669)"},{"id":"gl_amb","n":"앰버 골드 글래스","c":"glass","col":"#f59e0b","rough":0.04,"metal":0.08,"cc":1.0,"op":0.34,"sw":"linear-gradient(135deg,#fde68a,#d97706)"},{"id":"gl_ros","n":"로즈 핑크 글래스","c":"glass","col":"#f472b6","rough":0.04,"metal":0.06,"cc":1.0,"iri":0.35,"op":0.32,"sw":"linear-gradient(135deg,#fbcfe8,#ec4899)"},{"id":"gl_flt","n":"89 백화점 플루티드 유리","c":"glass","alb":"wonder/kd89_fluted_glass.webp","col":"#e6f4fa","rough":0.16,"cc":0.9,"op":0.52,"sw":"repeating-linear-gradient(90deg,#e0f2fe 0 3px,#bae6fd 3px 6px)"},{"id":"gl_wrd","n":"빈티지 철망 유리","c":"glass","alb":"wonder/nc_wired_glass.webp","col":"#dce6ec","rough":0.24,"cc":0.65,"op":0.62,"sw":"#b8c6d0"},{"id":"gl_scn","n":"벽등 크리스탈 유리","c":"glass","alb":"cinema/sconce_glass_albedo.webp","nrm":"cinema/sconce_glass_normal.webp","col":"#fff8e8","rough":0.12,"cc":0.95,"op":0.68,"sw":"#f4e8d0"},{"id":"gl_nyc_d","n":"맨해튼 다크 커튼월","c":"glass","alb":"starklab/nyc_darkglass_alb.webp","rgh":"starklab/nyc_darkglass_rgh.webp","col":"#223042","rough":0.1,"metal":0.45,"cc":1.0,"sw":"#1e2a3a"},{"id":"gl_nyc_e","n":"맨해튼 에메랄드 글래스","c":"glass","alb":"starklab/nyc_emerald_alb.webp","rgh":"starklab/nyc_emerald_rgh.webp","col":"#2c6c62","rough":0.1,"metal":0.4,"cc":1.0,"sw":"#225850"},{"id":"gl_acr_b","n":"사파이어 블루 아크릴","c":"glass","col":"#1eb8ff","rough":0.04,"metal":0.04,"cc":1.0,"iri":0.48,"op":0.64,"emiCol":"#064c7a","emiInt":0.35,"sw":"linear-gradient(135deg,#38bdf8,#0284c7)"},{"id":"gl_acr_l","n":"프루티거 라임 아크릴","c":"glass","col":"#76e838","rough":0.05,"metal":0.04,"cc":1.0,"iri":0.32,"op":0.66,"emiCol":"#226812","emiInt":0.25,"sw":"linear-gradient(135deg,#a3e635,#4ade80)"},{"id":"gl_acr_c","n":"코랄 오렌지 아크릴","c":"glass","col":"#fb7185","rough":0.05,"metal":0.04,"cc":1.0,"op":0.64,"emiCol":"#78182c","emiInt":0.25,"sw":"linear-gradient(135deg,#fda4af,#f43f5e)"},{"id":"gl_acr_v","n":"바이올렛 아크릴","c":"glass","col":"#a78bfa","rough":0.05,"metal":0.04,"cc":1.0,"iri":0.45,"op":0.62,"emiCol":"#3b1d7a","emiInt":0.3,"sw":"linear-gradient(135deg,#c4b5fd,#7c3aed)"},{"id":"gl_cor_w","n":"고광택 화이트 코리안","c":"glass","col":"#f8fdff","rough":0.06,"metal":0.03,"cc":1.0,"ccr":0.02,"sw":"#f0f8ff"},{"id":"gl_lac_b","n":"딥 보르도 하이글로스 래커","c":"glass","col":"#4c0a12","rough":0.08,"metal":0.08,"cc":1.0,"ccr":0.03,"sw":"#4a0810"},{"id":"gl_lac_a","n":"아쿠아 하이글로스 래커","c":"glass","col":"#1ea8ec","rough":0.07,"metal":0.04,"cc":1.0,"ccr":0.03,"sw":"#1ea8ec"},{"id":"gl_lac_l","n":"라임 하이글로스 래커","c":"glass","col":"#72dc36","rough":0.08,"metal":0.03,"cc":1.0,"ccr":0.03,"sw":"#72dc36"},{"id":"gl_lac_k","n":"피아노 블랙 래커","c":"glass","col":"#0e1014","rough":0.05,"metal":0.1,"cc":1.0,"ccr":0.02,"sw":"#101218"},{"id":"gl_etf_w","n":"알리안츠 ETFE 화이트","c":"glass","alb":"allianz/etfe_albedo.webp","nrm":"allianz/etfe_normal.webp","rgh":"allianz/etfe_rough.webp","col":"#f2f6fa","rough":0.24,"cc":0.85,"sw":"#e6ecf2"},{"id":"gl_etf_r","n":"알리안츠 ETFE 레드 발광","c":"glass","alb":"allianz/etfe_albedo.webp","nrm":"allianz/etfe_normal.webp","rgh":"allianz/etfe_rough.webp","col":"#ef4444","rough":0.22,"cc":0.85,"emiCol":"#dc2626","emiInt":0.75,"sw":"#dc2626"},{"id":"gl_etf_s","n":"알리안츠 ETFE 실버","c":"glass","alb":"allianz/etfe_silver_albedo.webp","col":"#d8e2ee","rough":0.22,"metal":0.25,"cc":0.85,"sw":"#c8d4e2"},{"id":"gl_fa_fl","n":"프루티거 글로스 플로어","c":"glass","alb":"wonder/fa_floor_albedo.webp","rgh":"wonder/fa_resin_rough.webp","ao":"wonder/fa_floor_ao.webp","col":"#f0fbff","rough":0.08,"cc":1.0,"sw":"#dff6ff"},{"id":"nt_bliss","n":"프루티거 블리스 잔디","c":"nature","alb":"wonder/fa_bliss_grass.webp","nrm":"wonder/fa_bliss_grass_nrm.webp","col":"#c4f478","rough":0.82,"sw":"#7ad434"},{"id":"nt_dream","n":"드림코어 초원 잔디","c":"nature","alb":"wonder/dc_meadow_grass.webp","nrm":"wonder/dc_meadow_grass_nrm.webp","col":"#a4c88c","rough":0.88,"sw":"#6e9258"},{"id":"nt_pitch","n":"알리안츠 천연 잔디 피치","c":"nature","alb":"allianz/pitch_albedo.webp","nrm":"allianz/pitch_normal.webp","rgh":"allianz/pitch_rough.webp","col":"#72b84c","rough":0.84,"sw":"#468c2e"},{"id":"nt_moss","n":"포레스트 딥 모스","c":"nature","alb":"wonder/fa_bliss_grass.webp","nrm":"wonder/fa_bliss_grass_nrm.webp","col":"#3a6e38","rough":0.92,"sw":"#2c582a"},{"id":"nt_autm","n":"가을 억새 · 골드 잔디","c":"nature","alb":"wonder/dc_meadow_grass.webp","nrm":"wonder/dc_meadow_grass_nrm.webp","col":"#c8a862","rough":0.88,"sw":"#a88844"},{"id":"nt_snow","n":"화이트 설원 눈밭","c":"nature","alb":"wonder/dc_plaster_albedo.webp","nrm":"wonder/dc_plaster_normal.webp","col":"#f2f7fc","rough":0.64,"cc":0.35,"sw":"#eaf2fa"},{"id":"nt_sand","n":"해변 화이트 샌드","c":"nature","alb":"wonder/a16_pavement_albedo.webp","nrm":"wonder/a16_pavement_normal.webp","col":"#ebd8b8","rough":0.92,"sw":"#dcc49e"},{"id":"nt_soil","n":"비 온 뒤 흙바닥","c":"nature","alb":"allianz/wet_ground_albedo.webp","rgh":"allianz/wet_ground_rough.webp","col":"#4c3e32","rough":0.62,"cc":0.25,"sw":"#3c3026"},{"id":"nt_wetg","n":"젖은 야경 아스팔트","c":"nature","alb":"allianz/wet_ground_albedo.webp","rgh":"allianz/wet_ground_rough.webp","col":"#28303c","rough":0.18,"cc":0.85,"sw":"#1e242e"},{"id":"nt_aqua","n":"산호초 아쿠아리움 수조","c":"nature","alb":"wonder/dc_aquarium_real.webp","emi":"wonder/dc_aquarium_real.webp","col":"#38788c","rough":0.16,"cc":0.9,"emiCol":"#38d8ff","emiInt":0.95,"sw":"linear-gradient(135deg,#0ea5e9,#14b8a6)"},{"id":"nt_subm","n":"수중 침수 풀코어 타일","c":"nature","alb":"wonder/pc_submerged_albedo.webp","col":"#70e4f4","rough":0.14,"cc":0.95,"emiCol":"#0e7490","emiInt":0.3,"sw":"#38bdf8"},{"id":"nt_wtr_l","n":"크리스탈 아쿠아 수면","c":"nature","nrm":"wonder/fa_water_normal.webp","col":"#24c8ee","rough":0.04,"metal":0.08,"cc":1.0,"op":0.78,"emiCol":"#0c688a","emiInt":0.28,"sw":"linear-gradient(135deg,#38bdf8,#06b6d4)"},{"id":"nt_wtr_o","n":"딥 오션 심해 수면","c":"nature","nrm":"wonder/fa_water_normal.webp","col":"#0c4a6e","rough":0.05,"metal":0.12,"cc":1.0,"op":0.84,"emiCol":"#082f49","emiInt":0.22,"sw":"linear-gradient(135deg,#0369a1,#0c4a6e)"},{"id":"nt_wtr_e","n":"에메랄드 라군 수면","c":"nature","nrm":"wonder/fa_water_normal.webp","col":"#14b8a6","rough":0.04,"metal":0.08,"cc":1.0,"op":0.78,"emiCol":"#0f766e","emiInt":0.26,"sw":"linear-gradient(135deg,#2dd4bf,#0d9488)"},{"id":"nt_wtr_g","n":"석양 골드 수면","c":"nature","nrm":"wonder/fa_water_normal.webp","col":"#d97706","rough":0.05,"metal":0.14,"cc":1.0,"op":0.8,"emiCol":"#92400e","emiInt":0.28,"sw":"linear-gradient(135deg,#fbbf24,#b45309)"},{"id":"nt_cst_c","n":"수중 커스틱 빛결 패널","c":"nature","col":"#7eeeff","rough":0.1,"cc":1.0,"emiCol":"#38d8ff","emiInt":0.85,"proc":"caustic","sw":"radial-gradient(circle,#baf4ff,#0ea5e9)"},{"id":"nt_rain","n":"비 내리는 홍콩 거리창","c":"nature","alb":"wonder/di_rain_street.webp","emi":"wonder/di_rain_street.webp","col":"#88a4b8","rough":0.18,"cc":0.85,"emiCol":"#ffffff","emiInt":0.75,"sw":"#3c5468"},{"id":"nt_sky_f","n":"프루티거 하늘 패널","c":"nature","alb":"wonder/fa_skydome_360.webp","emi":"wonder/fa_skydome_360.webp","col":"#ffffff","rough":0.1,"emiCol":"#ffffff","emiInt":0.85,"sw":"linear-gradient(180deg,#0284c7,#bae6fd)"},{"id":"nt_sky_d","n":"드림코어 황혼 패널","c":"nature","alb":"wonder/dc_skydome_360.webp","emi":"wonder/dc_skydome_360.webp","col":"#ffffff","rough":0.15,"emiCol":"#ffffff","emiInt":0.8,"sw":"linear-gradient(180deg,#a78bfa,#f5d0fe)"},{"id":"nt_sky_s","n":"우주 성운 창문","c":"nature","alb":"wonder/sw_space_dome_360.webp","emi":"wonder/sw_space_dome_360.webp","col":"#ffffff","rough":0.1,"emiCol":"#ffffff","emiInt":0.9,"sw":"linear-gradient(135deg,#0f172a,#312e81)"},{"id":"nt_sky_n","n":"별밤 야경 창문","c":"nature","alb":"allianz/night_sky_360.webp","emi":"allianz/night_sky_360.webp","col":"#ffffff","rough":0.12,"emiCol":"#ffffff","emiInt":0.8,"sw":"linear-gradient(180deg,#020617,#1e3a8a)"},{"id":"nt_mnh","n":"맨해튼 스카이라인 창","c":"nature","alb":"starklab/manhattan_skyline.webp","emi":"starklab/manhattan_skyline.webp","col":"#ffffff","rough":0.12,"emiCol":"#ffffff","emiInt":0.88,"sw":"linear-gradient(180deg,#1e293b,#f59e0b)"},{"id":"ne_cyn","n":"아쿠아 시안 네온","c":"neon","col":"#38d8ff","rough":0.14,"metal":0.05,"emiCol":"#38d8ff","emiInt":1.85,"sw":"#38d8ff"},{"id":"ne_lim","n":"프루티거 라임 네온","c":"neon","col":"#84f038","rough":0.14,"metal":0.05,"emiCol":"#84f038","emiInt":1.75,"sw":"#84f038"},{"id":"ne_pnk","n":"로즈 핑크 네온","c":"neon","col":"#ff5ca8","rough":0.14,"metal":0.05,"emiCol":"#ff5ca8","emiInt":1.85,"sw":"#ff5ca8"},{"id":"ne_gld","n":"웜 골드 네온","c":"neon","col":"#ffd066","rough":0.14,"metal":0.05,"emiCol":"#ffd066","emiInt":1.75,"sw":"#ffd066"},{"id":"ne_blu","n":"코발트 블루 네온","c":"neon","col":"#2878ff","rough":0.14,"metal":0.05,"emiCol":"#2878ff","emiInt":1.9,"sw":"#2878ff"},{"id":"ne_vio","n":"사이버 바이올렛","c":"neon","col":"#a855f7","rough":0.14,"metal":0.05,"emiCol":"#a855f7","emiInt":1.85,"sw":"#a855f7"},{"id":"ne_emr","n":"에메랄드 네온","c":"neon","col":"#10b981","rough":0.14,"metal":0.05,"emiCol":"#10b981","emiInt":1.8,"sw":"#10b981"},{"id":"ne_red","n":"크림슨 레드 네온","c":"neon","col":"#ef4444","rough":0.14,"metal":0.05,"emiCol":"#ef4444","emiInt":1.85,"sw":"#ef4444"},{"id":"ne_org","n":"선셋 오렌지 네온","c":"neon","col":"#fb923c","rough":0.14,"metal":0.05,"emiCol":"#fb923c","emiInt":1.8,"sw":"#fb923c"},{"id":"ne_wht","n":"퓨어 화이트 라이트","c":"neon","col":"#f8fcff","rough":0.14,"metal":0.05,"emiCol":"#f8fcff","emiInt":1.65,"sw":"#f8fcff"},{"id":"ne_wrm","n":"텅스텐 웜 라이트","c":"neon","col":"#ffe4b2","rough":0.14,"metal":0.05,"emiCol":"#ffe4b2","emiInt":1.65,"sw":"#ffe4b2"},{"id":"ne_ice","n":"아이스 블루 라이트","c":"neon","col":"#bae6fd","rough":0.14,"metal":0.05,"emiCol":"#bae6fd","emiInt":1.65,"sw":"#bae6fd"},{"id":"ne_mnt","n":"민트 글로우","c":"neon","col":"#5eead4","rough":0.14,"metal":0.05,"emiCol":"#5eead4","emiInt":1.75,"sw":"#5eead4"},{"id":"ne_mag","n":"마젠타 네온","c":"neon","col":"#e879f9","rough":0.14,"metal":0.05,"emiCol":"#e879f9","emiInt":1.85,"sw":"#e879f9"},{"id":"ne_yel","n":"레몬 옐로우 네온","c":"neon","col":"#fde047","rough":0.14,"metal":0.05,"emiCol":"#fde047","emiInt":1.75,"sw":"#fde047"},{"id":"ne_cor","n":"코랄 피치 네온","c":"neon","col":"#fda4af","rough":0.14,"metal":0.05,"emiCol":"#fda4af","emiInt":1.7,"sw":"#fda4af"},{"id":"ne_y2f_lb","n":"Y2K 퓨처 라이트박스","c":"neon","alb":"wonder/y2kf_lightbox.webp","emi":"wonder/y2kf_lightbox.webp","col":"#ffffff","rough":0.18,"emiCol":"#ffffff","emiInt":1.25,"sw":"#d8f0ff"},{"id":"ne_sl_hl1","n":"스타크 홀로그램 UI 1","c":"neon","alb":"starklab/holo_ui_1.webp","emi":"starklab/holo_ui_1.webp","col":"#38d8ff","rough":0.12,"op":0.86,"emiCol":"#38d8ff","emiInt":1.35,"sw":"#0ea5e9"},{"id":"ne_sl_hl2","n":"스타크 홀로그램 UI 2","c":"neon","alb":"starklab/holo_ui_2.webp","emi":"starklab/holo_ui_2.webp","col":"#38d8ff","rough":0.12,"op":0.86,"emiCol":"#38d8ff","emiInt":1.35,"sw":"#0284c7"},{"id":"ne_sl_pls","n":"아크 퓨전 플라즈마","c":"neon","alb":"starklab/fusion_plasma.webp","emi":"starklab/fusion_plasma.webp","col":"#6ee7ff","rough":0.1,"emiCol":"#38d8ff","emiInt":1.6,"sw":"#7dd3fc"},{"id":"ne_sw_slt","n":"데스스타 발광 슬릿벽","c":"neon","alb":"wonder/sw_wall_slit_albedo.webp","nrm":"wonder/sw_wall_slit_normal.webp","emi":"wonder/sw_wall_slit_emissive.webp","col":"#48505c","rough":0.35,"metal":0.65,"emiCol":"#e0f2fe","emiInt":1.3,"sw":"#334155"},{"id":"ne_hk_win","n":"94 홍콩 네온 창문","c":"neon","alb":"wonder/hk_neon_window.webp","emi":"wonder/hk_neon_window.webp","col":"#ffffff","rough":0.22,"emiCol":"#ffffff","emiInt":1.15,"sw":"#ec4899"},{"id":"ne_al_led","n":"스타디움 LED 리본","c":"neon","alb":"allianz/led_ribbon.webp","emi":"allianz/led_ribbon.webp","col":"#ffffff","rough":0.2,"emiCol":"#ffffff","emiInt":1.25,"sw":"#ef4444"},{"id":"ne_al_jmb","n":"스타디움 전광판 패널","c":"neon","alb":"allianz/jumbotron.webp","emi":"allianz/jumbotron.webp","col":"#ffffff","rough":0.2,"emiCol":"#ffffff","emiInt":1.1,"sw":"#3b82f6"},{"id":"rt_tp_chv","n":"트윈픽스 레드룸 셰브론","c":"retro","alb":"wonder/tp_chevron_albedo.webp","nrm":"wonder/tp_chevron_normal.webp","rgh":"wonder/tp_chevron_rough.webp","ao":"wonder/tp_chevron_ao.webp","col":"#ffffff","rough":0.68,"sw":"repeating-linear-gradient(135deg,#f5f5f5 0 6px,#1c1614 6px 12px)"},{"id":"rt_nc_chk","n":"80s 체커보드 바닥","c":"retro","alb":"wonder/nc_checker_albedo.webp","nrm":"wonder/nc_checker_normal.webp","rgh":"wonder/nc_checker_rough.webp","col":"#ffffff","rough":0.36,"sw":"repeating-conic-gradient(#e5e5e5 0% 25%,#18181b 0% 50%) 50%/12px 12px"},{"id":"rt_jr_flr","n":"50s 다이너 체커 바닥","c":"retro","alb":"jackrabbit/diner_floor_albedo.webp","rgh":"jackrabbit/diner_floor_rough.webp","col":"#ffffff","rough":0.2,"cc":0.8,"sw":"repeating-conic-gradient(#f8fafc 0% 25%,#b91c1c 0% 50%) 50%/12px 12px"},{"id":"rt_jr_stg","n":"잭 래빗 스테이지 다이얼","c":"retro","alb":"jackrabbit/stage_dial_albedo.webp","rgh":"jackrabbit/stage_dial_rough.webp","col":"#ffffff","rough":0.28,"cc":0.65,"sw":"#d97706"},{"id":"rt_hog_wn","n":"호그와트 고딕 창문","c":"retro","alb":"hogwarts/gothic_window.webp","emi":"hogwarts/gothic_window.webp","col":"#ffffff","rough":0.18,"emiCol":"#bae6fd","emiInt":0.95,"sw":"#60a5fa"},{"id":"rt_hog_cl","n":"호그와트 마법 천장","c":"retro","alb":"hogwarts/enchanted_ceiling.webp","emi":"hogwarts/enchanted_ceiling.webp","col":"#ffffff","rough":0.2,"emiCol":"#93c5fd","emiInt":0.85,"sw":"#1e3a8a"},{"id":"rt_y2k_cd","n":"Y2K 홀로그램 CD 월","c":"retro","alb":"wonder/y2k_cd_albedo.webp","col":"#ffffff","rough":0.14,"metal":0.78,"iri":0.95,"sw":"linear-gradient(135deg,#e0f2fe,#f0abfc,#86efac)"},{"id":"rt_y2k_cr","n":"Y2K 핑크 카펫","c":"retro","alb":"wonder/y2k_carpet_albedo.webp","col":"#ffffff","rough":0.92,"sw":"#f472b6"},{"id":"rt_y2k_wl","n":"Y2K 소프트걸 벽지","c":"retro","alb":"wonder/y2k_room_wall_albedo.webp","nrm":"wonder/y2k_room_wall_normal.webp","rgh":"wonder/y2k_room_wall_rough.webp","ao":"wonder/y2k_room_wall_ao.webp","col":"#ffffff","rough":0.78,"sw":"#fbcfe8"},{"id":"rt_y2k_ct","n":"Y2K CRT 스크린","c":"retro","alb":"wonder/y2k_crt_screen.webp","emi":"wonder/y2k_crt_screen.webp","col":"#ffffff","rough":0.14,"emiCol":"#ffffff","emiInt":1.05,"sw":"#38bdf8"},{"id":"rt_km_hz","n":"90s 해저드 스트라이프","c":"retro","alb":"wonder/km90_hazard_stripe.webp","col":"#ffffff","rough":0.58,"sw":"repeating-linear-gradient(45deg,#facc15 0 6px,#18181b 6px 12px)"},{"id":"rt_km_bx","n":"90s 크래프트 박스","c":"retro","alb":"wonder/km90_kraft_box_albedo.webp","nrm":"wonder/km90_kraft_box_normal.webp","rgh":"wonder/km90_kraft_box_rough.webp","col":"#ffffff","rough":0.86,"sw":"#b48a5a"},{"id":"rt_km_aw","n":"90s 마트 어닝 스트라이프","c":"retro","alb":"wonder/km90_awning.webp","col":"#ffffff","rough":0.72,"sw":"repeating-linear-gradient(90deg,#ef4444 0 6px,#f8fafc 6px 12px)"},{"id":"rt_nc_arc","n":"80s 아케이드 월","c":"retro","alb":"wonder/nc_arcade_wall_albedo.webp","col":"#ffffff","rough":0.72,"sw":"#4f46e5"},{"id":"rt_nc_cl","n":"폐장 상가 천장 타일","c":"retro","alb":"wonder/nc_ceil_tile_albedo.webp","nrm":"wonder/nc_ceil_tile_normal.webp","rgh":"wonder/nc_ceil_tile_rough.webp","col":"#ffffff","rough":0.88,"sw":"#cbd5e1"},{"id":"rt_di_fh","n":"복화대희원 네온 간판","c":"retro","alb":"wonder/di_fuho_sign.webp","emi":"wonder/di_fuho_sign.webp","col":"#ffffff","rough":0.28,"emiCol":"#ff6b42","emiInt":1.25,"sw":"#ea580c"},{"id":"rt_jr_n1","n":"50s 칵테일 네온 사인","c":"retro","alb":"jackrabbit/neon_cocktails.webp","emi":"jackrabbit/neon_cocktails.webp","col":"#ffffff","rough":0.22,"emiCol":"#ffffff","emiInt":1.25,"sw":"#f43f5e"},{"id":"rt_jr_n2","n":"50s 밀크쉐이크 네온","c":"retro","alb":"jackrabbit/neon_milkshake.webp","emi":"jackrabbit/neon_milkshake.webp","col":"#ffffff","rough":0.22,"emiCol":"#ffffff","emiInt":1.25,"sw":"#38bdf8"},{"id":"rt_jr_p1","n":"50s 빈티지 영화 포스터","c":"retro","alb":"jackrabbit/poster_50s_1.webp","col":"#ffffff","rough":0.45,"sw":"#d97706"},{"id":"rt_wg_ml","n":"갤러리 대형 벽화","c":"retro","alb":"wonder/wg_mural_trio_wide.webp","col":"#ffffff","rough":0.42,"sw":"#6366f1"}];

export const ARCHITECT_MAT_MAP = Object.fromEntries(ARCHITECT_MATERIALS.map((m) => [m.id, m]));

export const ARCHITECT_PARTS = [
  { id: "block",    label: "블록 (1m)",      size: [1.0, 1.0, 1.0] },
  { id: "wall",     label: "벽 패널 (2×3m)", size: [2.0, 3.0, 0.24] },
  { id: "slab",     label: "바닥/천장 판",   size: [2.0, 0.22, 2.0] },
  { id: "pillar",   label: "원형 기둥",      size: [0.7, 3.2, 0.7] },
  { id: "arch",     label: "오가닉 아치",    size: [3.4, 3.2, 0.45] },
  { id: "glass",    label: "대형 유리창",    size: [2.0, 3.0, 0.08] },
  { id: "stair",    label: "3단 계단",       size: [1.6, 1.0, 1.5] },
  { id: "beam",     label: "천장 들보",      size: [3.2, 0.30, 0.30] },
  { id: "neon",     label: "발광 네온 바",   size: [2.4, 0.12, 0.12] },
  { id: "seat",     label: "시네마 객석",    size: [0.85, 1.05, 0.85] },
  { id: "bubble",   label: "크리스탈 구",    size: [1.3, 1.3, 1.3] },
  { id: "aquarium", label: "아쿠아리움",     size: [0.9, 2.2, 3.6] },
  { id: "tree",     label: "실내 가로수",    size: [3.2, 4.4, 3.2] },
  { id: "lamp",     label: "발광 램프",      size: [0.55, 0.55, 0.55] },
];

const _texLoader = new THREE.TextureLoader();
const _texCache = new Map();
const _matCache = new Map();
const _geoCache = new Map();

function loadTexCached(rel, isColor, aniso = 4) {
  const key = rel + "|" + (isColor ? "c" : "l");
  if (_texCache.has(key)) return _texCache.get(key);
  const t = _texLoader.load(TEX_BASE + rel);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = Math.min(8, aniso || 4);
  if (isColor) t.colorSpace = THREE.SRGBColorSpace;
  _texCache.set(key, t);
  return t;
}

function makeProcTex(kind) {
  const key = "__proc__" + kind;
  if (_texCache.has(key)) return _texCache.get(key);
  const cv = document.createElement("canvas");
  cv.width = cv.height = 256;
  const ctx = cv.getContext("2d");
  if (kind === "wood_slat") {
    ctx.fillStyle = "#181412";
    ctx.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 256; x += 24) {
      const g = ctx.createLinearGradient(x, 0, x + 18, 0);
      g.addColorStop(0, "#d8c4ae");
      g.addColorStop(0.5, "#f4e6d6");
      g.addColorStop(1, "#bfa488");
      ctx.fillStyle = g;
      ctx.fillRect(x + 2, 0, 18, 256);
    }
  } else if (kind === "terrazzo") {
    ctx.fillStyle = "#e8e6e0";
    ctx.fillRect(0, 0, 256, 256);
    const cols = ["#c48864", "#64748b", "#38bdf8", "#a8a29e", "#f59e0b", "#1e293b"];
    for (let i = 0; i < 160; i++) {
      ctx.fillStyle = cols[i % cols.length];
      ctx.beginPath();
      const x = (i * 73) % 256, y = (i * 137) % 256, r = 3 + (i % 7);
      ctx.moveTo(x, y);
      ctx.lineTo(x + r, y + (i % 5) - 2);
      ctx.lineTo(x + r * 0.4, y + r);
      ctx.closePath();
      ctx.fill();
    }
  } else if (kind === "carbon") {
    ctx.fillStyle = "#1c1f26";
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 16) {
      for (let x = 0; x < 256; x += 16) {
        ctx.fillStyle = ((x + y) / 16) % 2 ? "#323846" : "#14171e";
        ctx.fillRect(x, y, 14, 7);
        ctx.fillStyle = ((x + y) / 16) % 2 ? "#14171e" : "#2a303c";
        ctx.fillRect(x, y + 8, 14, 7);
      }
    }
  } else {
    // caustic
    ctx.fillStyle = "#084c68";
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 42; i++) {
      const cx = (i * 73) % 256, cy = (i * 137) % 256, r = 18 + (i % 5) * 9;
      const gr = ctx.createRadialGradient(cx, cy, r * 0.4, cx, cy, r);
      gr.addColorStop(0, "rgba(0,0,0,0)");
      gr.addColorStop(0.75, "rgba(120,240,255,0.45)");
      gr.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = gr;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    }
  }
  const tx = new THREE.CanvasTexture(cv);
  tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
  tx.colorSpace = THREE.SRGBColorSpace;
  _texCache.set(key, tx);
  return tx;
}

export function getArchitectMaterial(matId, aniso = 4) {
  const id = ARCHITECT_MAT_MAP[matId] ? matId : "st_mrb_wht";
  if (_matCache.has(id)) return _matCache.get(id);
  const spec = ARCHITECT_MAT_MAP[id];
  const opts = {
    color: new THREE.Color(spec.col || "#ffffff"),
    roughness: spec.rough != null ? spec.rough : 0.48,
    metalness: spec.metal != null ? spec.metal : 0.06,
    envMapIntensity: 1.25,
  };
  if (spec.alb) opts.map = loadTexCached(spec.alb, true, aniso);
  else if (spec.proc) opts.map = makeProcTex(spec.proc);
  if (spec.nrm) {
    opts.normalMap = loadTexCached(spec.nrm, false, aniso);
    opts.normalScale = new THREE.Vector2(0.85, 0.85);
  }
  if (spec.rgh) opts.roughnessMap = loadTexCached(spec.rgh, false, aniso);
  if (spec.ao) {
    opts.aoMap = loadTexCached(spec.ao, false, aniso);
    opts.aoMapIntensity = 0.65;
  }
  if (spec.emi) opts.emissiveMap = loadTexCached(spec.emi, true, aniso);
  if (spec.emiCol) {
    opts.emissive = new THREE.Color(spec.emiCol);
    opts.emissiveIntensity = spec.emiInt != null ? spec.emiInt : 1.0;
  }
  const usePhysical = (spec.cc > 0) || (spec.iri > 0) || (spec.op != null && spec.op < 1);
  let mat;
  if (usePhysical) {
    if (spec.cc) { opts.clearcoat = spec.cc; opts.clearcoatRoughness = spec.ccr != null ? spec.ccr : 0.06; }
    if (spec.iri) { opts.iridescence = spec.iri; opts.iridescenceIOR = 1.33; }
    if (spec.op != null && spec.op < 1) {
      opts.transparent = true;
      opts.opacity = spec.op;
      opts.side = THREE.DoubleSide;
      if (spec.op < 0.45) opts.depthWrite = false;
    }
    mat = new THREE.MeshPhysicalMaterial(opts);
  } else {
    mat = new THREE.MeshStandardMaterial(opts);
  }
  _matCache.set(id, mat);
  return mat;
}

function getPartGeometry(partId) {
  if (_geoCache.has(partId)) return _geoCache.get(partId);
  let geo;
  if (partId === "wall") geo = new THREE.BoxGeometry(2.0, 3.0, 0.24);
  else if (partId === "slab") geo = new THREE.BoxGeometry(2.0, 0.22, 2.0);
  else if (partId === "pillar") geo = new THREE.CylinderGeometry(0.35, 0.35, 3.2, 24);
  else if (partId === "arch") geo = new THREE.TorusGeometry(1.65, 0.24, 14, 32, Math.PI);
  else if (partId === "glass") geo = new THREE.BoxGeometry(2.0, 3.0, 0.08);
  else if (partId === "beam") geo = new THREE.BoxGeometry(3.2, 0.30, 0.30);
  else if (partId === "neon") geo = new THREE.BoxGeometry(2.4, 0.12, 0.12);
  else if (partId === "bubble") geo = new THREE.SphereGeometry(0.65, 28, 20);
  else if (partId === "aquarium") geo = new THREE.BoxGeometry(0.9, 2.2, 3.6);
  else if (partId === "lamp") geo = new THREE.SphereGeometry(0.28, 20, 16);
  else geo = new THREE.BoxGeometry(1.0, 1.0, 1.0);
  _geoCache.set(partId, geo);
  return geo;
}

export function createPartMesh(partId, matId, aniso = 4) {
  const mat = getArchitectMaterial(matId, aniso);
  if (partId === "stair") {
    const grp = new THREE.Group();
    for (let s = 0; s < 3; s++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.34, 1.5 - s * 0.48), mat);
      m.position.set(0, -0.33 + s * 0.33, -s * 0.24);
      m.userData.isArchPartChild = true;
      grp.add(m);
    }
    return grp;
  }
  if (partId === "seat") {
    const grp = new THREE.Group();
    const metalMat = getArchitectMaterial("mt_brs_tit", aniso);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.30, 0.32, 16), metalMat);
    base.position.set(0, -0.34, 0);
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.16, 0.66), mat);
    pad.position.set(0, -0.10, 0.04);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.72, 0.14), mat);
    back.position.set(0, 0.24, -0.26);
    back.rotation.x = -0.12;
    [base, pad, back].forEach((c) => { c.userData.isArchPartChild = true; grp.add(c); });
    return grp;
  }
  if (partId === "tree") {
    const grp = new THREE.Group();
    const tTex = loadTexCached("wonder/a16_spring_tree.webp", true, aniso);
    tTex.wrapS = tTex.wrapT = THREE.ClampToEdgeWrapping;
    const tMat = new THREE.MeshStandardMaterial({ map: tTex, alphaTest: 0.28, transparent: true, roughness: 0.84, side: THREE.DoubleSide });
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.42, 0.65, 20), mat);
    pot.position.set(0, -1.85, 0);
    pot.userData.isArchPartChild = true;
    grp.add(pot);
    for (let k = 0; k < 2; k++) {
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.8), tMat);
      pl.position.set(0, 0.25, 0);
      pl.rotation.y = k * (Math.PI / 2) + 0.35;
      pl.userData.isArchPartChild = true;
      grp.add(pl);
    }
    return grp;
  }
  const mesh = new THREE.Mesh(getPartGeometry(partId), mat);
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  return mesh;
}

function partHalfHeight(partId) {
  const p = ARCHITECT_PARTS.find((x) => x.id === partId);
  return p ? p.size[1] * 0.5 : 0.5;
}

export class CinemaArchitect {
  constructor(theater, opts = {}) {
    this.theater = theater;
    this.onSync = opts.onSync || (() => {});
    this.onStatus = opts.onStatus || (() => {});
    this.active = false;
    this.tool = "place"; // place | paint | break | pick
    this.part = "block";
    this.matId = "st_mrb_wht";
    this.rotY = 0; // 0..3 (* 90deg)
    this.grid = 1.0;
    this.hotbar = [
      "st_mrb_wht", "wd_wal_nat", "gl_aqu", "ne_cyn", "fb_vlv_crm",
      "mt_brs_gld", "nt_bliss", "nt_aqua", "st_con_raw"
    ];
    this.hotIdx = 0;
    this.blocks = []; // { id, part, x, y, z, rot, matId, mesh }
    this.undoStack = [];
    this.redoStack = [];
    this._nextId = 1;

    this.group = new THREE.Group();
    this.theater.scene.add(this.group);
    this.batchedGroup = new THREE.Group();
    this.batchedGroup.visible = false;
    this.theater.scene.add(this.batchedGroup);

    // Ghost preview + raycaster
    this.ray = new THREE.Raycaster();
    this.floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -10.2); // LOUNGE_FLOOR_Y = 10.2
    this.ghostMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, wireframe: true, transparent: true, opacity: 0.72 });
    this.ghost = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), this.ghostMat);
    this.ghost.visible = false;
    this.theater.scene.add(this.ghost);

    // Base floor hit target (invisible plane)
    this.flyY = 12.2;
    this._bindEvents();
  }

  setActive(on) {
    const next = !!on;
    if (next === this.active) return this.active;
    this.active = next;
    this.ghost.visible = false;
    this.theater._archFly = next;
    if (!next) this.theater._archFlyDir = 0;
    if (next) {
      this.setBatchedView(false);
      this.flyY = Math.max(11.6, this.theater.baseCamY || 12.0);
      this.theater._archFlyY = this.flyY;
      this.theater.me.seat = -1;
      this.theater.mySeat = -1;
    } else {
      this.setBatchedView(true);
    }
    this._emitStatus();
    return this.active;
  }

  setTool(t) {
    this.tool = t;
    this._emitStatus();
  }

  setPart(p) {
    this.part = p;
    this._rebuildGhost();
    this._emitStatus();
  }

  setMaterial(mid, updateHotbar = true) {
    if (!ARCHITECT_MAT_MAP[mid]) return;
    this.matId = mid;
    if (updateHotbar) this.hotbar[this.hotIdx] = mid;
    this._emitStatus();
  }

  selectHotbar(idx) {
    if (idx < 0 || idx >= this.hotbar.length) return;
    this.hotIdx = idx;
    this.matId = this.hotbar[idx];
    this._emitStatus();
  }

  rotate() {
    this.rotY = (this.rotY + 1) % 4;
    this.ghost.rotation.y = this.rotY * (Math.PI / 2);
    this._emitStatus();
  }

  cycleGrid() {
    this.grid = this.grid === 1.0 ? 0.5 : (this.grid === 0.5 ? 2.0 : 1.0);
    this._emitStatus();
  }

  _rebuildGhost() {
    const p = ARCHITECT_PARTS.find((x) => x.id === this.part) || ARCHITECT_PARTS[0];
    this.ghost.geometry.dispose();
    this.ghost.geometry = new THREE.BoxGeometry(p.size[0] + 0.04, p.size[1] + 0.04, p.size[2] + 0.04);
    this.ghost.rotation.y = this.rotY * (Math.PI / 2);
  }

  _snap(v) {
    return Math.round(v / this.grid) * this.grid;
  }

  _getTargetMeshes() {
    const arr = [];
    for (const b of this.blocks) {
      if (b.mesh) arr.push(b.mesh);
    }
    return arr;
  }

  _findBlockByObj(obj) {
    let cur = obj;
    while (cur) {
      if (cur.userData && cur.userData.archBlockId) {
        return this.blocks.find((b) => b.id === cur.userData.archBlockId) || null;
      }
      cur = cur.parent;
    }
    return null;
  }

  actCenter(action) {
    if (!this.active) return false;
    const hit = this._raycastFromPointer(null, null);
    if (!hit) return false;
    const act = action || this.tool;
    if (act === "pick") {
      if (hit.kind === "block" && hit.block) { this.setPart(hit.block.part); this.setMaterial(hit.block.matId, true); return true; }
      return false;
    }
    if (act === "break") {
      if (hit.kind === "block" && hit.block) { this.removeBlock(hit.block, true, true); return true; }
      return false;
    }
    if (act === "paint") {
      if (hit.kind === "block" && hit.block) { this.paintBlock(hit.block, this.matId, true, true); return true; }
      return false;
    }
    const pos = this._calcPlacePos(hit);
    return !!this.addBlock({ part: this.part, x: pos.x, y: pos.y, z: pos.z, rot: this.rotY, matId: this.matId }, true, true);
  }

  updateCenterGhost() {
    if (!this.active) { this.ghost.visible = false; return; }
    const hit = this._raycastFromPointer(null, null);
    if (!hit) { this.ghost.visible = false; return; }
    if (this.tool === "place") {
      const pos = this._calcPlacePos(hit);
      this.ghost.position.set(pos.x, pos.y, pos.z);
      this.ghost.rotation.y = this.rotY * (Math.PI / 2);
      this.ghostMat.color.setHex(0x38bdf8);
      this.ghost.visible = true;
    } else if (hit.kind === "block" && hit.block) {
      this.ghost.position.copy(hit.block.mesh.position);
      this.ghost.rotation.y = hit.block.mesh.rotation.y;
      this.ghostMat.color.setHex(this.tool === "break" ? 0xf87171 : (this.tool === "paint" ? 0x4ade80 : 0xfacc15));
      this.ghost.visible = true;
    } else {
      this.ghost.visible = false;
    }
  }

  _raycastFromPointer(clientX, clientY) {
    const cv = this.theater.o && this.theater.o.canvas;
    if (!cv) return null;
    const locked = document.pointerLockElement === cv;
    let ndcX = 0, ndcY = 0;
    if (!locked && clientX != null && clientY != null) {
      const rect = cv.getBoundingClientRect();
      ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
      ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
    }
    this.ray.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.theater.camera);
    const hits = this.ray.intersectObjects(this._getTargetMeshes(), true);
    if (hits.length && hits[0].distance <= 36) {
      const h = hits[0];
      const blk = this._findBlockByObj(h.object);
      const nrm = h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld).normalize() : new THREE.Vector3(0, 1, 0);
      return { kind: "block", block: blk, point: h.point, normal: nrm };
    }
    const pt = new THREE.Vector3();
    if (this.ray.ray.intersectPlane(this.floorPlane, pt)) {
      if (pt.distanceTo(this.theater.camera.position) <= 44 && Math.abs(pt.x) <= 28 && pt.z >= -26 && pt.z <= 32) {
        return { kind: "floor", point: pt, normal: new THREE.Vector3(0, 1, 0) };
      }
    }
    return null;
  }

  _partSizeRotated(partId, rotY) {
    const p = ARCHITECT_PARTS.find((x) => x.id === partId) || ARCHITECT_PARTS[0];
    const [sx, sy, sz] = p.size;
    return (rotY % 2 === 1) ? [sz, sy, sx] : [sx, sy, sz];
  }

  _calcPlacePos(hit) {
    const [nxS, nyS, nzS] = this._partSizeRotated(this.part, this.rotY);
    const hh = nyS * 0.5;
    if (hit.kind === "floor" || !hit.block) {
      return {
        x: this._snap(hit.point.x),
        y: +(10.2 + hh).toFixed(3),
        z: this._snap(hit.point.z),
      };
    }
    // 마인크래프트식 정밀 면 밀착 스태킹: 맞춘 블록의 면(상/하/좌/우/전/후)에 정확히 붙이기!
    const b = hit.block;
    const [bxS, byS, bzS] = this._partSizeRotated(b.part, b.rot || 0);
    const n = hit.normal;
    const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    let tx = b.x, ty = b.y, tz = b.z;
    if (ay >= ax && ay >= az) {
      // 윗면 또는 아랫면: 정확히 위/아래에 빈틈없이 적층!
      const dir = n.y >= 0 ? 1 : -1;
      ty = b.y + dir * (byS * 0.5 + nyS * 0.5);
      // 넓은 판 위에 작은 블록을 올릴 때는 클릭 지점 스냅, 같은 크기면 정중앙 정렬
      if (bxS > nxS + 0.25) tx = this._snap(hit.point.x);
      if (bzS > nzS + 0.25) tz = this._snap(hit.point.z);
    } else if (ax >= az) {
      const dir = n.x >= 0 ? 1 : -1;
      tx = b.x + dir * (bxS * 0.5 + nxS * 0.5);
      ty = Math.max(10.2 + hh, b.y - byS * 0.5 + hh);
      if (bzS > nzS + 0.25) tz = this._snap(hit.point.z);
    } else {
      const dir = n.z >= 0 ? 1 : -1;
      tz = b.z + dir * (bzS * 0.5 + nzS * 0.5);
      ty = Math.max(10.2 + hh, b.y - byS * 0.5 + hh);
      if (bxS > nxS + 0.25) tx = this._snap(hit.point.x);
    }
    return {
      x: +tx.toFixed(3),
      y: Math.max(+(10.2 + hh).toFixed(3), +ty.toFixed(3)),
      z: +tz.toFixed(3),
    };
  }

  addBlock(data, recordUndo = true, broadcast = true) {
    if (this.blocks.length >= 1200) return null;
    const mesh = createPartMesh(data.part, data.matId, this.theater.maxAniso);
    const id = this._nextId++;
    mesh.position.set(data.x, data.y, data.z);
    mesh.rotation.y = (data.rot || 0) * (Math.PI / 2);
    mesh.userData.archBlockId = id;
    this.group.add(mesh);
    const rec = { id, part: data.part, x: +data.x.toFixed(2), y: +data.y.toFixed(2), z: +data.z.toFixed(2), rot: data.rot || 0, matId: data.matId, mesh };
    this.blocks.push(rec);
    if (recordUndo) {
      this.undoStack.push({ op: "add", rec: this._plain(rec) });
      if (this.undoStack.length > 120) this.undoStack.shift();
      this.redoStack.length = 0;
    }
    if (broadcast) this.onSync({ op: "add", block: this._plain(rec) });
    this._emitStatus();
    return rec;
  }

  removeBlock(rec, recordUndo = true, broadcast = true) {
    const idx = this.blocks.indexOf(rec);
    if (idx < 0) return;
    this.group.remove(rec.mesh);
    this.blocks.splice(idx, 1);
    const pl = this._plain(rec);
    if (recordUndo) {
      this.undoStack.push({ op: "del", rec: pl });
      if (this.undoStack.length > 120) this.undoStack.shift();
      this.redoStack.length = 0;
    }
    if (broadcast) this.onSync({ op: "del", block: pl });
    this._emitStatus();
  }

  paintBlock(rec, nextMatId, recordUndo = true, broadcast = true) {
    if (!rec || !ARCHITECT_MAT_MAP[nextMatId] || rec.matId === nextMatId) return;
    const prevMatId = rec.matId;
    rec.matId = nextMatId;
    const newMat = getArchitectMaterial(nextMatId, this.theater.maxAniso);
    if (rec.mesh.isMesh) {
      rec.mesh.material = newMat;
    } else {
      rec.mesh.traverse((ch) => {
        if (ch.isMesh && ch.userData.isArchPartChild && ch.geometry && ch.geometry.type !== "PlaneGeometry") {
          ch.material = newMat;
        }
      });
    }
    if (recordUndo) {
      this.undoStack.push({ op: "paint", x: rec.x, y: rec.y, z: rec.z, prev: prevMatId, next: nextMatId });
      if (this.undoStack.length > 120) this.undoStack.shift();
      this.redoStack.length = 0;
    }
    if (broadcast) this.onSync({ op: "paint", x: rec.x, y: rec.y, z: rec.z, matId: nextMatId });
    this._emitStatus();
  }

  undo() {
    const act = this.undoStack.pop();
    if (!act) return;
    if (act.op === "add") {
      const b = this._findAt(act.rec);
      if (b) this.removeBlock(b, false, true);
    } else if (act.op === "del") {
      this.addBlock(act.rec, false, true);
    } else if (act.op === "paint") {
      const b = this._findAt(act);
      if (b) this.paintBlock(b, act.prev, false, true);
    }
    this.redoStack.push(act);
  }

  redo() {
    const act = this.redoStack.pop();
    if (!act) return;
    if (act.op === "add") this.addBlock(act.rec, false, true);
    else if (act.op === "del") { const b = this._findAt(act.rec); if (b) this.removeBlock(b, false, true); }
    else if (act.op === "paint") { const b = this._findAt(act); if (b) this.paintBlock(b, act.next, false, true); }
    this.undoStack.push(act);
  }

  _findAt(p) {
    return this.blocks.find((b) => Math.abs(b.x - p.x) < 0.08 && Math.abs(b.y - p.y) < 0.08 && Math.abs(b.z - p.z) < 0.08) || null;
  }

  _plain(r) {
    return { part: r.part, x: r.x, y: r.y, z: r.z, rot: r.rot, matId: r.matId };
  }

  exportCompact() {
    return this.blocks.map((b) => [b.part, b.x, b.y, b.z, b.rot, b.matId]);
  }

  clearAll(broadcast = true) {
    for (const b of this.blocks) this.group.remove(b.mesh);
    this.blocks.length = 0;
    this.undoStack.length = 0;
    this.redoStack.length = 0;
    if (broadcast) this.onSync({ op: "clear" });
    this._emitStatus();
  }

  /* ── 관람 모드 InstancedMesh 배칭: 동일 (파츠, 재질) 수백 개를 단 1회 Draw Call 로 통합! ── */
  setBatchedView(on) {
    while (this.batchedGroup.children.length) {
      const ch = this.batchedGroup.children.pop();
      this.batchedGroup.remove(ch);
    }
    if (!on || this.blocks.length < 2) {
      this.batchedGroup.visible = false;
      for (const b of this.blocks) { if (b.mesh) b.mesh.visible = true; }
      return;
    }
    const MULTI_PARTS = new Set(["stair", "seat", "tree"]);
    const buckets = new Map();
    for (const b of this.blocks) {
      if (!b.mesh) continue;
      if (MULTI_PARTS.has(b.part)) {
        b.mesh.visible = true;
        continue;
      }
      const key = b.part + "|" + b.matId;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(b);
    }
    const dum = new THREE.Object3D();
    for (const [key, list] of buckets.entries()) {
      if (list.length < 2) {
        list[0].mesh.visible = true;
        continue;
      }
      const [partId, matId] = key.split("|");
      const im = new THREE.InstancedMesh(getPartGeometry(partId), getArchitectMaterial(matId, this.theater.maxAniso), list.length);
      im.receiveShadow = true;
      for (let i = 0; i < list.length; i++) {
        const b = list[i];
        dum.position.set(b.x, b.y, b.z);
        dum.rotation.set(0, (b.rot || 0) * (Math.PI / 2), 0);
        dum.scale.set(1, 1, 1);
        dum.updateMatrix();
        im.setMatrixAt(i, dum.matrix);
        b.mesh.visible = false;
      }
      im.instanceMatrix.needsUpdate = true;
      this.batchedGroup.add(im);
    }
    this.batchedGroup.visible = true;
  }

  loadCompact(arr) {
    this.clearAll(false);
    if (!Array.isArray(arr)) return;
    for (const row of arr.slice(0, 1200)) {
      if (!Array.isArray(row) || row.length < 6) continue;
      this.addBlock({ part: String(row[0]), x: +row[1], y: +row[2], z: +row[3], rot: +row[4] || 0, matId: String(row[5]) }, false, false);
    }
    if (!this.active) this.setBatchedView(true);
  }

  applyRemote(msg) {
    if (!msg || !msg.op) return;
    if (msg.op === "add" && msg.block) this.addBlock(msg.block, false, false);
    else if (msg.op === "del" && msg.block) { const b = this._findAt(msg.block); if (b) this.removeBlock(b, false, false); }
    else if (msg.op === "paint") { const b = this._findAt(msg); if (b) this.paintBlock(b, msg.matId, false, false); }
    else if (msg.op === "clear") this.clearAll(false);
  }

  _emitStatus() {
    this.onStatus({
      active: this.active, tool: this.tool, part: this.part, matId: this.matId,
      rotY: this.rotY, grid: this.grid, hotbar: [...this.hotbar], hotIdx: this.hotIdx,
      count: this.blocks.length,
    });
  }

  _bindEvents() {
    const cv = this.theater.o && this.theater.o.canvas;
    if (!cv) return;
    let downX = 0, downY = 0;
    cv.addEventListener("pointermove", (e) => {
      if (!this.active) { this.ghost.visible = false; return; }
      const isTouch = e.pointerType === "touch";
      const hit = this._raycastFromPointer(isTouch ? null : e.clientX, isTouch ? null : e.clientY);
      if (!hit) { this.ghost.visible = false; return; }
      if (this.tool === "place") {
        const pos = this._calcPlacePos(hit);
        this.ghost.position.set(pos.x, pos.y, pos.z);
        this.ghost.rotation.y = this.rotY * (Math.PI / 2);
        this.ghostMat.color.setHex(0x38bdf8);
        this.ghost.visible = true;
      } else if (hit.kind === "block" && hit.block) {
        this.ghost.position.copy(hit.block.mesh.position);
        this.ghost.rotation.y = hit.block.mesh.rotation.y;
        this.ghostMat.color.setHex(this.tool === "break" ? 0xf87171 : (this.tool === "paint" ? 0x4ade80 : 0xfacc15));
        this.ghost.visible = true;
      } else {
        this.ghost.visible = false;
      }
    }, { passive: true });

    cv.addEventListener("pointerdown", (e) => {
      if (!this.active) return;
      downX = e.clientX; downY = e.clientY;
    });

    cv.addEventListener("pointerup", (e) => {
      if (!this.active) return;
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 7) return;
      const hit = this._raycastFromPointer(e.clientX, e.clientY);
      if (!hit) return;
      if (e.button === 1 || this.tool === "pick") {
        if (hit.kind === "block" && hit.block) {
          this.setPart(hit.block.part);
          this.setMaterial(hit.block.matId, true);
        }
        return;
      }
      if (e.button === 2 || this.tool === "break") {
        if (hit.kind === "block" && hit.block) this.removeBlock(hit.block, true, true);
        return;
      }
      if (e.button === 0) {
        if (this.tool === "paint") {
          if (hit.kind === "block" && hit.block) this.paintBlock(hit.block, this.matId, true, true);
        } else {
          const pos = this._calcPlacePos(hit);
          this.addBlock({ part: this.part, x: pos.x, y: pos.y, z: pos.z, rot: this.rotY, matId: this.matId }, true, true);
        }
      }
    });

    cv.addEventListener("contextmenu", (e) => {
      if (this.active) e.preventDefault();
    });

    // 마우스 휠로 1~9 핫바 슬롯 즉시 전환 (마인크래프트 방식!)
    cv.addEventListener("wheel", (e) => {
      if (!this.active) return;
      if (Math.abs(e.deltaY) < 4) return;
      e.preventDefault();
      const step = e.deltaY > 0 ? 1 : -1;
      const next = (this.hotIdx + step + this.hotbar.length) % this.hotbar.length;
      this.selectHotbar(next);
    }, { passive: false });
  }
}
