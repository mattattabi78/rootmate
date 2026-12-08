import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { COLORS, FONTS, PLANTS, fs, lh, FONT_SIZE } from '../../constants';
import { storage } from '../../store/storage';
import PlantCharacter from '../../components/common/PlantCharacter';
import { PlantType } from '../../constants/character';
import ProgressDots from '../../components/common/ProgressDots';
import Button from '../../components/common/Button';

// 식물 선택 카드 안 캐릭터 (박스 가로 ≈ 108px). 박스 밖으로 나온 부분은 잘림
const CARD_CHAR_WIDTH = 100;      // 캐릭터 캔버스 가로폭 (세로는 비율로 ×1.48)
const CARD_CHAR_OFFSET_Y = -35;     // 캐릭터를 위(−)/아래(+)로 이동 (px)

// 코드 입력 단계는 없애고, 식물을 바로 고르는 화면만 둠 (예전 "코드가 없으신가요?"를 눌렀을 때 나오던 화면이 기본)
export default function Step2() {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const canGoNext = selectedId !== null;

  const handleNext = async () => {
    if (!canGoNext) return;
    setLoading(true);
    // adoptedAt(심은 날)은 여기서 바로 정하지 않음 — 캐릭터를 고른 순간이 실제로 흙에 씨앗을
    // 심은 순간이라는 보장이 없어서, 홈 화면에서 따로 "씨앗 심었나요?" 확인을 거쳐 채워짐
    await storage.savePlantData({
      id: selectedId!,
      nickname: '',
      growthStage: 'seed',
    });
    await storage.saveOnboardingStep(3);
    router.push('/onboarding/step3' as any);
    setLoading(false);
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        {/* 뒤로가기 + 진행 인디케이터 */}
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} hitSlop={12}>
            <Text style={styles.backArrow}>←</Text>
          </TouchableOpacity>
          <ProgressDots total={5} current={2} />
          <View style={{ width: 28 }} />
        </View>

        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={styles.heading}>어떤 식물과{'\n'}함께할 건가요?</Text>
          <Text style={styles.sub}>직접 식물을 선택해주세요.</Text>

          <View style={styles.plantGrid}>
            {Object.values(PLANTS).map((plant) => (
              <TouchableOpacity
                key={plant.id}
                style={styles.plantItem}
                onPress={() => setSelectedId(plant.id)}
                activeOpacity={0.8}
              >
                {/* 캐릭터 (배경·테두리 없음) */}
                <View style={styles.plantCard}>
                  {/* 박스 중앙에 배치 (이전 64의 2배). 세로 위치는 CARD_CHAR_OFFSET_Y로 조정 */}
                  <View style={{ transform: [{ translateY: CARD_CHAR_OFFSET_Y }] }}>
                    <PlantCharacter
                      plantType={plant.id as PlantType}
                      stage={1}
                      expression="default"
                      width={CARD_CHAR_WIDTH}
                    />
                  </View>
                </View>
                {/* 이름은 박스 아래 */}
                <Text style={[
                  styles.plantName,
                  selectedId === plant.id && styles.plantNameSelected,
                ]}>
                  {plant.name}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </ScrollView>

        <View style={styles.footer}>
          <Button
            label="다음"
            disabled={!canGoNext}
            loading={loading}
            onPress={handleNext}
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingTop: 20,
    paddingBottom: 8,
  },
  backArrow: { fontFamily: FONTS.bold, fontSize: fs(FONT_SIZE.heading), color: COLORS.pine },
  content: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 24, paddingBottom: 24 },
  heading: {
    fontFamily: FONTS.bold,
    fontSize: fs(FONT_SIZE.display),
    color: COLORS.pine,
    lineHeight: fs(38),
    textAlign: 'center',
    marginBottom: 8,
  },
  sub: {
    fontFamily: FONTS.bold,
    fontSize: fs(FONT_SIZE.bodyL),
    color: COLORS.forest,
    lineHeight: fs(22),
    textAlign: 'center',
    marginBottom: 32,
  },
  plantGrid: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 8,
  },
  // 카드 + 이름 전체 래퍼
  plantItem: {
    flex: 1,
    alignItems: 'center',
    gap: 8,
  },
  // 캐릭터가 들어가는 사각형 박스
  plantCard: {
    width: '100%',
    aspectRatio: 1 / 1,
    // 배경·테두리 없이 캐릭터만 보여준다 (선택 표시는 아래 이름의 라임 배경)
    alignItems: 'center',
    justifyContent: 'center',
  },
  plantName: {
    fontFamily: FONTS.bold,
    fontSize: fs(FONT_SIZE.title), lineHeight: lh(18),
    color: COLORS.textPrimary,
    textAlign: 'center',
  },
  plantNameSelected: {
    color: COLORS.pine,
    fontFamily: FONTS.bold,
    backgroundColor: COLORS.limeLight,
    borderRadius: 10,
    overflow: 'hidden',
    paddingHorizontal: 12,
    paddingVertical: 2,
  },
  footer: { paddingHorizontal: 24, paddingBottom: 32 },
});
