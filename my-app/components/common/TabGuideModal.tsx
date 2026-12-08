import React from 'react';
import { Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { COLORS, FONTS, fs, FONT_SIZE } from '../../constants';
import { HomeIcon, RecordIcon, CollectionIcon, ChatIcon } from './Icons';
import Button from './Button';

const ITEMS: {
  key: string;
  label: string;
  desc: string;
  Icon: React.ComponentType<{ color: string; size?: number }>;
}[] = [
  { key: 'home',       label: 'Home',       desc: '내 식물과 오늘 할 일을 확인해요.',       Icon: HomeIcon },
  { key: 'calendar',   label: 'Record',     desc: '지난 기록을 날짜별로 돌아봐요.',         Icon: RecordIcon },
  { key: 'collection', label: 'Collection', desc: '식물 정보와 성장 과정을 살펴봐요.',       Icon: CollectionIcon },
  { key: 'chat',       label: 'Chat',       desc: '식물과 대화하며 하루를 기록해요.',        Icon: ChatIcon },
];

interface Props {
  visible: boolean;
  onClose: () => void;
}

/** 하단 탭 4개를 간단히 소개하는 팝업 — 온보딩 직후 1회 노출, 설정의 도움말에서도 재사용 */
export default function TabGuideModal({ visible, onClose }: Props) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.header}>
            <Text style={styles.title}>메뉴 안내</Text>
            <TouchableOpacity onPress={onClose} hitSlop={14}>
              <Svg width={14} height={14} viewBox="0 0 14 14" fill="none">
                <Path d="M2 2L12 12M12 2L2 12" stroke={COLORS.pine} strokeWidth={2} strokeLinecap="round" />
              </Svg>
            </TouchableOpacity>
          </View>

          <View style={styles.body}>
            {ITEMS.map(({ key, label, desc, Icon }, i) => (
              <React.Fragment key={key}>
                {i > 0 && <View style={styles.divider} />}
                <View style={styles.row}>
                  <View style={styles.rowLeft}>
                    <Icon color={COLORS.tabInactive} size={16} />
                    <Text style={styles.rowLabel}>{label}</Text>
                  </View>
                  <Text style={styles.rowDesc}>{desc}</Text>
                </View>
              </React.Fragment>
            ))}
          </View>

          <View style={styles.footer}>
            <Button label="확인" onPress={onClose} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  card: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: COLORS.bg,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: COLORS.borderDark,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    height: 56,
    backgroundColor: COLORS.headerBg,
    borderBottomWidth: 2,
    borderBottomColor: COLORS.line,
  },
  title: { fontFamily: FONTS.bold, fontSize: fs(FONT_SIZE.title), lineHeight: fs(26), color: COLORS.outline },
  body: { padding: 20 },
  divider: { height: 1, backgroundColor: 'rgba(127,127,127,0.2)', marginVertical: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  rowLeft: { width: 72, alignItems: 'center', gap: 4 },
  rowLabel: {
    fontFamily: FONTS.bold,
    fontSize: fs(FONT_SIZE.caption),
    lineHeight: fs(14),
    color: COLORS.tabInactive,
  },
  rowDesc: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: fs(FONT_SIZE.body),
    lineHeight: fs(19),
    color: COLORS.textSecondary,
  },
  footer: { paddingHorizontal: 20, paddingBottom: 20, paddingTop: 4 },
});
