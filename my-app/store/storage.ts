import AsyncStorage from '@react-native-async-storage/async-storage';
import { PlantData } from '../constants/plants';
import { getLocalDateString } from '../utils/date';

export interface DailyRecord {
  date: string;            // 'YYYY-MM-DD'
  waterDone: boolean;
  completedTaskIds?: string[];  // 오늘 완료한 task id 목록
  pendingTaskIds?: string[];    // '2시간 뒤에 알려줘'로 미뤄 오늘 아직 못 끝낸 task id (다시 들어오면 채팅 입력창 위에 뜸. 끝내면 제거)
  altTaskIds?: string[];        // '흙이 촉촉해' 등 오늘은 안 해도 된다고 답한 task id 목록 (완료에는 포함되지 않음)
  recordDone: boolean;     // 사진 기록 완료
  question: string;        // 오늘 노출된 질문 텍스트
  answer: string;          // 유저 답변 (빈 문자열이면 건너뜀)
  answerImageUri?: string; // 이미지로 답변한 경우
  skippedQuestion: boolean;
  plantPhotoUri?: string;  // 오늘 찍은 식물 사진 (AI 생성용)
  aiReply?: string;        // AI가 생성한 답변 텍스트
  conversationSummary?: string; // 오늘 대화 전체 요약
}

export interface MemorySummary {
  date: string;
  summary: string;
}

export const KEYS = {
  ONBOARDING_COMPLETE: '@plant/onboarding_complete',
  ONBOARDING_STEP:     '@plant/onboarding_step',
  USER_NICKNAME:       '@plant/user_nickname',
  PLANT_DATA:          '@plant/plant_data',
  TOTAL_SEEDS:         '@plant/total_seeds',
  STREAK_COUNT:        '@plant/streak_count',
  LAST_RECORD_DATE:    '@plant/last_record_date',
  FIRST_RECORD_DATE:   '@plant/first_record_date',
  QUESTION_INDEX:      '@plant/question_index',
  DEEP_Q_INDEX:        '@plant/deep_q_index',
  DAILY_RECORD:        (date: string) => `@plant/record_${date}`,
  DAY_LOOK:            (date: string) => `@plant/day_look_${date}`,   // { plantType, expression } — 그날 마지막으로 보인 식물·표정 (Record 팝업용)
  MEMORY_SUMMARY:      (date: string) => `@rootmate/memory_summary_${date}`,
  MEMORY_ENABLED:      '@rootmate/memory_enabled',
  PLANT_PHOTOS:        (date: string) => `@plant/photos_${date}`,
  CHAT_DRAFT:          (date: string) => `@plant/chat_draft_${date}`,
  CHAT_LOG:            (date: string) => `@plant/chat_log_${date}`,   // 대화를 마친 뒤에도 남은 task가 있을 때 그날 대화 전체(말풍선)를 보관
  TASK_REMINDERS:      '@plant/task_reminders',                        // { taskId: 예약된 2시간 뒤 알림 id } — task를 끝내면 알림을 취소하려고 보관
  GROWTH_STATE:           '@rootmate/growth_state',
  GENERATED_PLANT_URI:    '@plant/generated_plant_uri',
  GENERATED_FACE_POS:     '@plant/generated_face_pos',
  LAST_STREAK_SHOWN_DATE: '@plant/last_streak_shown_date',
  NOTIFICATION_TIMES:     '@plant/notification_times',
  NOTIFICATION_SIG:       '@plant/notification_signature',
  GROWN_PLANTS:           '@plant/grown_plants',
  GROWN_SINCE:            '@plant/grown_since',
  GENERATED_PLANT_HISTORY: '@plant/generated_plant_history',   // [{ date, uri, facePos }] — 사진으로 만든 캐릭터를 만든 날짜별 기록 (Record 팝업에서 그날의 캐릭터를 보여주는 데 사용)
  DEFERRED_TASKS:         '@plant/deferred_tasks',   // { 'YYYY-MM-DD': taskId[] } — 못 해서 다음 날로 넘긴 task
  SEED_PROMPT_DISMISSED_DATE: '@plant/seed_prompt_dismissed_date',   // 'YYYY-MM-DD' — 오늘 "씨앗 심었나요?" 팝업을 넘긴 날 (하루에 한 번만 자동으로 뜨게 함)
  SEED_PROMPT_JUMP_TO_DATE:   '@plant/seed_prompt_jump_to_date',     // 채팅에서 '지금 심기'를 누르면 true로 저장, 홈에서 한 번 읽고 바로 지움(소모성 플래그)
  TAB_GUIDE_SHOWN:            '@plant/tab_guide_shown',              // 하단 탭 안내 팝업을 한 번 봤는지 (온보딩 직후 1회만 자동으로 띄움)
};

