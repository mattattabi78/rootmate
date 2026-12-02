// 한글 조사(이/가, 을/를, 은/는, 와/과) 자동 선택. 닉네임처럼 사용자가 입력한 글자 뒤에 붙일 때 씀
// (app/streak.tsx·app/collection.tsx에도 같은 판별 함수가 각자 있음 — 거기도 바꿀 거면 여기 걸로 합치기)

/** 글자의 마지막 음절에 받침이 있으면 true */
export function hasFinalConsonant(word: string): boolean {
  if (!word) return false;
  const code = word.charCodeAt(word.length - 1) - 0xAC00;
  return code >= 0 && code <= 11171 && code % 28 !== 0;
}

/** word 뒤에 '이/가'를 붙인다: '토마링' → '토마링이', '바질' → '바질이'(ㄹ받침), '메리' → '메리가' */
export function josaI(word: string): string {
  return word + (hasFinalConsonant(word) ? '이' : '가');
}

/** word 뒤에 '을/를'을 붙인다 */
export function josaEul(word: string): string {
  return word + (hasFinalConsonant(word) ? '을' : '를');
}

/** word 뒤에 '은/는'을 붙인다 */
export function josaEun(word: string): string {
  return word + (hasFinalConsonant(word) ? '은' : '는');
}

/** word 뒤에 '와/과'를 붙인다 */
export function josaWa(word: string): string {
  return word + (hasFinalConsonant(word) ? '과' : '와');
}
