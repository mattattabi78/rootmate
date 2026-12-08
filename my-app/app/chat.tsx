import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { COLORS, FONTS, fs, lh, BTN_H, BTN_FONT, INPUT_H, INPUT_FONT, INPUT_LH, FONT_SIZE } from '../constants';
import { PlantType, Expression, isPlantType } from '../constants/character';
import FaceOverlay, { getGeneratedFaceOverlayStyle } from '../components/common/BlinkingFace';
import PlantCharacter from '../components/common/PlantCharacter';
import { getTodayQuestion, getLongBreakQuestion } from '../services/api/questionPool';
import { usePlantExpression } from '../hooks/usePlantExpression';
import {
  getOrInitGrowthState,
  recordTaskCompletion, getTodayCompletedTaskIds,
} from '../store/growthStore';
import { storage, DailyRecord, MemorySummary } from '../store/storage';
import { isSupportedTask, isTaskDueFor, isObservationDue, isPhotoTaskDue, isSunlightTaskBlocked, PlantTask, PLANT_TASKS } from '../constants/plants';
import { getPlantMessages, getTaskChoices, getChecklistLabel, formatClock, FollowupKind } from '../constants/chatMessages';
import { generateQuestion, generatePlantResponse, summarizePlantConversation, generatePlantCharacterFromPhoto, PlantFacePosition } from '../services/ai';
import { reconstructDayChat } from '../utils/chatHistory';
import * as ImagePicker from 'expo-image-picker';
import { CameraView } from 'expo-camera';
import EmojiText from '../components/common/EmojiText';
import { getLocalDateString } from '../utils/date';
import { getKstDayOfWeek, getDevAdjustedDate, getDevChatRounds } from '../utils/devOverrides';
import { scheduleTaskReminder, cancelTaskReminder, cancelEveningNotification, ensureNotificationPermission } from '../utils/notifications';
import { getGuideItems, GUIDE_TITLE, GUIDE_BTN_LABEL, GUIDE_CAMERA_LABEL, GUIDE_EXAMPLE_OPEN } from '../constants/imageGuide';
import { persistImageUri } from '../utils/persistImage';
import { isOnline } from '../utils/network';

// ─── 그라디언트 ───────────────────────────────────────────────────
let LinearGradient: React.ComponentType<any> | null = null;
try { LinearGradient = require('expo-linear-gradient').LinearGradient; } catch {}

function Grad({ colors, style, children }: { colors: string[]; style?: any; children?: React.ReactNode }) {
  if (LinearGradient) {
    return <LinearGradient colors={colors} style={style}>{children}</LinearGradient>;
  }
  return <View style={[style, { backgroundColor: colors[colors.length - 1] }]}>{children}</View>;
}

// ─── 에셋 ─────────────────────────────────────────────────────────
import TopAppBar, { HEADER_HEIGHT } from '../components/common/TopAppBar';
import Button from '../components/common/Button';
import { ArrowRightPixelIcon, CheckboxPixelIcon, CheckPixelIcon } from '../components/common/PixelIcons';
import Wallpaper, { WALLPAPER_COLOR } from '../components/common/Wallpaper';

// ─── 타입 ─────────────────────────────────────────────────────────
interface Message {
  id: string;
  from: 'plant' | 'user';
  text: string;
  imageUri?: string;
}

type Phase =
  | 'loading'
  | 'already_done'     // 오늘 이미 완료
  | 'checklist'        // 오늘 한 일 체크리스트 (물주기·햇빛·관찰)
  | 'followup'         // 체크하지 않은 항목별 후속 선택 (촉촉해/나중에/오늘은 못해)
  | 'photo_capture'    // 식물 사진 촬영 대기
  | 'photo_later'      // 사진을 나중에 찍겠다고 한 뒤: 2시간 뒤 알림 / 내일로 미루기 선택
  | 'answering'        // 마음 건강 질문 답변 중
  | 'done';            // 완료

// 채팅 입력창: 한 줄 높이 48, 글이 길어지면 줄바꿈되며 최대 4줄(48 + 23×3)까지 커짐
const INPUT_MIN_H = INPUT_H;
const INPUT_PAD = (INPUT_H - 3 - fs(INPUT_LH)) / 2;   // 한 줄일 때 글이 세로 가운데에 오는 위아래 여백
const INPUT_MAX_H = INPUT_H + fs(INPUT_LH) * 3;
const DAY_NAMES = ['일', '월', '화', '수', '목', '금', '토'];
function formatDate(d: Date) {
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')} (${DAY_NAMES[d.getDay()]})`;
}

let msgId = Date.now();
function newId() { return String(++msgId); }

const choicesFor = getTaskChoices;

// 2시간 뒤 알림이 울릴 시각 (대사에 넣을 대화체 시각)
function reminderClock() {
  return formatClock(new Date(Date.now() + 2 * 60 * 60 * 1000));
}

// ─── 화면 ─────────────────────────────────────────────────────────
export default function ChatScreen() {
  const [online, setOnline] = useState<boolean | null>(null);   // null = 확인 중
  const [checking, setChecking] = useState(false);              // '다시 확인' 진행 중
  // 대화창에 들어올 때 네트워크가 연결되어 있는지 확인 (연결이 안 된 경우에만 경고 팝업을 보여줌)
  useEffect(() => { isOnline().then(setOnline); }, []);
  const recheck = useCallback(() => {
    setChecking(true);
    isOnline().then(v => { setOnline(v); setChecking(false); });
  }, []);
  return (
    <>
      <ChatInner />
      <OfflineNotice visible={online === false} checking={checking} onRetry={recheck} />
    </>
  );
}

// 네트워크가 연결되지 않았을 때: 대화창 위에 뜨는 경고 팝업 (설정 화면의 확인 팝업과 같은 모양)
function OfflineNotice({ visible, checking, onRetry }: { visible: boolean; checking: boolean; onRetry: () => void }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onRetry}>
      <View style={offlineStyles.overlay}>
        <View style={offlineStyles.box}>
          <Text style={offlineStyles.title}>네트워크 연결을 확인해주세요</Text>
          <Text style={offlineStyles.desc}>인터넷에 연결되어야 식물과 대화할 수 있어요.</Text>
          <View style={offlineStyles.btnRow}>
            <TouchableOpacity style={[offlineStyles.btn, offlineStyles.btnHome]} onPress={() => router.replace('/' as any)} activeOpacity={0.7}>
              <Text style={offlineStyles.btnText}>홈으로</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[offlineStyles.btn, checking && { opacity: 0.6 }]} onPress={onRetry} disabled={checking} activeOpacity={0.7}>
              <Text style={offlineStyles.btnText}>{checking ? '확인 중...' : '다시 확인'}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const offlineStyles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28 },
  box: {
    width: '100%', maxWidth: 320, gap: 8, padding: 20,
    backgroundColor: COLORS.bg, borderRadius: 10, borderWidth: 1.5, borderColor: COLORS.borderDark,
  },
  title: { fontFamily: FONTS.bold, fontSize: fs(FONT_SIZE.title), lineHeight: fs(24), color: COLORS.outline, textAlign: 'center' },
  desc: { fontFamily: FONTS.medium, fontSize: fs(FONT_SIZE.body), lineHeight: fs(20), color: COLORS.textSecondary, textAlign: 'center', marginBottom: 8 },
  btnRow: { flexDirection: 'row', gap: 10 },
  btn: { flex: 1, height: BTN_H, alignItems: 'center', justifyContent: 'center', borderRadius: 10, borderWidth: 1.5, borderColor: COLORS.borderDark, backgroundColor: COLORS.lime },
  btnHome: { backgroundColor: COLORS.bg },
  btnText: { fontFamily: FONTS.bold, fontSize: fs(BTN_FONT), color: COLORS.outline },
});

