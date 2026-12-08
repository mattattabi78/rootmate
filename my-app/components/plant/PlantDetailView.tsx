import React, { useState } from 'react';
import {
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { COLORS, FONTS, fs, FONT_SIZE } from '../../constants';
import { ActionIcon } from '../common/ActionIconButton';
import {
  SunPixelIcon, ThermometerPixelIcon, SproutPixelIcon, SoilPixelIcon,
  PlusPixelIcon, SparklePixelIcon,
} from '../common/PixelIcons';
import { PLANT_INFO, PLANT_TASKS, isSupportedTask } from '../../constants/plants';
import { PLANT_GUIDE, GuideCard } from '../../constants/plantGuide';
import { PlantType } from '../../constants/character';

// 앱에서 쓰는 색 (홈 액션 버튼·캘린더 등): 주황 · 파랑 · 분홍 · 초록 · 코랄 · 연두 · 진초록
const PALETTE = ['#FF8E47', '#14B5EB', '#FF5C8D', '#38D76D', '#FF6B49', '#7AB10B', '#14532D'];
const C = { sun: '#FF8E47', water: '#14B5EB', pink: '#FF5C8D', green: '#38D76D', coral: '#FF6B49', soil: '#B07A4A' };

// 카드 제목 옆 아이콘. 탭마다 규칙이 다름 (해당하는 아이콘이 없으면 표시하지 않음)
//  - info  : 항목 이름으로 선택, 항목마다 다른 색
//  - growth: 모든 카드에 `+`, 단계마다 PALETTE 색을 돌려 사용
//  - tips  : 제목의 단어로 선택(비료·잎·줄기 새싹 / 찬바람 온도계 / 흙 상태 흙 / 물 물방울), 없으면 반짝이
function CardIcon({ tab, title, index }: { tab: 'info' | 'growth' | 'tips'; title: string; index: number }) {
  if (tab === 'growth') {
    return <PlusPixelIcon color={PALETTE[index % PALETTE.length]} size={14} />;
  }
  if (tab === 'info') {
    if (title === '빛' || title === '햇빛') return <SunPixelIcon color={C.sun} size={18} />;
    if (title === '온도') return <ThermometerPixelIcon color={C.coral} size={18} />;
    if (title.startsWith('화분')) return <SproutPixelIcon color={C.green} size={18} />;
    if (title === '흙') return <SoilPixelIcon color={C.soil} size={18} />;
    if (title === '물') return <ActionIcon kind="water" height={18} />;
    return null;
  }
  // tips
  if (title.includes('비료') || title.includes('잎') || title.includes('줄기')) return <SproutPixelIcon color={C.green} size={18} />;
  if (title.includes('찬바람') || title.includes('온도')) return <ThermometerPixelIcon color={C.coral} size={18} />;
  if (title.includes('흙 상태')) return <SoilPixelIcon color={C.soil} size={18} />;
  if (title.includes('물')) return <ActionIcon kind="water" height={18} />;
  if (title.includes('햇빛') || title.includes('빛')) return <SunPixelIcon color={C.sun} size={18} />;
  if (title.includes('관찰')) return <ActionIcon kind="search" height={18} />;
  return <SparklePixelIcon color={PALETTE[(index + 2) % PALETTE.length]} size={18} />;
}

// '더보기' 팝업 안 각 섹션 제목 옆 아이콘 (헤딩 단어로 선택)
function DetailSectionIcon({ heading }: { heading: string }) {
  if (heading.includes('심는 방법')) return <PlusPixelIcon color={C.green} size={16} />;
  if (heading.includes('물')) return <ActionIcon kind="water" height={16} />;
  if (heading.includes('실수')) return <SparklePixelIcon color={C.coral} size={16} />;
  if (heading.includes('참고')) return <SparklePixelIcon color={C.pink} size={16} />;
  return <SparklePixelIcon color={C.green} size={16} />;
}

type DetailTab = 'info' | 'growth' | 'tips';
const TABS: { key: DetailTab; label: string }[] = [
  { key: 'info',   label: '기본 정보' },
  { key: 'growth', label: '성장 과정' },
  { key: 'tips',   label: '잘 키우기' },
];

interface Props {
  plantType: PlantType;
  /** 스크롤 위치 보고 — 맨 위일 때만 아래로 당겨 닫기를 허용하기 위함 */
  onScrollY?: (y: number) => void;
}

// 도감 상세 본문 (Figma 402x874 기준, 본문은 헤더 아래 y=69부터)
export default function PlantDetailView({ plantType, onScrollY }: Props) {
  const [tab, setTab] = useState<DetailTab>('info');
  const [moreDetailCard, setMoreDetailCard] = useState<GuideCard | null>(null);
  const info = PLANT_INFO[plantType];
  if (!info) return null;

  const guide = PLANT_GUIDE[plantType];
  let cards: GuideCard[] = [];
  if (tab === 'info') {
    cards = guide.info;
  } else if (tab === 'growth') {
    cards = guide.growth;
  } else if (guide.tips.length > 0) {
    cards = guide.tips;
  } else {
    // 잘 키우기 문구가 없는 식물은 관리 task 안내를 대신 표시
    cards = (PLANT_TASKS[plantType] ?? [])
      .filter(t => isSupportedTask(t.id))
      .map(t => ({ title: t.label, body: t.description }));
  }

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
      scrollEventThrottle={16}
      onScroll={(e: NativeSyntheticEvent<NativeScrollEvent>) => onScrollY?.(e.nativeEvent.contentOffset.y)}
    >
      {/* 식물 이름 */}
      <View style={styles.nameBox}>
        <Text style={styles.name}>{info.name}</Text>
      </View>

      {/* 탭 */}
      <View style={styles.tabRow}>
        {TABS.map(({ key, label }) => {
          const active = tab === key;
          return (
            <TouchableOpacity key={key} style={styles.tab} onPress={() => setTab(key)} activeOpacity={0.7}>
              <Text style={[styles.tabText, active && styles.tabTextActive]}>{label}</Text>
              {active && <View style={styles.tabUnderline} />}
            </TouchableOpacity>
          );
        })}
      </View>

      {/* 카드 목록 */}
      <View style={styles.cardList}>
        {cards.map((card, i) => {
          const { title, body, extra, detail } = card;
          return (
            <View key={`${title}-${i}`} style={styles.card}>
              <View style={styles.cardHead}>
                <CardIcon tab={tab} title={title} index={i} />
                <Text style={styles.cardTitle}>{title}</Text>
                {detail && (
                  <TouchableOpacity
                    onPress={() => setMoreDetailCard(card)}
                    hitSlop={8}
                    style={styles.moreBtn}
                  >
                    <Text style={styles.moreBtnText}>더보기</Text>
                  </TouchableOpacity>
                )}
              </View>
              <View style={styles.cardDivider} />
              <Text style={styles.cardBody}>{body}</Text>
              {extra && (
                <View style={styles.extra}>
                  <View style={styles.extraHead}>
                    <View style={styles.extraPill}><Text style={styles.extraPillText}>{extra.label}</Text></View>
                    <Text style={styles.extraTitle}>{extra.title}</Text>
                  </View>
                  <Text style={styles.cardBody}>{extra.body}</Text>
                </View>
              )}
            </View>
          );
        })}
      </View>

      {/* '더보기' 팝업: 씨앗 심는 법 등 상세 안내 */}
      <Modal visible={moreDetailCard != null} transparent animationType="fade" onRequestClose={() => setMoreDetailCard(null)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHead}>
              <Text style={styles.modalTitle}>{moreDetailCard?.title}</Text>
              <TouchableOpacity onPress={() => setMoreDetailCard(null)} hitSlop={12}>
                <Text style={styles.modalClose}>닫기</Text>
              </TouchableOpacity>
            </View>
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.modalBody}>
              {moreDetailCard?.detail?.map((section, i) => (
                <View key={i} style={i > 0 ? styles.modalSection : undefined}>
                  {i > 0 && <View style={styles.modalSectionDivider} />}
                  <View style={styles.modalSectionHead}>
                    <DetailSectionIcon heading={section.heading} />
                    <Text style={styles.modalSectionHeading}>{section.heading}</Text>
                  </View>
                  <Text style={styles.modalSectionBody}>{section.body}</Text>
                </View>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  scrollContent: { paddingBottom: 32 },

  // 식물 이름: 위아래 패딩 20, 높이 45
  nameBox: { paddingVertical: 20, alignItems: 'center' },
  name: { fontFamily: FONTS.bold, fontSize: fs(FONT_SIZE.heading), lineHeight: fs(45), color: COLORS.pine },

  // 탭: 62x45, 간격 50, 위아래 패딩 20
  tabRow: { flexDirection: 'row', justifyContent: 'center', gap: 50, paddingVertical: 20 },
  tab: { width: 62, height: 45, alignItems: 'center' },
  tabText: {
    fontFamily: FONTS.bold, fontSize: fs(FONT_SIZE.label), lineHeight: fs(45),
    color: COLORS.line, width: 90, textAlign: 'center',
  },
  tabTextActive: { fontFamily: FONTS.bold, color: COLORS.pine },
  tabUnderline: {
    position: 'absolute', left: 0, right: 0, bottom: -0.75,
    height: 1.5, backgroundColor: COLORS.pine,
  },

  // 카드: 좌우 29, 간격 15, 안쪽 좌우 16.5 / 상하 10 (카드 시작 y=264)
  cardList: { paddingHorizontal: 29, paddingTop: 25, gap: 15 },
  card: {
    backgroundColor: COLORS.bg,
    borderWidth: 1.5,
    borderColor: COLORS.line,
    borderRadius: 10,
    paddingHorizontal: 16.5,
    paddingVertical: 10,
  },
  // 제목과 본문 사이 구분선
  cardDivider: { height: 1, backgroundColor: COLORS.line, marginTop: 4, marginBottom: 6 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { flex: 1, fontFamily: FONTS.medium, fontSize: fs(FONT_SIZE.bodyL), lineHeight: fs(23), color: '#000' },
  moreBtn: { paddingVertical: 2, paddingHorizontal: 6 },
  moreBtnText: { fontFamily: FONTS.medium, fontSize: fs(FONT_SIZE.caption), color: COLORS.textTertiary, textDecorationLine: 'underline' },
  // 선택 내용(예: 키친타월 발아법): 점선 위 간격 + 알약 라벨 + 소제목, 본문은 같은 크기
  extra: { marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: COLORS.line, borderStyle: 'dashed' },
  extraHead: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 },
  extraPill: { backgroundColor: COLORS.lime, borderRadius: 9, paddingHorizontal: 8, height: 18, alignItems: 'center', justifyContent: 'center' },
  extraPillText: { fontFamily: FONTS.bold, fontSize: fs(FONT_SIZE.caption), lineHeight: fs(15), color: COLORS.borderDark },
  extraTitle: { fontFamily: FONTS.bold, fontSize: fs(FONT_SIZE.body), lineHeight: fs(23), color: '#000' },
  cardBody: { fontFamily: FONTS.medium, fontSize: fs(FONT_SIZE.body), lineHeight: fs(23), color: '#000' },

  // '더보기' 팝업
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  modalSheet: {
    width: '100%', maxWidth: 360, maxHeight: '80%',
    backgroundColor: COLORS.bg, borderRadius: 14, borderWidth: 1.5, borderColor: COLORS.borderDark,
    paddingHorizontal: 20, paddingTop: 20, paddingBottom: 16,
  },
  modalHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  modalTitle: { flex: 1, fontFamily: FONTS.bold, fontSize: fs(FONT_SIZE.title), color: COLORS.pine },
  modalClose: { fontFamily: FONTS.bold, fontSize: fs(FONT_SIZE.bodyL), color: COLORS.green },
  modalBody: { paddingBottom: 8 },
  modalSection: { marginTop: 16 },
  modalSectionDivider: { height: 1, backgroundColor: COLORS.line, marginBottom: 16 },
  modalSectionHead: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  modalSectionHeading: { fontFamily: FONTS.bold, fontSize: fs(FONT_SIZE.body), color: COLORS.forest },
  modalSectionBody: { fontFamily: FONTS.medium, fontSize: fs(FONT_SIZE.body), lineHeight: fs(21), color: '#000' },
});
