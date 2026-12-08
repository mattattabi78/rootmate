import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Image, StyleSheet, View } from 'react-native';
import { FaceLayers } from './BlinkingFace';
import {
  PlantType,
  GrowthStage,
  Expression,
  EyeState,
  POT_IMAGE,
  getPlantImage,
  getFaceSet,
} from '../../constants/character';

interface Props {
  plantType: PlantType;
  stage: GrowthStage;
  expression?: Expression;
  size?: 'small' | 'medium' | 'large';
  /** 캔버스 가로폭(px) 직접 지정 — 지정하면 size 프리셋보다 우선. 세로는 비율로 자동 계산 */
  width?: number;
  showVase?: boolean;
  /** 눈 깜빡임 켜기 (홈 화면에서만 사용, 기본 꺼짐) */
  animated?: boolean;
  /** 얼굴 위에 겹쳐 그릴 효과 이미지 한 장 (하트·음표·물방울, 846×1254 레이어 캔버스 기준) */
  effect?: any;
  /** 눈 모양을 직접 지정 (터치 반응에서 윙크 등을 재생할 때) */
  eye?: EyeState;
  /** 식물(성장 단계) 레이어만 위로 띄움(px, 음수) — 씨앗을 아직 안 심었을 때 화분 위에 살짝 떠 보이게.
   *  씨앗 심음을 확정한 순간의 "화분에 안착하는" 모션에 쓰려면 Animated.Value로도 넘길 수 있음 */
  plantOffsetY?: number | Animated.Value;
  /** 식물 레이어를 plantOffsetY 기준으로 위아래로 천천히 둥둥 띄움 (씨앗 심기 전 상태에서 사용) */
  floatPlant?: boolean;
}

// 화분·식물·표정 이미지는 모두 같은 846×1254 캔버스에 위치가 맞춰진 레이어다.
// 따라서 같은 크기로 겹쳐 그리면 Figma의 합성 캐릭터(예: 230×340)와 동일하게 보인다.
export const CHARACTER_RATIO = 1254 / 846;

const SIZE_WIDTH: Record<'small' | 'medium' | 'large', number> = {
  small:  100,   // 100 × 148
  medium: 150,   // 150 × 222
  large:  230,   // 230 × 340 (홈 화면 Figma 기준)
};

export default function PlantCharacter({
  plantType,
  stage,
  expression = 'default',
  size = 'medium',
  width,
  showVase = true,
  animated = false,
  effect,
  eye,
  plantOffsetY = 0,
  floatPlant = false,
}: Props) {
  const w = width ?? SIZE_WIDTH[size];
  const h = w * CHARACTER_RATIO;

  const layer = { width: w, height: h };

  // 씨앗 심기 전: plantOffsetY로 띄운 위치를 기준으로 위아래 6px를 천천히 오가며 둥둥 떠 있는 느낌을 줌
  const floatAnim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!floatPlant) { floatAnim.setValue(0); return; }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(floatAnim, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(floatAnim, { toValue: 0, duration: 1400, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [floatPlant, floatAnim]);

  const plantTranslateY = floatPlant
    ? Animated.add(plantOffsetY, floatAnim.interpolate({ inputRange: [0, 1], outputRange: [0, -6] }))
    : plantOffsetY;

  return (
    <View style={{ width: w, height: h }}>
      {/* 레이어 1: 화분 */}
      {showVase && (
        <Image source={POT_IMAGE} style={[styles.abs, layer]} resizeMode="contain" />
      )}
      {/* 레이어 2: 식물 (성장 단계) */}
      <Animated.Image
        source={getPlantImage(plantType, stage)}
        style={[styles.abs, layer, (plantOffsetY !== 0 || floatPlant) && { transform: [{ translateY: plantTranslateY }] }]}
        resizeMode="contain"
      />
      {/* 레이어 3: 얼굴 (화분 위에 그려진 v2 얼굴, 눈이 깜빡이고(표정에 따라 눈물이 흐름). 화분 캔버스와 위치가 맞춰져 있어 변형 없이 겹침) */}
      {showVase && (
        <FaceLayers face={getFaceSet(plantType, expression)} style={[styles.abs, layer]} animated={animated} eye={eye} />
      )}
      {/* 레이어 4: 효과 (하트·음표·물방울) */}
      {effect != null && <Image source={effect} style={[styles.abs, layer]} resizeMode="contain" />}
    </View>
  );
}

const styles = StyleSheet.create({
  abs: { position: 'absolute', top: 0, left: 0 },
});
