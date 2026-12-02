// 화면 높이에 따른 레이아웃 압축 계수.
// 짧은 화면(예: iPhone SE)에서는 글자·버튼 크기는 그대로 두고, 여백과 일러스트만 줄여서 한 번에 보이게 한다.
//   h        : 실제 사용할 수 있는 높이(px)
//   fixed    : 줄이지 않는 부분(글자·버튼 등)의 높이 합
//   flexible : 줄일 수 있는 부분(여백·일러스트)의 높이 합 (기본 디자인 기준)
//   min      : 줄이는 한계(0~1). 이보다 더 짧은 화면은 호출하는 쪽에서 FitToScreen으로 통째로 줄인다
// 반환값 1 = 기본 디자인 그대로(= h가 fixed+flexible 이상), 작을수록 여백·일러스트가 줄어듦.
// h가 아직 측정 전(0)이면 레이아웃이 뜨는 순간 다시 계산되므로 1(기본 크기)로 둔다.
//
// 주의: 화면마다 fixed+flexible 합이 다르므로(홈 688, 캘린더 706 등), "화면이 기준 기기 이상이면 그대로"를
// 하나의 고정값(예전 REF_BODY_H=629)으로 판단하면 안 된다. 기준 기기(402×874)의 실제 본문 높이(약 629)보다
// fixed+flexible 합이 더 큰 화면에서는, 본문이 629 이상이어도 그 화면 기준으로는 여전히 모자라 안 줄이면
// 바닥이 잘려 보인다. Math.min(1, ...)이 h >= fixed+flexible인 경우를 알아서 1로 막아 주므로 별도 기준값은 필요 없다.
export function compactFactor(h: number, fixed: number, flexible: number, min = 0.5): number {
  if (h <= 0) return 1;
  return Math.max(min, Math.min(1, (h - fixed) / flexible));
}
