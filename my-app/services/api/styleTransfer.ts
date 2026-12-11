// src/api/styleTransfer.ts
import {
  ENV,
  validateReplicateBackgroundRemovalEnv,
  validateReplicateImageEnv,
} from '../config/env';

// ─────────────────────────────────────────────
// 스타일 정의 (외부에 노출)
// ─────────────────────────────────────────────

export type StyleId = 'pixel' | '3d';

export type StyleOption = {
  id: StyleId;
  label: string;
};

// UI에서 보여줄 라벨 정보 (프롬프트는 비공개)
export const STYLE_OPTIONS: StyleOption[] = [
  { id: 'pixel', label: '👾 픽셀아트' },
  { id: '3d', label: '🧊 3D' },
];

// ─────────────────────────────────────────────
// 내부 프롬프트 매핑 (이 파일 안에서만 사용)
// ─────────────────────────────────────────────

// 모든 스타일에 공통으로 붙는 배경 지시
const WHITE_BACKGROUND_INSTRUCTION =
  'Replace the entire background with a pure solid white color (#FFFFFF). ' +
  'The plant should be cleanly isolated on a plain white background with no shadows, gradients, or other elements behind it.';

const STYLE_PROMPTS: Record<StyleId, string> = {
  pixel:
    'Transform this into strict low-resolution 8-bit pixel art. ' +
    'The result must look exactly like a classic NES/Famicom game sprite: ' +
    'large clearly visible square pixels, maximum 16 colors total, heavy dithering for shading, ' +
    'zero smooth gradients, zero anti-aliasing, hard blocky edges everywhere. ' +
    'Aggressively simplify all detail — reduce shapes to their most basic pixel forms, as if drawn on a 48×48 or 64×64 pixel canvas and scaled up. ' +
    'Preserve the same objects and composition from the input. Do not add new elements. ' +
    WHITE_BACKGROUND_INSTRUCTION,

  '3d':
    'Transform this plant into an adorable 3D clay-style character. ' +
    'Create a fully visible single plant figure with rounded leaves, thick stems, and simplified organic forms. ' +
    'Use soft matte clay materials, subtle subsurface softness, and toy-like proportions. ' +
    'Apply smooth 3D rendering, gentle shadows, cozy ambient lighting, and cute stylized geometry. ' +
    'The plant should feel like a handcrafted animated figurine or collectible toy. ' +
    'Minimal, clean, playful, and emotionally warm 3D design. ' +
    WHITE_BACKGROUND_INSTRUCTION,
};

// ─────────────────────────────────────────────
// Replicate API 호출
// ─────────────────────────────────────────────

// 배경제거·합성·폴링 요청은 몇 초~십수 초가 걸려서, 모바일 네트워크에서 그 사이 연결이
// 잠깐 끊기는 경우(fetch 자체가 throw)가 있음. HTTP 응답은 받았지만 상태가 안 좋은 경우(429/503 등)와는
// 별개로, fetch 자체가 실패하는 네트워크 단절만 몇 차례 재시도한다.
async function fetchWithRetry(url: string, options: RequestInit, retries = 2): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fetch(url, options);
    } catch (error) {
      if (attempt >= retries) throw error;
      console.warn(`[plant-photo] network error, retrying (${attempt + 1}/${retries})`, error);
      await new Promise(resolve => setTimeout(resolve, 1000 * (attempt + 1)));
    }
  }
}

type ReplicatePrediction = {
  id: string;
  status: 'starting' | 'processing' | 'succeeded' | 'failed' | 'canceled';
  output?: string | string[];
  error?: string;
  urls: { get: string; cancel: string };
};

/**
 * 입력 이미지를 받아서 지정된 스타일로 변환합니다.
 * @param imageBase64DataUrl - "data:image/jpeg;base64,..." 형태의 문자열
 * @param styleId - 변환할 스타일 ID
 */
