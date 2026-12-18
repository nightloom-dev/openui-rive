import type { Kit, KitTokens } from '../../../contracts/index';

const SIZE: Record<string, number> = { h1: 32, Number: 32, h2: 24, h3: 20, body: 16, label: 14, caption: 12, code: 14 };

/** Заглушка кита без DOM: токены по умолчанию и оценка текста по длине строки. */
export function stubKit(tokens: Partial<KitTokens> = {}): Kit {
  const t: KitTokens = {
    space: 8, radius: 8, textScale: 1, springStiffness: 170, springDamping: 26, enterStagger: 30, ...tokens,
  };
  return {
    tokens: t,
    // ponytail: перенос оценкой ceil(ширина/maxWidth), без разбора слов; точный перенос — Kit.measure из web
    measure(style, text, maxWidth) {
      const size = (SIZE[style] ?? 14) * t.textScale;
      const total = text.length * size * 0.55;
      const lines = maxWidth > 0 && Number.isFinite(maxWidth) ? Math.max(1, Math.ceil(total / maxWidth)) : 1;
      return { w: lines > 1 ? maxWidth : total, h: lines * size * 1.4 };
    },
  };
}
