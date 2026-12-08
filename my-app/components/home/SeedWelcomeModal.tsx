import React from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import { COLORS, FONTS, fs, lh, FONT_SIZE } from '../../constants';
import Button from '../common/Button';

interface Props {
  visible: boolean;
  onClose: () => void;
}

// 씨앗 심음을 확정하고 화분에 안착하는 모션이 끝난 뒤 한 번 보여 주는 안내 팝업
export default function SeedWelcomeModal({ visible, onClose }: Props) {
  if (!visible) return null;

  return (
    <Modal visible={visible} transparent animationType="fade">
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <Text style={styles.title}>이제 시작이에요!</Text>
          <Text style={styles.desc}>
            {'오늘부터 할 일 목록을 참고해\n식물을 돌봐주고,\nChat에서 오늘 이야기도 들려주세요.'}
          </Text>
          <Button label="알겠어!" onPress={onClose} />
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
});