export async function transferImageStyle(
  imageBase64DataUrl: string,
  styleId: StyleId,
  aspectRatio: string = '1:1',
): Promise<string> {
  validateReplicateImageEnv();

  // 스타일 ID로 실제 프롬프트 찾기
  const stylePrompt = STYLE_PROMPTS[styleId];
  if (!stylePrompt) {
    throw new Error(`알 수 없는 스타일: ${styleId}`);
  }

  // 1) 변환 작업 시작
  const startResponse = await fetchWithRetry(
    `${ENV.REPLICATE_BASE_URL}/models/${ENV.REPLICATE_IMAGE_MODEL}/predictions`,
    {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${ENV.REPLICATE_IMAGE_API_KEY}`,
        'Content-Type': 'application/json',
        'Prefer': 'wait',
      },
      body: JSON.stringify({
        input: {
          prompt: stylePrompt,
          image_input: [imageBase64DataUrl],
          aspect_ratio: aspectRatio,
          output_format: 'jpg',
          safety_tolerance: 2,
          resolution: '1K',
          seed: 42,
        },
      }),
    }
  );

  if (!startResponse.ok) {
    const errorText = await startResponse.text();
    throw new Error(`Replicate 요청 실패 (${startResponse.status}): ${errorText}`);
  }

  let prediction: ReplicatePrediction = await startResponse.json();
  console.log('초기 상태:', prediction.status);

  // 2) 완료될 때까지 폴링
  const MAX_ATTEMPTS = 60;
  let attempts = 0;

  while (
    (prediction.status === 'starting' || prediction.status === 'processing') &&
    attempts < MAX_ATTEMPTS
  ) {
    await new Promise(resolve => setTimeout(resolve, 2000));

    const pollResponse = await fetchWithRetry(prediction.urls.get, {
      headers: {
        'Authorization': `Bearer ${ENV.REPLICATE_IMAGE_API_KEY}`,
      },
    });

    prediction = await pollResponse.json();
    attempts++;
    console.log(`폴링 ${attempts}회: ${prediction.status}`);
  }

  // 3) 결과 처리
  if (prediction.status === 'failed') {
    throw new Error(prediction.error || '이미지 변환에 실패했습니다.');
  }

  if (prediction.status !== 'succeeded') {
    throw new Error(`타임아웃: 최종 상태 = ${prediction.status}`);
  }

  if (!prediction.output) {
    throw new Error('결과 이미지가 없습니다.');
  }

  return Array.isArray(prediction.output) ? prediction.output[0] : prediction.output;
}


// ─────────────────────────────────────────────
// Step 1: 배경 제거 (rembg)
// ─────────────────────────────────────────────

/**
 * 식물 사진에서 배경을 제거하고 투명 PNG URL을 반환합니다.
 */
export async function removePlantBackground(imageBase64DataUrl: string): Promise<string> {
  validateReplicateBackgroundRemovalEnv();

  let res: Response | undefined;
  for (let attempt = 0; attempt < 3; attempt++) {
    res = await fetchWithRetry(`${ENV.REPLICATE_BASE_URL}/predictions`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${ENV.REPLICATE_IMAGE_API_KEY}`,
        'Content-Type': 'application/json',
        'Prefer': 'wait',
      },
      body: JSON.stringify({
        version: ENV.REPLICATE_BACKGROUND_REMOVAL_VERSION,
        input: {
          image: imageBase64DataUrl,
          background_type: 'rgba',
        },
      }),
    });

    if (res.ok) break;

    const errorBody = await res.text();
    if (res.status !== 503 || attempt === 2) {
      const retryInfo = res.status === 503 ? ' (3회 시도 후)' : '';
      throw new Error(`배경 제거 실패${retryInfo} (${res.status}): ${errorBody}`);
    }

    console.warn(`[plant-photo] background removal returned 503; retrying (${attempt + 2}/3)`);
    await new Promise(resolve => setTimeout(resolve, 500 * (attempt + 1)));
  }

  if (!res?.ok) throw new Error('배경 제거 응답이 없습니다.');
  const data = await res.json();

  if (data.status === 'starting' || data.status === 'processing') {
    return await pollReplicateResult(data.urls.get);
  }

  const output = data.output;
  if (!output) throw new Error('배경 제거 결과 없음');
  return Array.isArray(output) ? output[0] : output;
}