/** 알림 시간 (자정부터의 분). 기본: 아침 오전 9시, 저녁 오후 9시 */
export interface NotificationTimes {
  morning: number;
  evening: number;
  morningEnabled: boolean;
  eveningEnabled: boolean;
}
export const DEFAULT_NOTIFICATION_TIMES: NotificationTimes = {
  morning: 9 * 60, evening: 21 * 60, morningEnabled: true, eveningEnabled: true,
};

export const storage = {
  // 온보딩
  async isOnboardingComplete(): Promise<boolean> {
    const val = await AsyncStorage.getItem(KEYS.ONBOARDING_COMPLETE);
    return val === 'true';
  },
  async completeOnboarding(): Promise<void> {
    await AsyncStorage.setItem(KEYS.ONBOARDING_COMPLETE, 'true');
  },
  async saveOnboardingStep(step: number): Promise<void> {
    await AsyncStorage.setItem(KEYS.ONBOARDING_STEP, String(step));
  },
  async getOnboardingStep(): Promise<number | null> {
    const val = await AsyncStorage.getItem(KEYS.ONBOARDING_STEP);
    return val ? parseInt(val, 10) : null;
  },
  async isTabGuideShown(): Promise<boolean> {
    return (await AsyncStorage.getItem(KEYS.TAB_GUIDE_SHOWN)) === 'true';
  },
  async markTabGuideShown(): Promise<void> {
    await AsyncStorage.setItem(KEYS.TAB_GUIDE_SHOWN, 'true');
  },

  // 유저
  async saveNickname(nickname: string): Promise<void> {
    await AsyncStorage.setItem(KEYS.USER_NICKNAME, nickname);
  },
  async getNickname(): Promise<string | null> {
    return AsyncStorage.getItem(KEYS.USER_NICKNAME);
  },

  // 식물
  async savePlantData(data: PlantData): Promise<void> {
    await AsyncStorage.setItem(KEYS.PLANT_DATA, JSON.stringify(data));
    // 도감 컬러 표시용: 키운 적 있는 식물 종류 누적. adoptedAt(씨앗 심음 확정)이 없으면 아직 '키운 적
    // 없음' 상태이므로, 선택만 하고 심지 않은 식물이 도감에서 잠금 해제로 보이지 않게 함께 체크
    if (data.id && data.adoptedAt) {
      const grown = await storage.getGrownPlants();
      if (!grown.includes(data.id)) {
        await AsyncStorage.setItem(KEYS.GROWN_PLANTS, JSON.stringify([...grown, data.id]));
      }
      // 도감에 표시할 '키우기 시작한 날' (식물별 처음 키운 날, 한 번만 기록)
      const since = await storage.getGrownSince();
      if (!since[data.id]) {
        await AsyncStorage.setItem(KEYS.GROWN_SINCE, JSON.stringify({ ...since, [data.id]: data.adoptedAt }));
      }
    }
  },
  /** 식물별 키우기 시작한 날(ISO). 기록이 없는 현재 식물은 입양일로 채움 */
  async getGrownSince(): Promise<Record<string, string>> {
    try {
      const raw = await AsyncStorage.getItem(KEYS.GROWN_SINCE);
      const map: Record<string, string> = raw ? JSON.parse(raw) : {};
      const current = await storage.getPlantData();
      if (current?.id && !map[current.id] && current.adoptedAt) map[current.id] = current.adoptedAt;
      return map;
    } catch {
      return {};
    }
  },
  /** 키운 적 있는 식물 id 목록 (지금 키우는 식물은 씨앗 심음이 확정된 경우만 포함) */
  async getGrownPlants(): Promise<string[]> {
    try {
      const raw = await AsyncStorage.getItem(KEYS.GROWN_PLANTS);
      const list: string[] = raw ? JSON.parse(raw) : [];
      const current = await storage.getPlantData();
      return current?.id && current.adoptedAt && !list.includes(current.id) ? [...list, current.id] : list;
    } catch {
      return [];
    }
  },
  async getPlantData(): Promise<PlantData | null> {
    const raw = await AsyncStorage.getItem(KEYS.PLANT_DATA);
    return raw ? (JSON.parse(raw) as PlantData) : null;
  },
  async updatePlantData(partial: Partial<PlantData>): Promise<void> {
    const current = await storage.getPlantData();
    if (!current) return;
    await storage.savePlantData({ ...current, ...partial });
  },

  // 씨앗 심음 확정 (홈 "씨앗 심었나요?" 팝업에서 날짜를 고르면 호출)
  async confirmPlanted(dateIso: string): Promise<void> {
    await storage.updatePlantData({ adoptedAt: dateIso });
  },
  async getSeedPromptDismissedDate(): Promise<string | null> {
    return AsyncStorage.getItem(KEYS.SEED_PROMPT_DISMISSED_DATE);
  },
  async setSeedPromptDismissedDate(date: string): Promise<void> {
    await AsyncStorage.setItem(KEYS.SEED_PROMPT_DISMISSED_DATE, date);
  },
  // 채팅에서 '지금 심기'를 누르고 홈으로 돌아갈 때 세움 → 홈에서 한 번 읽어 날짜 선택 단계를 바로 열고 지움
  async setSeedPromptJumpToDate(value: boolean): Promise<void> {
    await AsyncStorage.setItem(KEYS.SEED_PROMPT_JUMP_TO_DATE, value ? '1' : '0');
  },
  async takeSeedPromptJumpToDate(): Promise<boolean> {
    const val = await AsyncStorage.getItem(KEYS.SEED_PROMPT_JUMP_TO_DATE);
    if (val === '1') await AsyncStorage.removeItem(KEYS.SEED_PROMPT_JUMP_TO_DATE);
    return val === '1';
  },

  // 씨앗
  async getTotalSeeds(): Promise<number> {
    const val = await AsyncStorage.getItem(KEYS.TOTAL_SEEDS);
    return val ? parseInt(val, 10) : 0;
  },
  async addSeeds(count: number): Promise<void> {
    const current = await storage.getTotalSeeds();
    await AsyncStorage.setItem(KEYS.TOTAL_SEEDS, String(current + count));
  },

  // 연속 기록
  async getStreakCount(): Promise<number> {
    const val = await AsyncStorage.getItem(KEYS.STREAK_COUNT);
    return val ? parseInt(val, 10) : 0;
  },
  async setStreakCount(count: number): Promise<void> {
    await AsyncStorage.setItem(KEYS.STREAK_COUNT, String(count));
  },
  async getLastRecordDate(): Promise<string | null> {
    return AsyncStorage.getItem(KEYS.LAST_RECORD_DATE);
  },
  async setLastRecordDate(date: string): Promise<void> {
    await AsyncStorage.setItem(KEYS.LAST_RECORD_DATE, date);
  },
  async getFirstRecordDate(): Promise<string | null> {
    return AsyncStorage.getItem(KEYS.FIRST_RECORD_DATE);
  },
  async setFirstRecordDateIfEmpty(date: string): Promise<void> {
    const existing = await AsyncStorage.getItem(KEYS.FIRST_RECORD_DATE);
    if (!existing) await AsyncStorage.setItem(KEYS.FIRST_RECORD_DATE, date);
  },

  // 일일 기록
  async saveDailyRecord(record: DailyRecord): Promise<void> {
    await AsyncStorage.setItem(KEYS.DAILY_RECORD(record.date), JSON.stringify(record));
  },
  async getDailyRecord(date: string): Promise<DailyRecord | null> {
    const raw = await AsyncStorage.getItem(KEYS.DAILY_RECORD(date));
    return raw ? (JSON.parse(raw) as DailyRecord) : null;
  },
  /** 그날 마지막으로 보인 식물 종류와 기본 표정. 오늘 날짜로만 갱신하고, 지난 날짜는 더 바꾸지 않는다. 기록(DailyRecord) 유무와는 별개로 저장 */
  async saveDayLook(date: string, look: { plantType: string; expression: string }): Promise<void> {
    await AsyncStorage.setItem(KEYS.DAY_LOOK(date), JSON.stringify(look));
  },
  async getDayLook(date: string): Promise<{ plantType: string; expression: string } | null> {
    const raw = await AsyncStorage.getItem(KEYS.DAY_LOOK(date));
    return raw ? JSON.parse(raw) : null;
  },
  async isRecordDoneForDate(date: string): Promise<boolean> {
    const raw = await AsyncStorage.getItem(KEYS.DAILY_RECORD(date));
    return raw !== null;
  },
  async saveMemorySummary(summary: MemorySummary): Promise<void> {
    await AsyncStorage.setItem(KEYS.MEMORY_SUMMARY(summary.date), JSON.stringify(summary));
  },
  async removeMemorySummary(date: string): Promise<void> {
    await AsyncStorage.removeItem(KEYS.MEMORY_SUMMARY(date));
  },
  async getRecentMemorySummaries(limit = 7): Promise<MemorySummary[]> {
    if (!(await storage.isMemoryEnabled())) return [];
    const keys = (await AsyncStorage.getAllKeys())
      .filter(key => key.startsWith('@rootmate/memory_summary_'))
      .sort()
      .reverse()
      .slice(0, limit);
    const values = await AsyncStorage.multiGet(keys);
    return values
      .map(([, raw]) => raw ? JSON.parse(raw) as MemorySummary : null)
      .filter((item): item is MemorySummary => item !== null);
  },
  async getAllMemorySummaries(): Promise<MemorySummary[]> {
    if (!(await storage.isMemoryEnabled())) return [];
    const keys = (await AsyncStorage.getAllKeys())
      .filter(key => key.startsWith('@rootmate/memory_summary_'))
      .sort()
      .reverse();
    const values = await AsyncStorage.multiGet(keys);
    return values
      .map(([, raw]) => raw ? JSON.parse(raw) as MemorySummary : null)
      .filter((item): item is MemorySummary => item !== null);
  },
  async isMemoryEnabled(): Promise<boolean> {
    const value = await AsyncStorage.getItem(KEYS.MEMORY_ENABLED);
    return value !== 'false';
  },
  async setMemoryEnabled(enabled: boolean): Promise<void> {
    await AsyncStorage.setItem(KEYS.MEMORY_ENABLED, String(enabled));
    if (!enabled) {
      const keys = (await AsyncStorage.getAllKeys()).filter(key => key.startsWith('@rootmate/memory_summary_'));
      if (keys.length > 0) await AsyncStorage.multiRemove(keys);
    }
  },
  async getRecordedDaysForMonth(year: number, month: number): Promise<number[]> {
    const allKeys = await AsyncStorage.getAllKeys();
    const monthStr = `${year}-${String(month + 1).padStart(2, '0')}`;
    const days = new Set<number>();
    for (const key of allKeys) {
      for (const prefix of ['@plant/record_', '@plant/photos_']) {
        if (!key.startsWith(prefix)) continue;
        const dateStr = key.replace(prefix, '');
        if (dateStr.startsWith(monthStr)) {
          const day = parseInt(dateStr.split('-')[2], 10);
          if (!isNaN(day)) days.add(day);
        }
      }
    }
    return [...days].sort((a, b) => a - b);
  },

  // 식물 사진 (AI 생성용, 날짜별)
  async savePlantPhoto(date: string, uri: string): Promise<void> {
    const existing = await storage.getPlantPhotos(date);
    existing.push(uri);
    await AsyncStorage.setItem(KEYS.PLANT_PHOTOS(date), JSON.stringify(existing));
  },
  async getPlantPhotos(date: string): Promise<string[]> {
    const raw = await AsyncStorage.getItem(KEYS.PLANT_PHOTOS(date));
    return raw ? JSON.parse(raw) : [];
  },
  async getDatesWithPhotos(year: number, month: number): Promise<number[]> {
    const allKeys = await AsyncStorage.getAllKeys();
    const prefix  = '@plant/photos_';
    const monthStr = `${year}-${String(month + 1).padStart(2, '0')}`;
    return allKeys
      .filter(k => k.startsWith(prefix) && k.replace(prefix, '').startsWith(monthStr))
      .map(k => parseInt(k.replace(prefix, '').split('-')[2], 10))
      .filter(d => !isNaN(d));
  },

  // 채팅 draft (미완료 세션 복원용)
  async saveChatDraft(date: string, draft: object): Promise<void> {
    await AsyncStorage.setItem(KEYS.CHAT_DRAFT(date), JSON.stringify(draft));
  },
  async getChatDraft(date: string): Promise<any | null> {
    const raw = await AsyncStorage.getItem(KEYS.CHAT_DRAFT(date));
    return raw ? JSON.parse(raw) : null;
  },
  async clearChatDraft(date: string): Promise<void> {
    await AsyncStorage.removeItem(KEYS.CHAT_DRAFT(date));
  },

  // 대화를 마친 뒤 task가 남았을 때 대화 전체를 보관 (다시 들어오면 이어서 보여줌)
  async saveChatLog(date: string, messages: object[]): Promise<void> {
    await AsyncStorage.setItem(KEYS.CHAT_LOG(date), JSON.stringify(messages));
  },
  async getChatLog(date: string): Promise<any[] | null> {
    const raw = await AsyncStorage.getItem(KEYS.CHAT_LOG(date));
    return raw ? JSON.parse(raw) : null;
  },

  // '2시간 뒤에 알려줘'로 예약한 알림 id (task를 끝내면 취소)
  async setTaskReminderId(taskId: string, notifId: string): Promise<void> {
    try {
      const raw = await AsyncStorage.getItem(KEYS.TASK_REMINDERS);
      const all: Record<string, string> = raw ? JSON.parse(raw) : {};
      all[taskId] = notifId;
      await AsyncStorage.setItem(KEYS.TASK_REMINDERS, JSON.stringify(all));
    } catch { /* 보관 실패해도 대화는 계속 */ }
  },
  async takeTaskReminderId(taskId: string): Promise<string | null> {
    try {
      const raw = await AsyncStorage.getItem(KEYS.TASK_REMINDERS);
      const all: Record<string, string> = raw ? JSON.parse(raw) : {};
      const id = all[taskId] ?? null;
      if (id) { delete all[taskId]; await AsyncStorage.setItem(KEYS.TASK_REMINDERS, JSON.stringify(all)); }
      return id;
    } catch { return null; }
  },

  // 다음 날로 넘겼다가(deferTask) 오늘 끝낸 task는 다음 날 목록에서 뺀다
  async undeferTask(date: string, taskId: string): Promise<void> {
    try {
      const raw = await AsyncStorage.getItem(KEYS.DEFERRED_TASKS);
      const all: Record<string, string[]> = raw ? JSON.parse(raw) : {};
      if (!all[date]) return;
      all[date] = all[date].filter(id => id !== taskId);
      if (all[date].length === 0) delete all[date];
      await AsyncStorage.setItem(KEYS.DEFERRED_TASKS, JSON.stringify(all));
    } catch { /* ignore */ }
  },

  // '오늘은 못할 것 같아'로 다음 날로 넘긴 task — 넘긴 날(date)의 task 목록에 같이 뜸
  async deferTask(date: string, taskId: string): Promise<void> {
    try {
      const raw = await AsyncStorage.getItem(KEYS.DEFERRED_TASKS);
      const all: Record<string, string[]> = raw ? JSON.parse(raw) : {};
      // 지난 날짜는 정리 (date 이전 키 삭제)
      Object.keys(all).forEach(k => { if (k < date) delete all[k]; });
      all[date] = Array.from(new Set([...(all[date] ?? []), taskId]));
      await AsyncStorage.setItem(KEYS.DEFERRED_TASKS, JSON.stringify(all));
    } catch { /* 저장 실패해도 대화는 계속 */ }
  },
  async getDeferredTasks(date: string): Promise<string[]> {
    try {
      const raw = await AsyncStorage.getItem(KEYS.DEFERRED_TASKS);
      const all: Record<string, string[]> = raw ? JSON.parse(raw) : {};
      return all[date] ?? [];
    } catch {
      return [];
    }
  },

  // AI 생성 식물 이미지 (세션 간 유지)
  /** date: 이 캐릭터를 만든 날(YYYY-MM-DD). 현재 캐릭터로 저장하면서, 날짜별 기록(history)에도 남겨 과거 기록에서 그날의 캐릭터를 볼 수 있게 한다 */
  async saveGeneratedPlant(uri: string, facePos: { x: number; y: number; pot_width: number }, date: string): Promise<void> {
    const history = await storage.getGeneratedPlantHistory();
    // 같은 날 다시 만들면 그날 기록을 새 캐릭터로 교체
    const next = [...history.filter(h => h.date !== date), { date, uri, facePos }].sort((a, b) => a.date.localeCompare(b.date));
    await Promise.all([
      AsyncStorage.setItem(KEYS.GENERATED_PLANT_URI, uri),
      AsyncStorage.setItem(KEYS.GENERATED_FACE_POS, JSON.stringify(facePos)),
      AsyncStorage.setItem(KEYS.GENERATED_PLANT_HISTORY, JSON.stringify(next)),
    ]);
  },
  async getGeneratedPlantHistory(): Promise<{ date: string; uri: string; facePos: { x: number; y: number; pot_width: number } }[]> {
    try {
      const raw = await AsyncStorage.getItem(KEYS.GENERATED_PLANT_HISTORY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  },
  /**
   * 해당 날짜에 보이던 사진 캐릭터: 그 날짜까지 만든 캐릭터 중 가장 최근 것.
   * 그날까지 만든 캐릭터가 없으면 null (기본 캐릭터를 보여줌).
   * 날짜 기록이 없던 시절에 만든 캐릭터(기록 없이 현재 캐릭터만 있는 경우)는 날짜를 알 수 없어 모든 날짜에 그대로 보여준다.
   */
  async getGeneratedPlantForDate(date: string): Promise<{ uri: string; facePos: { x: number; y: number; pot_width: number } } | null> {
    const history = await storage.getGeneratedPlantHistory();
    if (history.length === 0) return storage.getGeneratedPlant();
    const entry = [...history].reverse().find(h => h.date <= date);
    return entry ? { uri: entry.uri, facePos: entry.facePos } : null;
  },
  async getGeneratedPlant(): Promise<{ uri: string; facePos: { x: number; y: number; pot_width: number } } | null> {
    const [uri, posRaw] = await Promise.all([
      AsyncStorage.getItem(KEYS.GENERATED_PLANT_URI),
      AsyncStorage.getItem(KEYS.GENERATED_FACE_POS),
    ]);
    if (!uri) return null;
    const facePos = posRaw ? JSON.parse(posRaw) : { x: 50, y: 72, pot_width: 60 };
    return { uri, facePos };
  },
  async clearGeneratedPlant(): Promise<void> {
    await Promise.all([
      AsyncStorage.removeItem(KEYS.GENERATED_PLANT_URI),
      AsyncStorage.removeItem(KEYS.GENERATED_FACE_POS),
    ]);
  },

  // 알림 시간 (아침·저녁)
  async getNotificationTimes(): Promise<NotificationTimes> {
    try {
      const raw = await AsyncStorage.getItem(KEYS.NOTIFICATION_TIMES);
      if (!raw) return DEFAULT_NOTIFICATION_TIMES;
      const t = JSON.parse(raw);
      return {
        morning: typeof t.morning === 'number' ? t.morning : DEFAULT_NOTIFICATION_TIMES.morning,
        evening: typeof t.evening === 'number' ? t.evening : DEFAULT_NOTIFICATION_TIMES.evening,
        morningEnabled: t.morningEnabled !== false,
        eveningEnabled: t.eveningEnabled !== false,
      };
    } catch {
      return DEFAULT_NOTIFICATION_TIMES;
    }
  },
  async setNotificationTimes(times: NotificationTimes): Promise<void> {
    await AsyncStorage.setItem(KEYS.NOTIFICATION_TIMES, JSON.stringify(times));
  },
  async getNotificationSignature(): Promise<string | null> {
    return AsyncStorage.getItem(KEYS.NOTIFICATION_SIG);
  },
  async setNotificationSignature(sig: string): Promise<void> {
    await AsyncStorage.setItem(KEYS.NOTIFICATION_SIG, sig);
  },

  // streak 화면 노출 일자
  async getLastStreakShownDate(): Promise<string | null> {
    return AsyncStorage.getItem(KEYS.LAST_STREAK_SHOWN_DATE);
  },
  async setLastStreakShownDate(date: string): Promise<void> {
    await AsyncStorage.setItem(KEYS.LAST_STREAK_SHOWN_DATE, date);
  },

  // 개발용 리셋
  async clearTodayRecord(): Promise<void> {
    const today = getLocalDateString();
    await AsyncStorage.removeItem(KEYS.DAILY_RECORD(today));
    await AsyncStorage.removeItem(KEYS.CHAT_LOG(today));
    // 개발자 메뉴 초기화 후 다시 완료하면 연속 관리 화면이 다시 뜨도록 함
    await AsyncStorage.removeItem(KEYS.LAST_STREAK_SHOWN_DATE);
  },
  async resetAll(): Promise<void> {
    await AsyncStorage.clear();
  },

  // 질문 인덱스
  async getQuestionIndex(): Promise<number> {
    const val = await AsyncStorage.getItem(KEYS.QUESTION_INDEX);
    return val ? parseInt(val, 10) : 0;
  },
  async incrementQuestionIndex(): Promise<void> {
    const current = await storage.getQuestionIndex();
    await AsyncStorage.setItem(KEYS.QUESTION_INDEX, String(current + 1));
  },
  async decrementQuestionIndex(): Promise<void> {
    const current = await storage.getQuestionIndex();
    if (current > 0) await AsyncStorage.setItem(KEYS.QUESTION_INDEX, String(current - 1));
  },
  async getDeepQuestionIndex(): Promise<number> {
    const val = await AsyncStorage.getItem(KEYS.DEEP_Q_INDEX);
    return val ? parseInt(val, 10) : 0;
  },
  async incrementDeepQuestionIndex(): Promise<void> {
    const current = await storage.getDeepQuestionIndex();
    await AsyncStorage.setItem(KEYS.DEEP_Q_INDEX, String(current + 1));
  },
};