function ChatInner() {
  const insets = useSafeAreaInsets();
  // 키보드가 올라와 있으면 하단 안전 영역(홈 인디케이터) 여백은 필요 없음 (키보드가 그 자리를 덮음)
  const [keyboardUp, setKeyboardUp] = useState(false);
  useEffect(() => {
    const showEvt = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvt = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const a = Keyboard.addListener(showEvt, () => setKeyboardUp(true));
    const b = Keyboard.addListener(hideEvt, () => setKeyboardUp(false));
    return () => { a.remove(); b.remove(); };
  }, []);
  const [phase, setPhase] = useState<Phase>('loading');
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState('');
  const [plantNickname, setPlantNickname] = useState('');
  const [plantType, setPlantType]         = useState<PlantType>('tomato');
  const plantTypeRef = useRef<PlantType>('tomato');
  // 오늘 기록은 있지만 미완료 task가 남은 경우 (AI 질문 건너뜀)
  const hasExistingRecordRef = useRef(false);
  // 다시 들어왔을 때 이어서 보여줄 지난 대화와, 아직 못 끝낸(2시간 뒤에 알려줘로 미룬) task
  const prevMessagesRef = useRef<Message[]>([]);
  const pendingTasksRef = useRef<PlantTask[]>([]);
  // '2시간 뒤에 알려줘'로 미뤘고 아직 끝내지 못한 task id (대화를 마쳐도 오늘 기록에 남겨 다음에 들어오면 입력창 위에 띄움)
  const [remindedTaskIds, setRemindedTaskIds] = useState<string[]>([]);
  const [todayQuestion, setTodayQuestion] = useState('');
  const [longBreakCheckin, setLongBreakCheckin] = useState<string | null>(null);
  const memorySummariesRef = useRef<MemorySummary[]>([]);
  const [tasks, setTasks]               = useState<PlantTask[]>([]);
  // 체크리스트에서 체크한 task, 체크하지 않은 task의 후속 선택
  const [checkedIds, setCheckedIds]     = useState<string[]>([]);
  const [followupSel, setFollowupSel]   = useState<Record<string, FollowupKind>>({});
  const [chatDoneTaskIds, setChatDoneTaskIds] = useState<string[]>([]);
  // '흙이 촉촉해' 등 오늘은 안 해도 되는 이유를 고른 task (물주기는 water_moist로 기록해 다음 날 재확인)
  const [chatAltTaskIds, setChatAltTaskIds] = useState<string[]>([]);
  const [canEndConversation, setCanEndConversation] = useState(false);
  const [plantPhotoUri, setPlantPhotoUri] = useState<string | undefined>();
  const [generatedPlantUri, setGeneratedPlantUri] = useState<string | null>(null);
  const [generatedFacePos, setGeneratedFacePos] = useState<{ x: number; y: number; pot_width: number } | null>(null);
  // 식물 사진 변환 프리뷰
  const [isTransforming, setIsTransforming] = useState(false);
  const [previewPlantUri, setPreviewPlantUri] = useState<string | null>(null);
  const [previewFacePos, setPreviewFacePos] = useState<PlantFacePosition | null>(null);
  const [pendingPhotoUri, setPendingPhotoUri] = useState<string | null>(null);
  const [inputH, setInputH] = useState(INPUT_MIN_H);   // 입력창 높이 (글이 길어지면 자동 줄바꿈으로 커짐)
  useEffect(() => { if (inputText.length === 0) setInputH(INPUT_MIN_H); }, [inputText]);   // 비우면 한 줄 높이로 복귀
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [showPhotoFailed, setShowPhotoFailed] = useState(false);   // 캐릭터 생성 실패·식물 미인식 안내
  const [showGuideExample, setShowGuideExample] = useState(false);   // 가이드 사진 예시 펼치기
  const scrollRef = useRef<ScrollView>(null);
  // 콘텐츠(메시지·완료 카드)나 뷰포트(하단 패널 높이)가 바뀔 때마다 맨 아래로
  const scrollToBottom = () => scrollRef.current?.scrollToEnd({ animated: true });
  useEffect(() => {
    const t = setTimeout(scrollToBottom, 150);
    return () => clearTimeout(t);
  }, [phase, messages.length]);

  // 채팅 라운드 관련 state
  const [currentRound, setCurrentRound] = useState(0);
  const [maxRounds] = useState(() => getDevChatRounds());

  const today = getDevAdjustedDate();
  const todayStr = getLocalDateString(today);
  // KST 기준 요일 (0=일, 3=수)
  const kstDow = getKstDayOfWeek();

  // 표정 훅 — plantType이 확정되기 전엔 'tomato' 기본값으로 시작
  const { expression: plantExpression, setTemporaryExpression } = usePlantExpression(plantType);

  // ── 오늘 task 목록 계산 (daysOfWeek 필터 포함) ────────────────────
  const buildTodayTasks = (
    pType: PlantType,
    alreadyDoneToday: string[],
    completedTasks: { taskId: string; completedAt: string }[],
    plantedAt: string,
    deferredIds: string[] = [],   // 어제 '오늘은 못할 것 같아'로 넘겨서 오늘 같이 떠야 하는 task
  ): PlantTask[] => {
    const observationDue = isObservationDue(pType, plantedAt, completedTasks, todayStr);
    const observationDay = observationDue || alreadyDoneToday.includes('observe');
    return (PLANT_TASKS[pType] ?? []).filter(t => {
      if (!isSupportedTask(t.id)) return false;
      // 어제 못해서 넘어온 task는 요일·주기 조건과 상관없이 오늘 목록에 포함 (이미 했거나 한 번만 하는 task를 끝낸 경우는 제외)
      if (deferredIds.includes(t.id) && !alreadyDoneToday.includes(t.id) && !(t.oneTime && completedTasks.some(e => e.taskId === t.id))) return true;
      if (t.id === 'sunlight' && (observationDay || isSunlightTaskBlocked(pType, plantedAt, todayStr))) return false;
      if (t.id === 'observe' && !observationDue) return false;
      if (t.oneTime && completedTasks.some(entry => entry.taskId === t.id)) return false;
      if (alreadyDoneToday.includes(t.id)) return false;
      if (t.id === 'photo') {
        if (!isPhotoTaskDue(plantedAt, todayStr)) return false;
      } else if (t.daysOfWeek && !t.daysOfWeek.includes(kstDow)) return false;
      if (
        (t.id === 'water' || t.id === 'sunlight' || t.id === 'observe') &&
        !isTaskDueFor(pType, t, plantedAt, completedTasks, todayStr)
      ) return false;
      return true;
    });
  };

  // ── 마음 건강 질문 시작 (모든 task 확인이 끝난 뒤) ───────────────────
  const startQuestion = (fallbackQuestion: string) => {
    // 기록은 있지만 미완료 task를 마저 처리한 경우 → AI 질문 없이 마무리 (기록은 task마다 바로 갱신했음)
    if (hasExistingRecordRef.current) {
      storage.clearChatDraft(todayStr);
      setPhase('done');
      return;
    }
    setCanEndConversation(true);
    // 잠깐 대기 → 로딩 점 → AI 질문
    setPhase('loading');
    setTimeout(() => {
      const loadingId = newId();
      setMessages(prev => [...prev, { id: loadingId, from: 'plant', text: '.' }]);
      let dots = 1;
      const dotInterval = setInterval(() => {
        dots = (dots % 3) + 1;
        setMessages(prev => prev.map(msg => msg.id === loadingId ? { ...msg, text: '.'.repeat(dots) } : msg));
      }, 400);
      const questionCategory = kstDow === 0 ? '깊은 마음 질문' : '오늘의 마음 질문';
      generateQuestion(fallbackQuestion, '', '', plantTypeRef.current, questionCategory).then(aiQuestion => {
        clearInterval(dotInterval);
        setTodayQuestion(aiQuestion);
        setMessages(prev => prev.map(msg => msg.id === loadingId ? { ...msg, text: aiQuestion } : msg));
        setPhase('answering');
        setTemporaryExpression('default', 2000);
      }).catch(() => {
        clearInterval(dotInterval);
        setMessages(prev => prev.map(msg => msg.id === loadingId ? { ...msg, text: fallbackQuestion } : msg));
        setPhase('answering');
        setTemporaryExpression('default', 2000);
      });
    }, 800);
  };

  // 체크리스트(및 후속 선택)가 끝난 뒤: 사진 task가 있으면 사진 촬영, 없으면 바로 마음 건강 질문
  const afterChecklist = (taskList: PlantTask[], fallbackQuestion: string) => {
    if (taskList.some(t => t.id === 'photo')) {
      // 미뤄 둔 사진을 하러 다시 들어온 경우에는 그에 맞는 멘트
      const mm = getPlantMessages(plantTypeRef.current);
      setMessages(prev => [...prev, { id: newId(), from: 'plant', text: hasExistingRecordRef.current ? mm.pendingPhotoAsk() : mm.photoAsk() }]);
      setPhase('photo_capture');
    } else {
      startQuestion(fallbackQuestion);
    }
  };

  // 첫 인사 뒤: 오늘 한 일을 체크해 달라고 말하고 체크리스트를 띄운다 (체크할 항목이 없으면 건너뜀)
  const startChecklist = (taskList: PlantTask[], fallbackQuestion: string) => {
    if (taskList.every(t => t.id === 'photo')) {
      afterChecklist(taskList, fallbackQuestion);
      return;
    }
    setMessages(prev => [...prev, { id: newId(), from: 'plant', text: getPlantMessages(plantTypeRef.current).checklistAsk() }]);
    setPhase('checklist');
  };

  // 미뤄 둔 task를 하러 다시 들어왔을 때: 인사·첫 체크리스트 요청 대신 "미뤄둔 거 했어?" 멘트로 시작 (물주기 등이 있으면 체크리스트, 사진만 남았으면 바로 사진 요청)
  const startPendingTasks = (taskList: PlantTask[], fallbackQuestion: string) => {
    const checkable = taskList.filter(t => t.id !== 'photo');
    if (checkable.length === 0) {
      afterChecklist(taskList, fallbackQuestion);   // 사진만 남음 → 미뤄둔 사진 멘트 + 사진 버튼
      return;
    }
    const labels = checkable.map(t => getChecklistLabel(t.id, t.label));
    setMessages(prev => [...prev, { id: newId(), from: 'plant', text: getPlantMessages(plantTypeRef.current).pendingTaskAsk(labels) }]);
    setPhase('checklist');
  };

  // ── 초기화 ───────────────────────────────────────────────────────
  useEffect(() => {
    (async () => {
      const [, plantData, qIdx, dqIdx, savedPlant] = await Promise.all([
        storage.getNickname(),
        storage.getPlantData(),
        storage.getQuestionIndex(),
        storage.getDeepQuestionIndex(),
        storage.getGeneratedPlant(),
      ]);
      if (savedPlant) {
        setGeneratedPlantUri(savedPlant.uri);
        setGeneratedFacePos(savedPlant.facePos);
      }

      // 씨앗 심음이 아직 확정 안 됐으면(adoptedAt 없음) 물주기 등을 할 수 있는 상태가 아니므로
      // 평소 체크리스트·질문 흐름을 시작하지 않고 바로 안내만 띄움
      if (!plantData?.adoptedAt) {
        Alert.alert(
          '아직 심지 않았어요',
          '씨앗을 심어야 시작할 수 있어요.',
          [
            { text: '확인', style: 'cancel', onPress: () => (router.canGoBack() ? router.back() : router.replace('/' as any)) },
            {
              text: '지금 심기',
              onPress: async () => {
                await storage.setSeedPromptJumpToDate(true);
                router.replace('/' as any);
              },
            },
          ],
        );
        return;
      }

      const pNick = plantData?.nickname ?? '식물';
      const pType: PlantType = isPlantType(plantData?.id) ? plantData.id : 'tomato';
      const pAt   = plantData?.adoptedAt ?? new Date().toISOString();
      setPlantNickname(pNick);
      plantTypeRef.current = pType;
      setPlantType(pType);
      memorySummariesRef.current = await storage.getRecentMemorySummaries();

      // task 완료 기록 먼저 확인 (task 필터링에 필요)
      const growthState = await getOrInitGrowthState(pType, pAt);

      // 오늘 완료 기록 확인
      const existingRecord = await storage.getDailyRecord(todayStr);
      if (existingRecord) {
        const alreadyDoneIds = await getTodayCompletedTaskIds();
        // 남은 task: '2시간 뒤에 알려줘'로 미룬 것 중 아직 안 끝낸 것. (이 정보가 없는 예전 기록은 예전 방식으로 오늘 task에서 계산)
        const pendingTasks: PlantTask[] = existingRecord.pendingTaskIds
          ? (PLANT_TASKS[pType] ?? []).filter(t => existingRecord.pendingTaskIds!.includes(t.id) && !alreadyDoneIds.includes(t.id))
          : buildTodayTasks(
              pType,
              alreadyDoneIds,
              growthState.completedTasks,
              growthState.plantedAt,
              await storage.getDeferredTasks(todayStr),
            );
        // 지난 대화: 마칠 때 보관해 둔 것이 있으면 그대로, 없으면 기록으로 복원
        const previous: Message[] = (await storage.getChatLog(todayStr)) ?? reconstructDayChat(existingRecord, pNick, pType);

        if (pendingTasks.length === 0) {
          // 모든 task 완료 → 완료 화면
          setMessages(previous);
          setPhase('already_done');
          return;
        }

        // 미완료 task 남아있음 → 지난 대화는 그대로 두고 남은 task만 입력창 위에 띄움 (AI 질문 없음)
        hasExistingRecordRef.current = true;
        prevMessagesRef.current = previous;
        pendingTasksRef.current = pendingTasks;
        setRemindedTaskIds(pendingTasks.map(t => t.id));
        // fall through to task flow below
      }

      const lastRecordDate = await storage.getLastRecordDate();
      const daysSinceLastRecord = lastRecordDate
        ? Math.floor((new Date(todayStr + 'T00:00:00').getTime() - new Date(lastRecordDate + 'T00:00:00').getTime()) / (1000 * 60 * 60 * 24))
        : 0;

      if (daysSinceLastRecord >= 7) {
        const alreadyDoneToday = await getTodayCompletedTaskIds();
        const longBreakTasks = buildTodayTasks(
          pType,
          alreadyDoneToday,
          growthState.completedTasks,
          growthState.plantedAt,
          await storage.getDeferredTasks(todayStr),
        );
        const fallbackQuestion = getTodayQuestion(pNick, new Date(pAt), qIdx, dqIdx);
        setTasks(longBreakTasks);
        setTodayQuestion(fallbackQuestion);

        const longBreakQuestion = await generateQuestion(
          getLongBreakQuestion(pNick),
          '',
          '',
          plantTypeRef.current,
          '오랜만 복귀 체크인 질문',
        ).catch(() => getLongBreakQuestion(pNick));

        setLongBreakCheckin(longBreakQuestion);
        setMessages([{ id: newId(), from: 'plant' as const, text: longBreakQuestion }]);
        setPhase('answering');
        setTemporaryExpression('default', 2000);
        return;
      }

      // draft 복원 (미완료 세션) — hasExistingRecordRef 이미 설정된 상태일 수 있음
      const draft = await storage.getChatDraft(todayStr);
      if (draft) {
        setMessages(draft.messages ?? []);
        setTasks(draft.tasks ?? []);
        setChatDoneTaskIds(draft.chatDoneTaskIds ?? []);
        setChatAltTaskIds(draft.chatAltTaskIds ?? []);
        setCheckedIds(draft.checkedIds ?? []);
        setFollowupSel(draft.followupSel ?? {});
        setCanEndConversation(!!draft.canEndConversation);
        setRemindedTaskIds(draft.remindedTaskIds ?? []);
        setTodayQuestion(draft.todayQuestion ?? '');
        // 이전 방식(task별 질문)으로 저장된 draft의 단계는 체크리스트로 되돌림
        const resumable: Phase[] = ['checklist', 'followup', 'photo_capture', 'photo_later', 'answering'];
        setPhase(resumable.includes(draft.phase) ? draft.phase : 'checklist');
        return;
      }

      // 새 세션 시작 (또는 기록은 있지만 미완료 task가 남은 경우)
      const installDate = plantData?.adoptedAt ? new Date(plantData.adoptedAt) : new Date();
      const fallbackQuestion = getTodayQuestion(pNick, installDate, qIdx, dqIdx);
      setTodayQuestion(fallbackQuestion);
      if (!hasExistingRecordRef.current) setTemporaryExpression('surprise', 2000);

      const alreadyDone    = await getTodayCompletedTaskIds();
      const todayTaskList  = hasExistingRecordRef.current
        ? pendingTasksRef.current
        : buildTodayTasks(
            pType,
            alreadyDone,
            growthState.completedTasks,
            growthState.plantedAt,
            await storage.getDeferredTasks(todayStr),
          );
      setTasks(todayTaskList);

      const plantMessages = getPlantMessages(plantTypeRef.current);
      const greetMsg = { id: newId(), from: 'plant' as const, text: plantMessages.greeting(pNick) };

      // 다시 들어온 경우에는 인사 대신 지난 대화를 그대로 이어서 보여줌
      setMessages(hasExistingRecordRef.current ? prevMessagesRef.current : [greetMsg]);

      setTimeout(() => {
        if (hasExistingRecordRef.current) startPendingTasks(todayTaskList, fallbackQuestion);
        else startChecklist(todayTaskList, fallbackQuestion);
      }, 500);
    })();
  }, []);

  // 스크롤
  useEffect(() => {
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
  }, [messages]);

  // draft 자동 저장 (완료·로딩 제외)
  useEffect(() => {
    if (phase === 'loading' || phase === 'already_done' || phase === 'done' || messages.length === 0) return;
    storage.saveChatDraft(todayStr, {
      messages, phase, tasks, chatDoneTaskIds, chatAltTaskIds, checkedIds, followupSel, todayQuestion,
      canEndConversation, remindedTaskIds,
    });
  }, [messages, phase, canEndConversation, chatAltTaskIds, checkedIds, followupSel, remindedTaskIds]);

  // 대화를 마치면 그날 대화 전체를 보관 (남은 task가 있어 다시 들어오면 지난 대화 그대로 이어서 보여줌. 모두 끝났을 때도 같은 대화를 보여줌)
  useEffect(() => {
    if (phase === 'done' && messages.length > 0) storage.saveChatLog(todayStr, messages).catch(() => {});
  }, [phase, messages]);

  // 식물이 "알려줄게"라고 말한 뒤: 알림 권한을 확인하고(없으면 허용 요청 창), 허용되면 2시간 뒤 알림을 예약.
  // 이미 거부돼 다시 물을 수 없으면 설정에서 켜도록 안내
  // 알림 권한 확인·예약이 오래 걸리거나 멈춰도(시스템 허용 창을 아직 안 누른 경우, 시뮬레이터·웹에서 응답이 없는 경우 등)
  // 다음 대화로 넘어가는 것을 막지 않도록, 일정 시간까지만 기다린다. 그 뒤에도 권한 처리는 뒤에서 계속 진행됨
  const waitAtMost = (p: Promise<unknown>, ms: number) =>
    Promise.race([p.catch(() => undefined), new Promise<void>(resolve => setTimeout(resolve, ms))]);

  const tomorrowStr = () => {
    const t = new Date(todayStr + 'T00:00:00');
    t.setDate(t.getDate() + 1);
    return getLocalDateString(t);
  };

  // 오늘 기록이 이미 있는 상태(다시 들어와 남은 task를 처리하는 중)에서 task 하나를 처리했을 때 기록(DailyRecord)에 바로 반영
  //  done: 완료 / alt: 안 해도 되는 이유를 고름 / later: 내일로 미룸 → 모두 '남은 task'에서 빠짐
  const markRecordTask = async (taskId: string, kind: 'done' | 'alt' | 'later', extra?: Partial<DailyRecord>) => {
    if (!hasExistingRecordRef.current) return;
    const record = await storage.getDailyRecord(todayStr);
    if (!record) return;
    const uniq = (arr?: string[]) => Array.from(new Set(arr ?? []));
    record.pendingTaskIds = (record.pendingTaskIds ?? []).filter(id => id !== taskId);
    if (kind === 'done') { record.completedTaskIds = uniq([...(record.completedTaskIds ?? []), taskId]); if (taskId === 'water') record.waterDone = true; }
    if (kind === 'alt')  record.altTaskIds = uniq([...(record.altTaskIds ?? []), taskId]);
    await storage.saveDailyRecord({ ...record, ...extra });
  };

  // task를 끝냈을 때: 완료 기록 + 다음 날로 넘겨 둔 것 취소 + 2시간 뒤 알림 취소 + 남은 task 목록에서 제거
  // recordAs: 성장 기록에 남기는 id (촉촉해는 water_moist)
  const completeTask = (taskId: string, recordAs: string = taskId, kind: 'done' | 'alt' = 'done', extra?: Partial<DailyRecord>) => {
    recordTaskCompletion(recordAs);
    storage.undeferTask(tomorrowStr(), taskId);
    cancelTaskReminder(taskId).catch(() => {});
    setRemindedTaskIds(prev => prev.filter(id => id !== taskId));
    markRecordTask(taskId, kind, extra).catch(() => {});
  };

  // '2시간 뒤에 알려줘': 오늘 안에 못 끝내면 다음 날 task로 넘어가도록 미리 내일 목록에 넣어 둔다 (오늘 끝내면 completeTask가 내일 목록에서 뺀다)
  const remindLater = (taskId: string) => {
    storage.deferTask(tomorrowStr(), taskId);
    setRemindedTaskIds(prev => prev.includes(taskId) ? prev : [...prev, taskId]);
  };

  // '내일로 미룰게': 내일 task 목록에 넣고 오늘 남은 task에서는 뺀다
  const postponeToTomorrow = (taskId: string) => {
    storage.deferTask(tomorrowStr(), taskId);
    setRemindedTaskIds(prev => prev.filter(id => id !== taskId));
    markRecordTask(taskId, 'later').catch(() => {});
  };

  const scheduleRemindersWithPermission = async (items: { id: string; label: string }[]) => {
    try {
      if (await ensureNotificationPermission()) {
        await Promise.all(items.map(it => scheduleTaskReminder(it.label, plantTypeRef.current, it.id)));
      } else {
        Alert.alert(
          '알림이 꺼져 있어요',
          '2시간 뒤에 알려주려면 알림을 허용해야 해요. 설정에서 알림을 켜 주세요.',
          [
            { text: '나중에', style: 'cancel' },
            { text: '설정 열기', onPress: () => Linking.openSettings() },
          ],
        );
      }
    } catch (error) {
      console.warn('Failed to schedule reminder', error);
    }
  };

  // ── 체크리스트 (물주기·햇빛·관찰) ─────────────────────────────────
  // 체크 대상: 사진을 뺀 오늘 task 중 아직 끝나지 않은 것
  const openTasks = tasks.filter(t => t.id !== 'photo' && !chatDoneTaskIds.includes(t.id));

  const toggleChecked = (taskId: string) =>
    setCheckedIds(prev => prev.includes(taskId) ? prev.filter(id => id !== taskId) : [...prev, taskId]);

  // 완료: 체크한 항목은 task 완료로 기록하고, 체크하지 않은 항목이 있으면 항목별 후속 선택으로 넘어간다
  // none = true: '오늘은 못했어' (체크한 항목이 있어도 하나도 하지 못한 것으로 보냄)
  const handleChecklistSubmit = (none = false) => {
    const m = getPlantMessages(plantTypeRef.current);
    const checked   = none ? [] : openTasks.filter(t => checkedIds.includes(t.id));
    const unchecked = none ? openTasks : openTasks.filter(t => !checkedIds.includes(t.id));
    setPhase('loading');
    checked.forEach(t => completeTask(t.id));
    setChatDoneTaskIds(prev => [...prev, ...checked.map(t => t.id).filter(id => !prev.includes(id))]);
    setMessages(prev => [...prev, {
      id: newId(), from: 'user',
      text: checked.length > 0 ? checked.map(t => `${getChecklistLabel(t.id, t.label)} 완료`).join('\n') : '오늘은 못했어.',
    }]);
    // 전부 → all / 절반 이상 → some / 그 미만 → few
    const kind = unchecked.length === 0 ? 'all' : checked.length / openTasks.length >= 0.5 ? 'some' : 'few';
    setTimeout(() => {
      setMessages(prev => [...prev, { id: newId(), from: 'plant', text: m.checklistResult(kind, unchecked.map(t => t.label)) }]);
      if (unchecked.length === 0) {
        setTimeout(() => afterChecklist(tasks, todayQuestion), 600);
      } else {
        setPhase('followup');
      }
    }, 500);
  };

  const selectFollowup = (taskId: string, kind: FollowupKind) =>
    setFollowupSel(prev => ({ ...prev, [taskId]: kind }));

  // 후속 선택 확인: 항목마다 고른 대로 처리
  //  - alt(촉촉해·흐림): 물주기는 water_moist로 기록(다음 날 재확인), 그 외는 완료로 기록
  //  - remind(나중에 할게): 2시간 뒤 알림
  //  - cantToday(오늘은 못해): 내일 task 목록에 같이 띄움
  const handleFollowupSubmit = () => {
    const m = getPlantMessages(plantTypeRef.current);
    setPhase('loading');
    const lines: string[] = [];
    const replies: string[] = [];
    const cantLabels: string[] = [];
    const remindItems: { id: string; label: string }[] = [];

    openTasks.forEach(task => {
      const kind = followupSel[task.id];
      const c = choicesFor(task.id);
      if (kind === 'alt' && c.alt) {
        completeTask(task.id, task.id === 'water' ? 'water_moist' : task.id, 'alt');
        setChatAltTaskIds(prev => [...prev, task.id]);
        lines.push(`${task.label}: ${c.alt}`);
        replies.push(task.id === 'water' ? m.waterMoist() : m.sunlightCloudy());
      } else if (kind === 'remind') {
        remindItems.push({ id: task.id, label: task.label });
        remindLater(task.id);
        lines.push(`${task.label}: ${c.remind}`);
      } else {
        postponeToTomorrow(task.id);
        cantLabels.push(task.label);
        lines.push(`${task.label}: ${c.cantToday}`);
      }
    });
    if (remindItems.length > 0) replies.push(m.reminderYes(reminderClock()));
    if (cantLabels.length > 0) replies.push(m.taskCantToday(cantLabels.join(', ')));

    setMessages(prev => [...prev, { id: newId(), from: 'user', text: lines.join('\n') }]);
    setTimeout(() => {
      setMessages(prev => [...prev, ...replies.map(text => ({ id: newId(), from: 'plant' as const, text }))]);
      setTimeout(async () => {
        if (remindItems.length > 0) await waitAtMost(scheduleRemindersWithPermission(remindItems), 4000);
        afterChecklist(tasks, todayQuestion);
      }, 700);
    }, 500);
  };

  // '나중에 찍을게' → 알림을 받을지 내일로 미룰지 묻는다
  const handlePhotoLater = () => {
    setPhase('loading');
    setMessages(prev => [...prev, { id: newId(), from: 'user', text: '나중에 찍을게' }]);
    setTimeout(() => {
      setMessages(prev => [...prev, { id: newId(), from: 'plant', text: getPlantMessages(plantTypeRef.current).photoLaterAsk() }]);
      setPhase('photo_later');
    }, 500);
  };

  const handlePhotoLaterChoice = (remind: boolean) => {
    const m = getPlantMessages(plantTypeRef.current);
    const label = tasks.find(t => t.id === 'photo')?.label ?? '사진 찍기';
    setPhase('loading');
    if (remind) remindLater('photo'); else postponeToTomorrow('photo');
    setMessages(prev => [...prev, { id: newId(), from: 'user', text: remind ? '2시간 뒤에 알려줘' : '내일로 미룰게' }]);
    setTimeout(() => {
      setMessages(prev => [...prev, { id: newId(), from: 'plant', text: remind ? m.reminderYes(reminderClock()) : m.taskCantToday(label) }]);
      setTimeout(async () => {
        if (remind) await waitAtMost(scheduleRemindersWithPermission([{ id: 'photo', label }]), 4000);
        startQuestion(todayQuestion);
      }, 600);
    }, 500);
  };

  const openCamera = async () => {
    try {
      const available = await CameraView.isAvailableAsync();
      if (!available) {
        Alert.alert(
          '카메라를 사용할 수 없어요',
          Platform.OS === 'ios'
            ? 'iOS 시뮬레이터에는 실제 카메라가 없어서 갤러리에서 사진을 선택해야 해요.'
            : '이 기기에서 카메라를 열 수 없어 갤러리에서 사진을 선택해 주세요.',
          [
            { text: '취소', style: 'cancel' },
            { text: '갤러리 열기', onPress: () => openGallery() },
          ],
        );
        return;
      }

      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('권한이 필요해요', '카메라 권한을 허용해야 사진을 찍을 수 있어요.');
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        quality: 0.8,
      });
      if (!result.canceled && result.assets[0]) {
        await handlePhotoResult(result.assets[0].uri);
      }
    } catch (error) {
      console.warn('Failed to open camera', error);
      Alert.alert(
        '카메라를 열 수 없어요',
        '시뮬레이터나 일부 환경에서는 카메라가 지원되지 않을 수 있어요. 갤러리에서 사진을 선택해 주세요.',
        [
          { text: '취소', style: 'cancel' },
          { text: '갤러리 열기', onPress: () => openGallery() },
        ],
      );
    }
  };

  const openGallery = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('권한이 필요해요', '사진 접근 권한을 허용해야 갤러리에서 선택할 수 있어요.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
    if (!result.canceled && result.assets[0]) await handlePhotoResult(result.assets[0].uri);
  };

  const openPlantGallery = async () => {
    await openGallery();
  };

  const openPlantCamera = async () => {
    await openCamera();
  };

  // 식물 사진 변환 파이프라인
  const transformPlantPhoto = async (uri: string) => {
    setPendingPhotoUri(uri);
    setIsTransforming(true);
    try {
      const result = await generatePlantCharacterFromPhoto(uri);
      if (result) {
        console.info('[plant-photo] generated image persistence started');
        const previewUri = await persistImageUri(result.imageUrl);
        console.info('[plant-photo] generated image persistence completed');
        setPreviewPlantUri(previewUri);
        setPreviewFacePos(result.facePosition);
      } else {
        // 식물 미인식 → 가이드를 참고해 다시 찍거나 다음에 찍도록 안내 (기존 캐릭터 유지)
        setPendingPhotoUri(null);
        setShowPhotoFailed(true);
      }
    } catch (error) {
      // 생성 실패 → 같은 안내 (기존 캐릭터 유지)
      console.error('[plant-photo] photo flow aborted', error);
      setPendingPhotoUri(null);
      setShowPhotoFailed(true);
    } finally {
      setIsTransforming(false);
    }
  };

  // 변환된 캐릭터 확정
  const handleConfirmCharacter = async () => {
    if (!previewPlantUri || !previewFacePos || !pendingPhotoUri) return;

    const persistUri = await persistImageUri(previewPlantUri);

    await storage.saveGeneratedPlant(persistUri, previewFacePos, todayStr);
    setGeneratedPlantUri(persistUri);
    setGeneratedFacePos(previewFacePos);
    setPreviewPlantUri(null);
    setPreviewFacePos(null);
    setPendingPhotoUri(null);

    setPlantPhotoUri(pendingPhotoUri);
    await storage.savePlantPhoto(todayStr, pendingPhotoUri);
    setMessages(prev => [...prev, { id: newId(), from: 'user', text: '', imageUri: pendingPhotoUri }]);
    const newDone = [...chatDoneTaskIds, 'photo'];
    setChatDoneTaskIds(newDone);
    completeTask('photo', 'photo', 'done', { plantPhotoUri: pendingPhotoUri });
    setTimeout(() => {
      setMessages(prev => [...prev, { id: newId(), from: 'plant', text: getPlantMessages(plantTypeRef.current).photoUploaded() }]);
      setTimeout(() => startQuestion(todayQuestion), 500);
    }, 500);
  };

  // 다시 찍기 — 프리뷰만 닫고 photo_capture 유지
  const handleRetakePhoto = () => {
    setPreviewPlantUri(null);
    setPreviewFacePos(null);
    setPendingPhotoUri(null);
  };

  // 사진 결과 처리 (식물 캐릭터용 사진)
  const handlePhotoResult = async (uri: string) => {
    await transformPlantPhoto(uri);
  };

  // ── 답변 전송 ────────────────────────────────────────────────────
  const handleSend = async () => {
    const text = inputText.trim();
    if (!text) return;
    setInputText('');
    setPhase('loading');
    setMessages(prev => [...prev, { id: newId(), from: 'user', text }]);
    setTemporaryExpression('default', 3000);
    const loadingId = newId();
    setMessages(prev => [...prev, { id: loadingId, from: 'plant', text: '.' }]);
    let dots = 1;
    const dotInterval = setInterval(() => {
      dots = (dots % 3) + 1;
      setMessages(prev => prev.map(msg => msg.id === loadingId ? { ...msg, text: '.'.repeat(dots) } : msg));
    }, 400);

    const isLongBreakReply = !!longBreakCheckin;
    const checkinQuestion = longBreakCheckin ?? todayQuestion;
    const isLastRound = currentRound === maxRounds - 1;
    const chatHistoryForAI = messages
      .filter(msg => msg.id !== loadingId)
      .map(msg => ({ from: msg.from as 'plant' | 'user', text: msg.text }));
    const reply = await generatePlantResponse(
      text,
      plantNickname,
      checkinQuestion,
      plantType,
      currentRound === 0,
      isLongBreakReply ? false : isLastRound,
      chatHistoryForAI,
      isLongBreakReply,
      memorySummariesRef.current,
    );
    clearInterval(dotInterval);
    setMessages(prev => prev.map(msg => msg.id === loadingId ? { ...msg, text: reply.text } : msg));
    setTemporaryExpression(reply.expression, 2000);

    if (isLongBreakReply) {
      setLongBreakCheckin(null);
      setTimeout(() => {
        startChecklist(tasks, todayQuestion);
      }, 600);
      return;
    }

    // 라운드 체크: 다음 라운드가 있으면 계속 대화
    const nextRound = currentRound + 1;
    if (reply.shouldContinue && nextRound < maxRounds) {
      setCurrentRound(nextRound);
      setTimeout(() => {
        setPhase('answering');
      }, 1000);
    } else {
      await saveRecord(text, undefined, reply.text);
      setTimeout(() => setPhase('done'), 1000);
    }
  };

  // ── 기록 저장 + 연속 관리일 업데이트 ────────────────────────────
  const saveRecord = async (answer: string, answerImageUri?: string, aiReply?: string) => {
    const transcript = messages
      .filter(message => !/^\.+$/.test(message.text.trim()))
      .map(message => {
        const text = message.text.trim() || (message.imageUri ? '[사진]' : '');
        return text ? `${message.from === 'user' ? '사용자' : '식물'}: ${text}` : '';
      })
      .filter(Boolean);
    const lastMessage = [...messages].reverse().find(message =>
      message.text.trim() && !/^\.+$/.test(message.text.trim()) || message.imageUri,
    );
    const answerAlreadyIncluded = lastMessage?.from === 'user' && (
      lastMessage.text === answer || (!!answerImageUri && lastMessage.imageUri === answerImageUri)
    );
    if (answer && !answerAlreadyIncluded) transcript.push(`사용자: ${answer}`);
    if (aiReply) transcript.push(`식물: ${aiReply}`);

    const record: DailyRecord = {
      date: todayStr,
      waterDone: chatDoneTaskIds.includes('water'),
      completedTaskIds: chatDoneTaskIds,
      altTaskIds: chatAltTaskIds,
      pendingTaskIds: remindedTaskIds,
      recordDone: false,
      question: todayQuestion,
      answer,
      answerImageUri,
      plantPhotoUri,
      skippedQuestion: answer === '',
      aiReply,
    };
    await storage.saveDailyRecord(record);
    let conversationSummary: string | undefined;
    try {
      const summary = await summarizePlantConversation(transcript.join('\n'), plantType);
      if (summary && summary !== '특별히 기억할 내용 없음') {
        conversationSummary = summary;
        record.conversationSummary = summary;
        await storage.saveDailyRecord(record);
        if (await storage.isMemoryEnabled()) {
          await storage.saveMemorySummary({ date: todayStr, summary });
        }
      }
    } catch (error) {
      console.warn('diary summary fallback:', error);
    }
    await storage.clearChatDraft(todayStr);
    await storage.setFirstRecordDateIfEmpty(todayStr);
    await storage.incrementQuestionIndex();

    const lastDate = await storage.getLastRecordDate();
    const currentStreak = await storage.getStreakCount();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    const yStr = getLocalDateString(yesterday);

    if (!lastDate) {
      // 첫 완료
      await storage.setStreakCount(1);
    } else if (lastDate === todayStr) {
      // 오늘 이미 완료(clear 후 재완료) — streak 변경 없음
    } else if (lastDate === yStr) {
      // 연속 달성
      await storage.setStreakCount(currentStreak + 1);
    } else {
      // 연속 끊김
      await storage.setStreakCount(1);
    }
    await storage.setLastRecordDate(todayStr);
    cancelEveningNotification().catch(() => {});
    return conversationSummary;
  };

  // ── 렌더 ─────────────────────────────────────────────────────────
  const isEnded = phase === 'already_done' || phase === 'done';

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <TopAppBar showBack showBadge={false} />

      <View style={styles.body}>
        {/* 배경: 키치 체크 월페이퍼 */}
        <Wallpaper />

        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          keyboardVerticalOffset={insets.top + HEADER_HEIGHT}   // 이 영역 위에 있는 상태바+헤더 높이만큼 (없으면 키보드가 입력창을 가림)
        >
          {/* 채팅 영역 */}
          <ScrollView
            ref={scrollRef}
            onContentSizeChange={scrollToBottom}
            onLayout={scrollToBottom}
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            {/* 날짜 — 채팅 상단 중앙 */}
            <Text style={styles.chatDate}>{formatDate(today)}</Text>

            {messages.map((msg, idx) => (
              <MessageBubble
                key={idx}
                message={msg}
                isGrouped={idx > 0 && messages[idx - 1].from === msg.from}
                plantNickname={plantNickname}
                plantType={plantType}
                plantExpression={plantExpression}
                generatedPlantUri={generatedPlantUri}
                generatedFacePos={generatedFacePos}
                onGenImgError={() => {
                  setGeneratedPlantUri(null);
                  setGeneratedFacePos(null);
                }}
              />
            ))}
          </ScrollView>

          {/* 하단 패널: 선택지 + 입력 행 (Figma: 흰 배경, 상단 2px 선) */}
          <View style={[styles.bottomPanel, isEnded && styles.bottomPanelEnded, { paddingBottom: 16 + (keyboardUp ? 0 : insets.bottom) }]}>
            {/* 오늘 한 일 체크리스트 */}
            {phase === 'checklist' && (
              <View style={styles.choiceContainer}>
                {openTasks.map(t => {
                  const on = checkedIds.includes(t.id);
                  return (
                    <TouchableOpacity key={t.id} style={styles.checkRow} activeOpacity={0.7} onPress={() => toggleChecked(t.id)}>
                      <View style={[styles.checkBox, on && styles.checkBoxOn]}>
                        {on && <CheckPixelIcon color={COLORS.borderDark} size={16} />}
                      </View>
                      <Text style={styles.checkLabel}>{getChecklistLabel(t.id, t.label)}</Text>
                    </TouchableOpacity>
                  );
                })}
                {/* 보내기: 하나라도 체크해야 활성(회색 → 라임 초록) / 오늘은 못했어: 하나도 못 한 날 바로 넘어감 */}
                <View style={styles.checklistBtnRow}>
                  <View style={styles.checklistBtn}>
                    <ChoiceBtn onPress={() => handleChecklistSubmit(true)}>오늘은 못했어</ChoiceBtn>
                  </View>
                  <View style={styles.checklistBtn}>
                    <ChoiceBtn onPress={() => handleChecklistSubmit()} disabled={checkedIds.length === 0} active={checkedIds.length > 0}>보내기</ChoiceBtn>
                  </View>
                </View>
              </View>
            )}

            {/* 체크하지 않은 항목: 항목마다 한 화면에서 하나씩 고른다 */}
            {phase === 'followup' && (
              <View style={styles.choiceContainer}>
                <ScrollView style={styles.followupScroll} contentContainerStyle={styles.followupContent} showsVerticalScrollIndicator={false}>
                  {openTasks.map(t => {
                    const c = choicesFor(t.id);
                    const opts: [FollowupKind, string][] = [
                      ...(c.alt ? [['alt', c.alt] as [FollowupKind, string]] : []),
                      ['remind', c.remind],
                      ['cantToday', c.cantToday],
                    ];
                    return (
                      <View key={t.id} style={styles.followupItem}>
                        {openTasks.length > 1 && <Text style={styles.followupLabel}>{t.label}</Text>}
                        <View style={styles.chipRow}>
                          {opts.map(([kind, text]) => (
                            <TouchableOpacity
                              key={kind}
                              style={[styles.chip, followupSel[t.id] === kind && styles.chipOn]}
                              activeOpacity={0.7}
                              onPress={() => selectFollowup(t.id, kind)}
                            >
                              <Text style={styles.chipText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{text}</Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                      </View>
                    );
                  })}
                </ScrollView>
                <ChoiceBtn
                  disabled={openTasks.some(t => !followupSel[t.id])}
                  onPress={handleFollowupSubmit}
                >확인</ChoiceBtn>
              </View>
            )}

            {phase === 'photo_later' && (
              <View style={styles.choiceContainer}>
                {/* 버튼 두 개는 양옆으로, 오른쪽이 긍정(라임)·왼쪽은 회색 (체크리스트의 오늘은 못했어 / 보내기와 같은 규칙) */}
                <View style={styles.checklistBtnRow}>
                  <View style={styles.checklistBtn}><ChoiceBtn onPress={() => handlePhotoLaterChoice(false)}>내일로 미룰게</ChoiceBtn></View>
                  <View style={styles.checklistBtn}><ChoiceBtn active onPress={() => handlePhotoLaterChoice(true)}>2시간 뒤에 알려줘</ChoiceBtn></View>
                </View>
              </View>
            )}

            {phase === 'photo_capture' && (
              <View style={styles.choiceContainer}>
                {isTransforming ? (
                  <View style={styles.transformingWrap}>
                    <ActivityIndicator size="large" color={COLORS.green} />
                    <Text style={styles.transformingText}>캐릭터를 만들고 있어요...</Text>
                    <Text style={styles.transformingSubText}>약 1분정도 소요될 수 있습니다.</Text>
                  </View>
                ) : (
                  // 대비되는 두 버튼: 오른쪽이 긍정(라임), 왼쪽은 회색
                  <View style={styles.checklistBtnRow}>
                    <View style={styles.checklistBtn}><ChoiceBtn onPress={handlePhotoLater}>나중에 찍을게</ChoiceBtn></View>
                    <View style={styles.checklistBtn}><ChoiceBtn active onPress={() => { setShowGuideExample(false); setShowGuideModal(true); }}>사진 올리기</ChoiceBtn></View>
                  </View>
                )}
              </View>
            )}

            {/* 대화 종료: 홈으로 돌아가기 버튼 */}
            {isEnded && (
              <TouchableOpacity
                style={styles.endHomeBtn}
                activeOpacity={0.8}
                onPress={async () => {
                  if (phase === 'done') {
                    const lastShown = await storage.getLastStreakShownDate();
                    if (lastShown !== todayStr) {
                      await storage.setLastStreakShownDate(todayStr);
                      router.replace('/streak' as any);
                      return;
                    }
                  }
                  router.replace('/' as any);
                }}
              >
                <Text style={styles.doneBtnText}>홈으로 돌아가기</Text>
              </TouchableOpacity>
            )}

            {/* 입력 행: 대화 중에만 표시, 답변 단계에서만 입력 가능 */}
            {!isEnded && phase !== 'checklist' && phase !== 'followup' && (
            <View style={[styles.inputRow, hasChoices(phase) && styles.inputRowWithChoices]}>
              <View style={styles.inputWrap}>
                <TextInput
                  style={[styles.input, { height: inputH }]}
                  value={inputText}
                  onChangeText={setInputText}
                  editable={phase === 'answering'}
                  placeholder="답장하기"
                  placeholderTextColor={COLORS.tabTextOff}
                  multiline
                  submitBehavior="submit"
                  returnKeyType="send"
                  onSubmitEditing={handleSend}
                />
                {/* 보이지 않는 복사본: 입력창과 같은 폭·글자로 글이 몇 줄이 되는지 재서 입력창 높이를 정함
                    (입력창 자신의 contentSize는 입력창 높이 이상으로만 나와 서로 키우는 문제가 있어 쓰지 않음) */}
                <Text
                  pointerEvents="none"
                  style={styles.inputMirror}
                  onLayout={e => {
                    const h = Math.ceil(e.nativeEvent.layout.height);
                    setInputH(inputText.length === 0 ? INPUT_MIN_H : Math.max(INPUT_MIN_H, Math.min(INPUT_MAX_H, h + INPUT_PAD * 2 + 3)));
                  }}
                >
                  {inputText || ' '}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.sendBtn}
                onPress={handleSend}
                disabled={!inputText.trim() || phase !== 'answering'}
                activeOpacity={0.7}
              >
<ArrowRightPixelIcon color={COLORS.textInk} size={10} />
              </TouchableOpacity>
            </View>
            )}
          </View>
        </KeyboardAvoidingView>
      </View>

      {/* 사진 촬영 가이드 (바텀 시트) — 설정 팝업과 같은 스타일: 라임 헤더, 반경 10, #303a1e 테두리 */}
      <Modal visible={showGuideModal} transparent animationType="slide" onRequestClose={() => setShowGuideModal(false)}>
        <View style={styles.guideOverlay}>
          {/* 시트 바깥(어두운 배경)을 누르면 닫힘 */}
          <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={() => setShowGuideModal(false)} />
          <View style={styles.guideSheet}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>{GUIDE_TITLE}</Text>
              <TouchableOpacity
                style={styles.exampleBtn}
                activeOpacity={0.7}
                onPress={() => setShowGuideExample(true)}
              >
                <Text style={styles.exampleBtnText}>{GUIDE_EXAMPLE_OPEN}</Text>
              </TouchableOpacity>
            </View>

            <ScrollView
              style={styles.guideScroll}
              contentContainerStyle={styles.guideBody}
              showsVerticalScrollIndicator={false}
            >
              {/* 가이드 항목 */}
              <View style={styles.guideList}>
                {getGuideItems(plantType).map((item, i) => (
                  <View key={i} style={styles.guideItem}>
                    <View style={styles.guideIconBox}>
                      <CheckboxPixelIcon color={GUIDE_ICON_COLOR} size={22} />
                    </View>
                    <Text style={styles.guideText}>{item.text}</Text>
                  </View>
                ))}
              </View>
            </ScrollView>

            <View style={styles.guideFooter}>
              <Button
                style={styles.guideFooterBtn}
                label={GUIDE_CAMERA_LABEL}
                onPress={() => { setShowGuideModal(false); setTimeout(() => openPlantCamera(), 600); }}
              />
              <Button
                style={styles.guideFooterBtn}
                label={GUIDE_BTN_LABEL}
                variant="secondary"
                onPress={() => { setShowGuideModal(false); setTimeout(() => openPlantGallery(), 600); }}
              />
            </View>
          </View>

          {/* 사진 예시 팝업 — 화면 중앙 (같은 Modal 안의 오버레이) */}
          {showGuideExample && (
            <TouchableOpacity style={styles.exampleOverlay} activeOpacity={1} onPress={() => setShowGuideExample(false)}>
              <View style={styles.exampleCard} onStartShouldSetResponder={() => true}>
                <View style={styles.sheetHeader}>
                  <Text style={styles.sheetTitle}>사진 예시</Text>
                  <TouchableOpacity onPress={() => setShowGuideExample(false)} hitSlop={14}>
                    <Svg width={14} height={14} viewBox="0 0 14 14" fill="none">
                      <Path d="M2 2L12 12M12 2L2 12" stroke={COLORS.pine} strokeWidth={2} strokeLinecap="round" />
                    </Svg>
                  </TouchableOpacity>
                </View>
                <View style={styles.exampleBody}>
                  <Image
                    source={require('../assets/images/ui/guide.png')}
                    style={styles.exampleImage}
                    resizeMode="contain"
                  />
                </View>
              </View>
            </TouchableOpacity>
          )}
        </View>
      </Modal>

      {/* 캐릭터 생성 실패 · 식물 미인식 안내 (Alert.alert는 웹에서 동작하지 않아 팝업으로 구현) */}
      <Modal visible={showPhotoFailed} transparent animationType="fade" onRequestClose={() => setShowPhotoFailed(false)}>
        <View style={styles.previewOverlay}>
          <View style={styles.previewSheet}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>사진을 다시 찍어주세요</Text>
            </View>
            <View style={styles.previewBody}>
              <Text style={styles.failedText}>
                {'식물을 잘 알아보지 못했어요.\n사진 촬영 가이드를 참고해서\n다시 찍어주세요.'}
              </Text>
              <Button
                label="다시 찍기"
                onPress={() => { setShowPhotoFailed(false); setShowGuideExample(false); setShowGuideModal(true); }}
              />
              <Button
                label="다음에 찍기"
                variant="secondary"
                onPress={() => { setShowPhotoFailed(false); handlePhotoLater(); }}
              />
            </View>
          </View>
        </View>
      </Modal>

      {/* 변환된 캐릭터 프리뷰 (가운데 팝업) — 같은 스타일의 헤더·버튼 */}
      <Modal visible={!!previewPlantUri} transparent animationType="fade">
        <View style={styles.previewOverlay}>
          <View style={styles.previewSheet}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>캐릭터가 생성됐어요!</Text>
            </View>
            <View style={styles.previewBody}>
              <View style={{ width: 220, height: 220, alignSelf: 'center' }}>
                <Image
                  source={{ uri: previewPlantUri! }}
                  style={{ width: 220, height: 220 }}
                  resizeMode="contain"
                />
                {previewFacePos && (
                  <FaceOverlay
                    plantType={plantType}
                    style={getGeneratedFaceOverlayStyle(220, previewFacePos)}
                  />
                )}
              </View>
              <Button label="이 캐릭터 사용하기" onPress={handleConfirmCharacter} />
              <Button label="다시 찍기" variant="secondary" onPress={handleRetakePhoto} />
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

// 사진 가이드 항목의 체크박스 아이콘 색 (초록으로 통일)
const GUIDE_ICON_COLOR = '#38D76D';

// ─── 선택지 버튼 (Figma: 382x54, 회색 그라디언트, 반경 10) ──────────
function ChoiceBtn({ onPress, children, disabled, active }: { onPress: () => void; children: string; disabled?: boolean; active?: boolean }) {
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.7} disabled={disabled} style={disabled ? { opacity: 0.4 } : undefined}>
      <Grad colors={active ? [COLORS.lime, COLORS.lime] : [COLORS.cardBg, COLORS.gradEnd]} style={styles.choiceBtn}>
        <EmojiText style={styles.choiceBtnText}>{children}</EmojiText>
      </Grad>
    </TouchableOpacity>
  );
}

function hasChoices(phase: Phase) {
  return phase === 'photo_capture' || phase === 'photo_later';
}

// ─── 말풍선 컴포넌트 ──────────────────────────────────────────────
function MessageBubble({
  message, isGrouped, plantNickname, plantType, plantExpression,
  generatedPlantUri, generatedFacePos, onGenImgError,
}: {
  message: Message; isGrouped: boolean; plantNickname: string; plantType: PlantType;
  plantExpression: Expression;
  generatedPlantUri?: string | null;
  generatedFacePos?: { x: number; y: number; pot_width: number } | null;
  onGenImgError?: () => void;
}) {
  const isPlant = message.from === 'plant';

  return (
    <View style={[styles.bubbleRow, isPlant ? styles.bubbleRowLeft : styles.bubbleRowRight, isGrouped && styles.bubbleRowGrouped]}>
      {/* 같은 사람이 연속으로 보낸 메시지는 맨 위 메시지에만 프로필(이미지·이름)을 표시하고, 나머지는 같은 위치에 빈 칸만 둠 */}
      {isPlant && isGrouped && <View style={styles.avatarSpacer} />}
      {isPlant && !isGrouped && (
        <View style={styles.avatarWrap}>
          {generatedPlantUri ? (
            <View style={{ width: 40, height: 40 }}>
              <Image
                source={{ uri: generatedPlantUri }}
                style={{ width: 40, height: 40 }}
                resizeMode="cover"
                onError={onGenImgError}
              />
              {generatedFacePos && (
                <FaceOverlay
                  plantType={plantType}
                  expression={plantExpression}
                  style={getGeneratedFaceOverlayStyle(40, generatedFacePos)}
                />
              )}
            </View>
          ) : (
            <View style={styles.avatarInner}>
              <PlantCharacter
                plantType={plantType}
                stage={1}
                expression={plantExpression}
                width={37}
              />
            </View>
          )}
        </View>
      )}

      <View style={styles.bubbleColumn}>
        {isPlant && !isGrouped && (
          <Text style={styles.bubbleSender}>{plantNickname || '식물'}</Text>
        )}
        {message.imageUri ? (
          <Image
            source={{ uri: message.imageUri }}
            style={styles.bubbleImage}
            resizeMode="cover"
          />
        ) : (
          <View style={[styles.bubble, isPlant ? styles.bubblePlant : styles.bubbleUser]}>
            <EmojiText style={[styles.bubbleText, !isPlant && styles.bubbleTextUser]}>{message.text}</EmojiText>
          </View>
        )}
      </View>
    </View>
  );
}

// ─── 스타일 ───────────────────────────────────────────────────────
const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.headerBg },   // 상태바 영역까지 라임
  body: { flex: 1, backgroundColor: WALLPAPER_COLOR },
  flex: { flex: 1 },

  // 스크롤: 좌우 16, 날짜 중심 y=117(헤더 아래 38), 말풍선 간격 ~40
  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 16, paddingTop: 38, gap: 40, paddingBottom: 24 },

  // 날짜 — 채팅 상단 중앙
  chatDate: {
    textAlign: 'center',
    fontFamily: FONTS.bold,
    fontSize: fs(FONT_SIZE.bodyL),
    lineHeight: fs(20),
    color: COLORS.green,
    marginBottom: -9,   // 날짜 하단 → 첫 말풍선 31
  },

  // 말풍선 행: 아바타 40 + 간격 13 + 말풍선(최대 317)
  bubbleRow: { flexDirection: 'row', gap: 13, alignItems: 'flex-start' },
  bubbleRowLeft: { alignSelf: 'stretch' },
  // 내 말풍선: 오른쪽 정렬, 가장 길어져도 왼쪽 시작점은 식물 말풍선과 같음 (아바타 40 + 간격 13 = 53만큼 비워 둠)
  bubbleRowRight: { alignSelf: 'stretch', paddingLeft: 40 + 13 },

  // 연속 메시지: 위 메시지와의 간격을 40 → 8로 좁힘 (scrollContent gap 40 상쇄)
  bubbleRowGrouped: { marginTop: -32 },
  avatarSpacer: { width: 40, height: 40, flexShrink: 0 },

  bubbleColumn: { flexDirection: 'column', gap: 10, flexShrink: 1, flexGrow: 1 },

  // 아바타 40x40 — small PlantCharacter(100×100)의 얼굴 부분만 클리핑
  avatarWrap: {
    width: 40,
    height: 40,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: COLORS.borderDark,
    backgroundColor: COLORS.bg,
    overflow: 'hidden',
    flexShrink: 0,
  },
  // 캐릭터 캔버스를 위로 18px(−48.6%) 올려 화분·얼굴 부분만 보이게 함 (Figma 크롭)
  avatarInner: {
    marginTop: -18,
  },

  bubble: {
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: COLORS.borderDark,
    backgroundColor: COLORS.bg,
    paddingHorizontal: 17.5,
    paddingVertical: 12.25,
    shadowColor: COLORS.shadow,
    shadowOpacity: 0.05,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
  },
  bubblePlant: { alignSelf: 'stretch' },
  bubbleUser: { alignSelf: 'flex-end', paddingHorizontal: 10.5 },

  bubbleSender: {
    fontFamily: FONTS.bold, fontSize: fs(FONT_SIZE.label), lineHeight: fs(22),
    marginVertical: -3,   // 줄 높이를 넉넉히(한글 윗부분이 안 잘리게) 잡은 만큼 빼서 말풍선과의 간격은 그대로
    letterSpacing: -0.275, color: COLORS.forest,
  },
  bubbleImage: {
    width: 200,
    height: 200,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: COLORS.borderDark,
  },
  bubbleText: {
    fontFamily: FONTS.medium,
    fontSize: fs(FONT_SIZE.bodyL),
    lineHeight: fs(23),
    letterSpacing: -0.275,
    color: COLORS.textBubble,
  },
  bubbleTextUser: { textAlign: 'left' },

  // 완료 카드
  // 이미 기록을 마친 경우의 완료 표시: 입력창(높이 46, 흰 배경, 반경 10, 1.5 테두리)과 같은 모양·세로 위치.
  // 가로는 화면 전체(좌우 16 여백)
  endHomeBtn: {
    marginHorizontal: 16,
    marginTop: 13,         // 입력 행과 같은 위치
    height: BTN_H,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: COLORS.borderDark,
    backgroundColor: COLORS.lime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneBtnText: { fontFamily: FONTS.bold, fontSize: fs(FONT_SIZE.label), color: COLORS.outline },

  // 하단 패널: 흰 배경 + 상단 2px 선
  bottomPanelEnded: { backgroundColor: 'transparent', borderTopWidth: 0 },
  bottomPanel: {
    backgroundColor: COLORS.bg,
    borderTopWidth: 2,
    borderTopColor: 'rgba(20,83,45,0.30)',
  },
  // 선택지: 좌우 10, 높이 54, 간격 7
  choiceContainer: {
    paddingHorizontal: 10,
    paddingTop: 10,
    gap: 7,
  },
  // 버튼 두 개가 한꺼번에 나올 때: 양옆 배치 (체크리스트, 사진 찍기 단계). 서로 대비되면 오른쪽이 긍정(라임 `active`), 왼쪽은 회색
  checklistBtnRow: { flexDirection: 'row', gap: 7 },
  checklistBtn: { flex: 1 },
  choiceBtn: {
    height: BTN_H,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: COLORS.borderDark,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    shadowColor: COLORS.shadow,
    shadowOpacity: 0.05,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
  },
  // 체크리스트 행
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    height: 54,
    paddingHorizontal: 16,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: COLORS.borderDark,
    backgroundColor: COLORS.bg,
  },
  checkBox: {
    width: 26,
    height: 26,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: COLORS.borderDark,
    backgroundColor: COLORS.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkBoxOn: { backgroundColor: COLORS.lime },
  checkLabel: { fontFamily: FONTS.medium, fontSize: fs(FONT_SIZE.bodyL), lineHeight: fs(23), letterSpacing: -0.275, color: COLORS.textBubble },
  // 후속 선택 (항목별 칩)
  followupScroll: { maxHeight: 300 },
  followupContent: { gap: 12 },   // 항목 사이 간격 (마지막 항목 아래에는 여백 없음 → 확인 버튼과는 다른 선택지와 같은 7)
  followupItem: { gap: 6 },
  followupLabel: { fontFamily: FONTS.bold, fontSize: fs(FONT_SIZE.body), lineHeight: lh(13), color: COLORS.pine },
  chipRow: { flexDirection: 'row', gap: 6 },
  chip: {
    flex: 1,
    minHeight: 40,
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: COLORS.borderDark,
    backgroundColor: COLORS.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipOn: { backgroundColor: COLORS.lime },
  chipText: { fontFamily: FONTS.medium, fontSize: fs(FONT_SIZE.body), lineHeight: fs(18), alignSelf: 'stretch', color: COLORS.textBubble, textAlign: 'center' },
  choiceBtnText: {
    fontFamily: FONTS.medium, fontSize: fs(BTN_FONT), lineHeight: fs(23),
    letterSpacing: -0.275, color: COLORS.textBubble,
  },

  // 입력 행: 좌우 16, 버튼 32, 입력창 높이 INPUT_H(48)
  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',   // 입력창이 여러 줄로 커져도 버튼은 맨 아래 줄에 붙어 있음
    gap: 9.5,
    paddingHorizontal: 16,
    marginTop: 13,
  },
  inputRowWithChoices: { marginTop: 27 },
  inputWrap: { flex: 1 },
  inputMirror: {
    position: 'absolute', left: 0, right: 0, top: 0, opacity: 0,
    paddingHorizontal: 12 + 1.5,   // 입력창 안쪽 좌우 여백(12) + 테두리(1.5)
    fontFamily: FONTS.medium, fontSize: fs(INPUT_FONT), lineHeight: fs(INPUT_LH),
  },
  input: {
    alignSelf: 'stretch',
    backgroundColor: COLORS.bg,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: COLORS.borderDark,
    paddingHorizontal: 12,
    paddingTop: INPUT_PAD,
    paddingBottom: INPUT_PAD,
    textAlignVertical: 'center',
    fontFamily: FONTS.medium,
    fontSize: fs(INPUT_FONT),
    lineHeight: fs(INPUT_LH),
    color: COLORS.textBubble,
    shadowColor: COLORS.shadow,
    shadowOpacity: 0.05,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
  },
  sendBtn: {
    width: 32,
    height: 32,
    marginBottom: (INPUT_H - 32) / 2,   // 한 줄일 때 입력창 세로 가운데에 오도록
    borderRadius: 16,
    backgroundColor: COLORS.lime,
    borderWidth: 1.5,
    borderColor: COLORS.borderDark,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },


  // 변환 로딩
  transformingWrap: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 16,
  },
  transformingText: {
    fontFamily: FONTS.bold,
    fontSize: fs(FONT_SIZE.label), lineHeight: lh(16),
    color: COLORS.textTertiary,
  },
  transformingSubText: {
    fontFamily: FONTS.regular,
    fontSize: fs(FONT_SIZE.body), lineHeight: lh(13),
    color: COLORS.textTertiary,
  },

  // 사진 촬영 가이드 · 캐릭터 프리뷰 (공통 시트 헤더)
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    height: 56,
    backgroundColor: COLORS.headerBg,
    borderBottomWidth: 2,
    borderBottomColor: COLORS.line,
  },
  sheetTitle: { fontFamily: FONTS.bold, fontSize: fs(FONT_SIZE.title), lineHeight: fs(26), color: COLORS.outline },

  // 사진 촬영 가이드 (바텀 시트)
  guideOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  guideSheet: {
    maxHeight: '90%',
    backgroundColor: COLORS.bg,
    borderTopLeftRadius: 10,
    borderTopRightRadius: 10,
    borderWidth: 1.5,
    borderBottomWidth: 0,
    borderColor: COLORS.borderDark,
    overflow: 'hidden',
  },
  guideScroll: { flexGrow: 0 },
  guideBody: { padding: 20, gap: 16 },
  // 항목 목록 (박스 없음)
  guideList: { gap: 14 },
  guideItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  guideIconBox: { width: 28, alignItems: 'center', justifyContent: 'center' },
  guideText: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: fs(FONT_SIZE.body),
    lineHeight: fs(20),
    color: COLORS.textInk,
  },
  // 버튼 두 개는 양옆으로 (같은 폭 반반)
  guideFooter: { flexDirection: 'row', paddingHorizontal: 20, paddingTop: 4, paddingBottom: 28, gap: 10 },
  guideFooterBtn: { flex: 1, paddingHorizontal: 8 },
  // 예시 버튼: 글자 너비에 맞춤 (테두리는 시트의 다른 박스와 같은 1.5px #303a1e)
  exampleBtn: {
    height: 34,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: COLORS.borderDark,
    backgroundColor: COLORS.bg,
  },
  exampleBtnText: { fontFamily: FONTS.bold, fontSize: fs(FONT_SIZE.body), color: COLORS.pine },

  // 사진 예시 팝업 (화면 중앙)
  exampleOverlay: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  exampleCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: COLORS.bg,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: COLORS.borderDark,
    overflow: 'hidden',
  },
  exampleBody: { padding: 16 },
  // 사진(1080×2000, 세로)이 상자 안에 꽉 차도록 비율을 맞추고 모서리를 둥글게 (contain으로 두면 여백까지 둥글어져서 사진 모서리는 그대로임)
  exampleImage: { height: 280, aspectRatio: 1080 / 2000, alignSelf: 'center', borderRadius: 10, overflow: 'hidden' },

  // 캐릭터 프리뷰 (가운데 팝업)
  previewOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  previewSheet: {
    width: 320,
    backgroundColor: COLORS.bg,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: COLORS.borderDark,
    overflow: 'hidden',
  },
  previewBody: { padding: 20, gap: 12, alignItems: 'stretch' },
  failedText: { fontFamily: FONTS.bold, fontSize: fs(FONT_SIZE.bodyL), lineHeight: fs(23), color: COLORS.forest, textAlign: 'center', marginBottom: 4 },
});