async function pollReplicateResult(pollUrl: string): Promise<string> {
  const MAX = 30;
  for (let i = 0; i < MAX; i++) {
    await new Promise(r => setTimeout(r, 2000));
    const res = await fetchWithRetry(pollUrl, {
      headers: { 'Authorization': `Bearer ${ENV.REPLICATE_IMAGE_API_KEY}` },
    });
    const data = await res.json();
    if (data.status === 'succeeded') {
      const out = data.output;
      return Array.isArray(out) ? out[0] : out;
    }
    if (data.status === 'failed') throw new Error(data.error ?? '폴링 실패');
  }
  throw new Error('폴링 타임아웃');
}


// ─────────────────────────────────────────────
// Step 2-A: 식물만 스타일 변환 (화분은 건드리지 않음, 레이어 합성용)
// ─────────────────────────────────────────────

const PLANT_ONLY_PROMPT =
  'Convert this plant into strict 8-bit pixel art. ' +
  'STYLE: NES/Famicom sprite style. Hard square pixel edges everywhere. ' +
  'Zero anti-aliasing, zero gradients, zero blur. Maximum 16 colors. ' +
  'Flat color fills with exactly 3 tone levels per area (shadow / base / highlight). ' +
  'Keep the plant\'s natural colors — greens for leaves, brown for stem. ' +
  'LAYOUT: The plant stem base must be placed at the exact bottom-center of the canvas. ' +
  'The stem root touches the very bottom edge. Leaves and branches grow upward from the stem. ' +
  'Center the plant horizontally. Plant fills roughly 75% of canvas height, leaving ~25% at the top. ' +
  'BACKGROUND: solid #F2F2F2. ' +
  'OUTPUT: Plant and stem only — no pot, no soil, no container, no ground line.';

