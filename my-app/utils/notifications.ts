import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { PlantType } from '../constants/character';
import { storage } from '../store/storage';
import { getLocalDateString } from './date';

export const MORNING_NOTIF_ID = 'rootmate-daily-am';
export const EVENING_NOTIF_ID = 'rootmate-daily-pm';

const PLANT_NOTIF: Record<PlantType, {
  morning: { title: string; body: string };
  evening: { title: string; body: string };
  // 씨앗 심음이 아직 확정 안 됐을 때(물주기 등 할 일이 없는 상태) 아침·저녁 알림 대신 쓰는 문구
  seedPrompt: { title: string; body: string };
  remind: (label: string) => { title: string; body: string };
}> = {
  basil: {
    morning: { title: '🌿 일어났어?', body: '오늘 까먹지 말고 나 챙겨줘~' },
    evening: { title: '🌿 아직이야?', body: '아직 안 한 거 알아. 괜찮아. 지금이라도 해 줘.' },
    seedPrompt: { title: '🌿 씨앗 심었어?', body: '심었으면 앱에서 알려줘. 그래야 같이 시작하지.' },
    remind: (label) => ({ title: `🌿 ${label}`, body: `아까 못 했다고 했잖아. 지금은?` }),
  },
  tomato: {
    morning: { title: '🍅 좋은 아침이야!', body: '오늘 나 관리해주는거 잊지 않았지? 같이 해보자~ (๑>ᴗ<๑)' },
    evening: { title: '🍅 아직이야?', body: '아직 못 했지? 빨리 와줘! ><' },
    seedPrompt: { title: '🍅 씨앗 심었어?', body: '심었으면 앱 열어서 알려줘! 얼른 같이 시작하자~' },
    remind: (label) => ({ title: `🍅 ${label} 잊은 거 아니지?`, body: `2시간 됐는데, 이제 할 수 있어?` }),
  },
  marigold: {
    morning: { title: '🌼 좋은 아침이에요!', body: '오늘 저 챙기는 거 잊지 말아줘요~' },
    evening: { title: '🌼 아직 안 했나요?', body: '아직 안 했어도 괜찮아요. 지금 해도 돼요.' },
    seedPrompt: { title: '🌼 씨앗 심었나요?', body: '심었으면 앱에서 알려주세요. 그때부터 함께할게요.' },
    remind: (label) => ({ title: `🌼 ${label}`, body: '아까 못 했다고 했죠. 지금은 어때요?' }),
  },

};

async function hasPermission(): Promise<boolean> {
  const { status } = await Notifications.getPermissionsAsync();
  return status === 'granted';
}

/**
 * 알림 권한 확인 — 허용돼 있으면 true, 아직 묻지 않았으면 허용 요청 창을 띄워 결과를 반환.
 * 이미 거부해서 다시 물을 수 없으면 false (호출한 쪽에서 설정 이동을 안내)
 */
export async function ensureNotificationPermission(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.status === 'granted') return true;
  if (!current.canAskAgain) return false;
  const { status } = await Notifications.requestPermissionsAsync();
  return status === 'granted';
}

async function ensureAndroidChannel(): Promise<void> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'RootMate',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#BAFE32',
      enableVibrate: true,
    });
  }
}

/** task 미완료 시 2시간 뒤 알림 예약 */
// 알림을 누르면 채팅으로 바로 이동하도록 data에 표시를 남긴다 (app/_layout.tsx에서 처리)
export const TASK_REMINDER_TYPE = 'task_reminder';

export async function scheduleTaskReminder(taskLabel: string, plantType: PlantType, taskId?: string): Promise<string | null> {
  if (!(await hasPermission())) return null;
  await ensureAndroidChannel();
  const msgs = PLANT_NOTIF[plantType] ?? PLANT_NOTIF.tomato;
  const { title, body } = msgs.remind(taskLabel);
  const notifId = await Notifications.scheduleNotificationAsync({
    content: { title, body, sound: true, data: { type: TASK_REMINDER_TYPE, taskId: taskId ?? null } },
    trigger: { type: 'timeInterval', seconds: 7200, repeats: false } as any,
  });
  if (taskId) await storage.setTaskReminderId(taskId, notifId);
  return notifId;
}

