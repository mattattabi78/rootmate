import React, { useEffect, useState } from 'react';
import { Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { COLORS, FONTS, fs, lh, FONT_SIZE } from '../../constants';
import { getLocalDateString } from '../../utils/date';
import { getDevAdjustedDate } from '../../utils/devOverrides';
import { ChevronPixelIcon } from '../common/PixelIcons';
import Button from '../common/Button';

const DAY_KOR = ['일', '월', '화', '수', '목', '금', '토'];
// 심은 날짜로 고를 수 있는 최대 과거 범위 (오늘 포함 14일) — 미래는 고를 수 없음
const MAX_DAYS_AGO = 13;

function dateForDaysAgo(daysAgo: number): Date {
  const d = new Date(getDevAdjustedDate());
  d.setDate(d.getDate() - daysAgo);
  return d;
}

function isoForDaysAgo(daysAgo: number): string {
  return getLocalDateString(dateForDaysAgo(daysAgo));
}

function labelForDaysAgo(daysAgo: number): string {
  if (daysAgo === 0) return '오늘';
  if (daysAgo === 1) return '어제';
  const d = dateForDaysAgo(daysAgo);
  return `${d.getMonth() + 1}.${d.getDate()} (${DAY_KOR[d.getDay()]})`;
}

// 알림 시간 설정(TimeStepper)과 같은 ‹ 값 › 패턴. 심은 날짜는 미래로는 못 가고(오늘이 최댓값),
// 과거로는 MAX_DAYS_AGO까지만 갈 수 있음
function DateStepper({ daysAgo, onChange }: { daysAgo: number; onChange: (v: number) => void }) {
  const canGoNewer = daysAgo > 0;              // 오른쪽(→): 오늘 쪽으로. 미래는 못 감
  const canGoOlder = daysAgo < MAX_DAYS_AGO;   // 왼쪽(←): 더 과거로
  return (
    <View style={styles.stepperRow}>
      <TouchableOpacity onPress={() => canGoOlder && onChange(daysAgo + 1)} hitSlop={16} disabled={!canGoOlder}>
        <ChevronPixelIcon direction="left" color={canGoOlder ? COLORS.pine : COLORS.tabTextOff} size={15} />
      </TouchableOpacity>
      <Text style={styles.stepperValue}>{labelForDaysAgo(daysAgo)}</Text>
      <TouchableOpacity onPress={() => canGoNewer && onChange(daysAgo - 1)} hitSlop={16} disabled={!canGoNewer}>
        <ChevronPixelIcon direction="right" color={canGoNewer ? COLORS.pine : COLORS.tabTextOff} size={15} />
      </TouchableOpacity>
    </View>
  );
}

type Step = 'ask' | 'date';

interface Props {
  visible: boolean;
  step: Step;
  onConfirmPlanted: () => void;
  /** '아직이요': 이번만 닫음 (다음에 홈에 들어오면 — 오늘 안이라도 — 다시 뜸) */
  onDismissOnce: () => void;
  /** '오늘 하루 보지 않기': 오늘 하루는 홈에 들어와도 다시 뜨지 않음 */
  onDismissToday: () => void;
  onPickDate: (iso: string) => void;
  onBackToAsk: () => void;
}

export default function SeedPlantModal({
  visible, step, onConfirmPlanted, onDismissOnce, onDismissToday, onPickDate, onBackToAsk,
}: Props) {
  const [daysAgo, setDaysAgo] = useState(0);

  // 날짜 선택 단계로 들어올 때마다 기본값은 오늘로
  useEffect(() => {
    if (step === 'date') setDaysAgo(0);
  }, [step]);

  if (!visible) return null;

  return (
    <Modal visible={visible} transparent animationType="fade">
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          {step === 'ask' ? (
            <>
              <Text style={styles.title}>씨앗을 심었나요?</Text>
              <Text style={styles.desc}>심은 날부터 함께 자라는{'\n'}모습을 기록할 수 있어요.</Text>
              <View style={styles.btnRow}>
                <Button label="아직이요" variant="secondary" onPress={onDismissOnce} style={styles.btnRowItem} />
                <Button label="심었어요" onPress={onConfirmPlanted} style={styles.btnRowItem} />
              </View>
              <TouchableOpacity onPress={onDismissToday} style={styles.skipBtn}>
                <Text style={styles.skipLabel}>오늘 하루 보지 않기</Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <Text style={styles.title}>언제 심었나요?</Text>
              <View style={styles.stepperWrap}>
                <DateStepper daysAgo={daysAgo} onChange={setDaysAgo} />
              </View>
              <View style={styles.btnRow}>
                <Button label="뒤로" variant="secondary" onPress={onBackToAsk} style={styles.btnRowItem} />
                <Button label="완료" onPress={() => onPickDate(isoForDaysAgo(daysAgo))} style={styles.btnRowItem} />
              </View>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  sheet: {
    width: '100%', maxWidth: 340,
    backgroundColor: COLORS.bg, borderRadius: 14, borderWidth: 1.5, borderColor: COLORS.borderDark,
    paddingHorizontal: 24, paddingTop: 28, paddingBottom: 20,
  },
  title: {
    fontFamily: FONTS.bold, fontSize: fs(FONT_SIZE.heading), lineHeight: lh(22),
    color: COLORS.pine, textAlign: 'center', marginBottom: 10,
  },
  desc: {
    fontFamily: FONTS.medium, fontSize: fs(FONT_SIZE.body), lineHeight: fs(20),
    color: COLORS.forest, textAlign: 'center', marginBottom: 24,
  },
  btnRow: { flexDirection: 'row', gap: 10, marginBottom: 8 },
  btnRowItem: { flex: 1 },
  skipBtn: { alignItems: 'center', paddingVertical: 6 },
  skipLabel: { fontFamily: FONTS.regular, fontSize: fs(FONT_SIZE.caption), color: COLORS.textTertiary, textDecorationLine: 'underline' },
  stepperWrap: { alignItems: 'center', marginBottom: 24 },
  stepperRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 28 },
  stepperValue: {
    minWidth: 120, textAlign: 'center',
    fontFamily: FONTS.bold, fontSize: fs(FONT_SIZE.title), lineHeight: lh(18), color: COLORS.pine,
  },
});
