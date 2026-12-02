import React, { useEffect } from 'react';
import { View } from 'react-native';
import { Stack, router } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFonts } from 'expo-font';
import { COLORS } from '../constants';
import * as Notifications from 'expo-notifications';
import { TASK_REMINDER_TYPE } from '../utils/notifications';

const LAST_HANDLED_NOTIF_KEY = '@plant/last_handled_notif';   // 같은 알림 누름을 앱을 다시 켤 때 또 처리하지 않으려고 보관

// 앱이 포그라운드 상태일 때도 알림 표시
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    'SUITE-Regular':   require('../assets/fonts/SUITE-Regular.ttf'),
    'SUITE-Medium':    require('../assets/fonts/SUITE-Medium.ttf'),
    'SUITE-Bold':      require('../assets/fonts/SUITE-Bold.ttf'),
    'SUITE-Heavy':     require('../assets/fonts/SUITE-Heavy.ttf'),
  });

  // '2시간 뒤에 알려줘' 알림을 누르면 채팅으로 바로 이동 (앱이 켜져 있을 때·백그라운드일 때·꺼진 상태에서 눌렀을 때 모두)
  useEffect(() => {
    if (!fontsLoaded) return;
    const handle = async (response: Notifications.NotificationResponse | null) => {
      if (!response) return;
      const request = response.notification.request;
      if (request.content.data?.type !== TASK_REMINDER_TYPE) return;
      try {
        if ((await AsyncStorage.getItem(LAST_HANDLED_NOTIF_KEY)) === request.identifier) return;
        await AsyncStorage.setItem(LAST_HANDLED_NOTIF_KEY, request.identifier);
      } catch { /* 보관 실패해도 이동은 함 */ }
      router.navigate('/chat' as any);   // 이미 채팅이 열려 있으면 새로 쌓지 않고 그 화면으로
    };
    Notifications.getLastNotificationResponseAsync().then(handle).catch(() => {});
    const sub = Notifications.addNotificationResponseReceivedListener(r => { handle(r); });
    return () => sub.remove();
  }, [fontsLoaded]);

  if (!fontsLoaded) {
    return <View style={{ flex: 1, backgroundColor: COLORS.bg }} />;
  }

  // gestureEnabled: false — 모든 화면 전환은 하단 탭바·헤더의 뒤로가기 버튼으로만 이루어짐(router.replace/back).
  // iOS 기본 '화면 가장자리를 오른쪽으로 쓸어 뒤로가기' 제스처를 켜 두면, 도감 탭처럼 화면 자체에
  // 좌우로 쓸어 넘기는 기능이 있는 화면에서 그 동작을 가로채 엉뚱하게 홈으로 돌아가는 문제가 있었음
  return <Stack screenOptions={{ headerShown: false, animation: 'none', gestureEnabled: false }} />;
}