/** task를 끝냈을 때: 그 task의 2시간 뒤 알림이 아직 안 울렸으면 취소 */
export async function cancelTaskReminder(taskId: string): Promise<void> {
  const notifId = await storage.takeTaskReminderId(taskId);
  if (notifId) await Notifications.cancelScheduledNotificationAsync(notifId).catch(() => {});
}

/**
 * 일일 알림 갱신 — 앱 열릴 때마다 호출
 * - 아침(기본 오전 9시, 온보딩에서 설정): 없을 때만 recurring 등록 (매일 반복)
 * - 저녁(기본 오후 9시, 온보딩에서 설정): recurring 등록 후 완료 시 취소, 다음 날 앱 열 때 미완료면 재등록
 */
export async function refreshDailyNotifications(plantType: PlantType, todayDone: boolean, planted: boolean = true): Promise<void> {
  if (!(await hasPermission())) return;
  await ensureAndroidChannel();

  const msgs = PLANT_NOTIF[plantType] ?? PLANT_NOTIF.tomato;
  const times = await storage.getNotificationTimes();
  // 씨앗 심음이 아직 확정 안 됐으면 할 일이 없으니, 저녁도 "미완료" 취급해 계속 "심었어?"로 반복 알림
  const morningContent = planted ? msgs.morning : msgs.seedPrompt;
  const eveningContent = planted ? msgs.evening : msgs.seedPrompt;
  const eveningDone = planted && todayDone;

  // 알림 시간·확정 여부가 바뀌었으면 기존 예약을 지우고 다시 등록 (문구가 바뀌어야 하므로)
  const signature = `${times.morning}-${times.evening}-${times.morningEnabled ? 1 : 0}${times.eveningEnabled ? 1 : 0}-${planted ? 1 : 0}`;
  if ((await storage.getNotificationSignature()) !== signature) {
    await Notifications.cancelScheduledNotificationAsync(MORNING_NOTIF_ID).catch(() => {});
    await Notifications.cancelScheduledNotificationAsync(EVENING_NOTIF_ID).catch(() => {});
    await storage.setNotificationSignature(signature);
  }
  const all = await Notifications.getAllScheduledNotificationsAsync();

  // 아침: 아직 등록 안 된 경우에만 추가 (recurring이라 한 번만 설정)
  if (times.morningEnabled && !all.some(n => n.identifier === MORNING_NOTIF_ID)) {
    await Notifications.scheduleNotificationAsync({
      identifier: MORNING_NOTIF_ID,
      content: { title: morningContent.title, body: morningContent.body, sound: true },
      trigger: { type: 'calendar', repeats: true, hour: Math.floor(times.morning / 60), minute: times.morning % 60 } as any,
    });
  }

  // 저녁: 미완료 → recurring 유지(없으면 등록), 완료 → 취소
  const hasEvening = all.some(n => n.identifier === EVENING_NOTIF_ID);
  if (!times.eveningEnabled || eveningDone) {
    if (hasEvening) {
      await Notifications.cancelScheduledNotificationAsync(EVENING_NOTIF_ID).catch(() => {});
    }
  } else if (!hasEvening) {
    await Notifications.scheduleNotificationAsync({
      identifier: EVENING_NOTIF_ID,
      content: { title: eveningContent.title, body: eveningContent.body, sound: true },
      trigger: { type: 'calendar', repeats: true, hour: Math.floor(times.evening / 60), minute: times.evening % 60 } as any,
    });
  }
}

/** tasks 완료 시 오늘 저녁 알림 취소 */
export async function cancelEveningNotification(): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync(EVENING_NOTIF_ID).catch(() => {});
}

/** 설정에서 알림 시간·켜기/끄기를 바꾼 직후 호출 — 현재 식물·오늘 기록 상태로 예약을 다시 맞춤 */
export async function applyNotificationSettings(): Promise<void> {
  const plant = await storage.getPlantData();
  if (!plant?.id) return;
  const record = await storage.getDailyRecord(getLocalDateString());
  await refreshDailyNotifications(plant.id as PlantType, record !== null, !!plant.adoptedAt);
}