export async function styleTransferPlantOnly(
  plantNoBgUrl: string,
  potStyleBase64DataUrl: string,
): Promise<string> {
  validateReplicateImageEnv();

  const startResponse = await fetchWithRetry(
    `${ENV.REPLICATE_BASE_URL}/models/${ENV.REPLICATE_IMAGE_MODEL}/predictions`,
    {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${ENV.REPLICATE_IMAGE_API_KEY}`,
        'Content-Type': 'application/json',
        'Prefer': 'wait',
      },
      body: JSON.stringify({
        input: {
          prompt: PLANT_ONLY_PROMPT,
          image_input: [plantNoBgUrl],
          aspect_ratio: '1:1',
          output_format: 'jpg',
          safety_tolerance: 2,
          resolution: '1K',
          seed: 42,
        },
      }),
    }
  );

  if (startResponse.status === 429) {
    const errData = await startResponse.json().catch(() => ({}));
    const waitSec = (errData.retry_after ?? 10) + 1;
    await new Promise(r => setTimeout(r, waitSec * 1000));
    return styleTransferPlantOnly(plantNoBgUrl, potStyleBase64DataUrl);
  }
  if (!startResponse.ok) {
    const errorText = await startResponse.text();
    throw new Error(`스타일 변환 실패 (${startResponse.status}): ${errorText}`);
  }

  let prediction: ReplicatePrediction = await startResponse.json();
  const MAX = 60;
  let attempts = 0;
  while ((prediction.status === 'starting' || prediction.status === 'processing') && attempts < MAX) {
    await new Promise(r => setTimeout(r, 2000));
    const poll = await fetchWithRetry(prediction.urls.get, {
      headers: { 'Authorization': `Bearer ${ENV.REPLICATE_IMAGE_API_KEY}` },
    });
    prediction = await poll.json();
    attempts++;
  }
  if (prediction.status !== 'succeeded') throw new Error(`타임아웃: ${prediction.status}`);
  if (!prediction.output) throw new Error('결과 없음');
  return Array.isArray(prediction.output) ? prediction.output[0] : prediction.output;
}

// Step 2-B: 식물 + 화분 합성 (레거시, 하나의 이미지로)
// ─────────────────────────────────────────────

const COMPOSITE_PROMPT =
  'Image 1 is the finished original pixel-art pot. Treat it as a locked, unchanged layer, not as a reference to redraw. Preserve its original pixels, colors, palette, shading, texture, silhouette, proportions, and position. Do not repaint, recolor, restyle, smooth, resize, rotate, crop, move, or regenerate any part of the pot. ' +
  'Image 2 is a plant with its background removed. Transform only this plant into pixel art, then composite it with Image 1. ' +
  'Place the plant behind the original pot layer so the pot hides the stem below the rim. Align the stem base with the center of the pot opening; show the plant growing naturally out of the opening without covering the pot front. ' +
  'Keep the pot front unobstructed and blank because the app adds the face overlay afterward. Do not add eyes, a mouth, text, or other objects to the pot. ' +
  'STYLE THE PLANT ONLY: strict NES/Famicom 8-bit pixel art, hard square pixel edges, zero anti-aliasing, zero gradients, zero blur, maximum 8 colors, flat fills with 3 shading levels. ' +
  'Do not add any black outline, stroke, or border around the plant or its leaves/stem. Shapes must be defined purely by adjacent flat color areas and shading, exactly like the reference pot which also has no outline. ' +
  'Keep the plant natural colors — green leaves and a brown stem. ' +
  'Pure white (#FFFFFF) background. No other elements.';

/**
 * 배경 제거된 식물 + 앱 화분을 합성해 단일 정사각 이미지로 반환합니다.
 */
export async function transferWithCustomPot(
  plantNoBgUrl: string,
  potBase64DataUrl: string,
): Promise<string> {
  validateReplicateImageEnv();

  const startResponse = await fetchWithRetry(
    `${ENV.REPLICATE_BASE_URL}/models/${ENV.REPLICATE_IMAGE_MODEL}/predictions`,
    {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${ENV.REPLICATE_IMAGE_API_KEY}`,
        'Content-Type': 'application/json',
        'Prefer': 'wait',
      },
      body: JSON.stringify({
        input: {
          prompt: COMPOSITE_PROMPT,
          image_input: [potBase64DataUrl, plantNoBgUrl],
          aspect_ratio: '1:1',
          output_format: 'jpg',
          safety_tolerance: 2,
          resolution: '1K',
          seed: 42,
        },
      }),
    }
  );

  // 429 rate limit 시 retry_after만큼 대기 후 1회 재시도
  if (startResponse.status === 429) {
    const errData = await startResponse.json().catch(() => ({}));
    const waitSec = (errData.retry_after ?? 10) + 1;
    await new Promise(r => setTimeout(r, waitSec * 1000));
    return transferWithCustomPot(plantNoBgUrl, potBase64DataUrl);
  }

  if (!startResponse.ok) {
    const errorText = await startResponse.text();
    throw new Error(`Nano Banana Pro 실패 (${startResponse.status}): ${errorText}`);
  }

  let prediction: ReplicatePrediction = await startResponse.json();

  const MAX_ATTEMPTS = 60;
  let attempts = 0;
  while (
    (prediction.status === 'starting' || prediction.status === 'processing') &&
    attempts < MAX_ATTEMPTS
  ) {
    await new Promise(resolve => setTimeout(resolve, 2000));
    const pollResponse = await fetchWithRetry(prediction.urls.get, {
      headers: { 'Authorization': `Bearer ${ENV.REPLICATE_IMAGE_API_KEY}` },
    });
    prediction = await pollResponse.json();
    attempts++;
  }

  if (prediction.status === 'failed') throw new Error(prediction.error ?? '이미지 변환 실패');
  if (prediction.status !== 'succeeded') throw new Error(`타임아웃: ${prediction.status}`);
  if (!prediction.output) throw new Error('결과 이미지가 없습니다.');

  return Array.isArray(prediction.output) ? prediction.output[0] : prediction.output;
}