// 개발자 메뉴용 인메모리 override (앱 재시작 시 초기화)

// 개발자 메뉴를 열 수 있는지. 개발 중(Expo Go·dev client, `__DEV__===true`)에는 항상 열리고,
// release로 빌드한 바이너리(TestFlight·App Store 둘 다 같은 빌드 종류)는 기본적으로 막는다.
// 다만 TestFlight로 팀이 QA할 때는 열려 있어야 하므로, 그 빌드만 `eas.json`의 `testflight` 프로필로
// `EXPO_PUBLIC_ENABLE_DEV_MENU=1`을 넣어 빌드한다. App Store 심사·공개 출시에 실제로 제출하는 빌드는
// 반드시 이 값이 없는 `production` 프로필로 새로 빌드해서, 그 바이너리에는 개발자 메뉴가 전혀 없게 한다.
export const DEV_MENU_ENABLED = __DEV__ || process.env.EXPO_PUBLIC_ENABLE_DEV_MENU === '1';

// ── 날짜 오프셋 ───────────────────────────────────────────────────
let _devDateOffsetDays: number = 0;

export function advanceDevDay(): void {
  _devDateOffsetDays += 1;
}

export function resetDevDateOffset(): void {
  _devDateOffsetDays = 0;
}

export function getDevDateOffsetDays(): number {
  return _devDateOffsetDays;
}

/** 개발 오프셋이 적용된 "오늘" Date 객체 반환 */
export function getDevAdjustedDate(): Date {
  const d = new Date();
  if (_devDateOffsetDays !== 0) d.setDate(d.getDate() + _devDateOffsetDays);
  return d;
}

// ── 요일 override ────────────────────────────────────────────────
let _devDayOfWeek: number | null = null;

export function setDevDayOfWeek(day: number | null): void {
  _devDayOfWeek = day;
}

/** KST 기준 요일 (0=일 ~ 6=토). 개발자 override가 있으면 그 값을 반환 */
export function getKstDayOfWeek(): number {
  if (_devDayOfWeek !== null) return _devDayOfWeek;
  const offsetMs = _devDateOffsetDays * 24 * 60 * 60 * 1000;
  return new Date(Date.now() + 9 * 60 * 60 * 1000 + offsetMs).getUTCDay();
}

// ── 채팅 라운드 수 ────────────────────────────────────────────────
let _devChatRounds: number | null = null;

export function setDevChatRounds(rounds: number): void {
  _devChatRounds = Math.max(1, rounds);
}

export function getDevChatRounds(): number {
  if (_devChatRounds !== null) return _devChatRounds;
  return Math.floor(Math.random() * 3) + 2;
}
