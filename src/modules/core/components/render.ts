import type { ComponentFn, Ctx, El, Len, VNode } from '../types';

export const isEl = (x: unknown): x is El => typeof x === 'object' && x !== null && typeof (x as El).typeName === 'string';
export const obj = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
/** Значение пропса как массив: одиночное — в массив из одного, undefined — пустой. */
export const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined ? [] : [v]);
/** Элементы-«данные» заданного typeName из пропса (остальное пропускается). */
export const elsOf = (v: unknown, typeName: string): El[] =>
  asArray(v).filter((x): x is El => typeof x === 'object' && x !== null && (x as El).typeName === typeName);
export const divider = (id: string): VNode => ({ id, primitive: 'Divider', props: { tone: 'neutral' }, style: { h: '1px' } });
/** Текстовая ячейка равной колонки. */
export const cell = (id: string, style: string, text: string): VNode => ({ ...textLeaf(id, style, text), style: { grow: 1, w: 0 } });

/** Ключ элемента-данных для id узлов: componentId не сдвигается, когда ссылка вперёд разрешается (AC-4); индекс — запасной. */
export const keyOf = (e: El, i: number) => e.componentId ?? String(i);
/** Ключи списка элементов, уникальные среди соседей: повтор нумеруется по счёту появлений ключа (второй — `~2`), не по позиции — не сдвигается, когда ссылка вперёд разрешается (AC-4). */
export const keysOf = (els: El[]): string[] => {
  const seen = new Map<string, number>();
  return els.map((e, i) => {
    const k = keyOf(e, i), n = (seen.get(k) ?? 0) + 1;
    seen.set(k, n);
    return n > 1 ? `${k}~${n}` : k;
  });
};

/** Строка из пропса; на неполных данных стрима — пустая. */
export const str = (v: unknown): string => (typeof v === 'string' ? v : '');

/** Значение из белого списка: недописанная строка стрима («cen») и ключи вроде 'constructor' не проходят. */
export const look = <T>(table: Record<string, T>, key: unknown): T | undefined =>
  typeof key === 'string' && Object.hasOwn(table, key) ? table[key] : undefined;

/** Лист Text; `props.text` нужен сцене, `text` — измерению. */
export const textLeaf = (id: string, style: string, text: string): VNode =>
  ({ id, primitive: 'Text', props: { text, style, tone: 'neutral' }, text: { style, text } });

/** Клик первой кнопки с действием в поддереве (обход в глубину): действие отправки формы. */
export const FORM = Symbol('form');
export const firstClick = (nodes: VNode[]): (() => void) | undefined => {
  for (const n of nodes) {
    if ((n as { [FORM]?: true })[FORM]) continue; // вложенная форма — своя кнопка отправки
    const c = n.primitive === 'Button' ? n.on?.click : undefined;
    if (c) return c;
    const d = n.children && firstClick(n.children);
    if (d) return d;
  }
};

/** Контейнер раскладки без примитива. */
export const column = (id: string, children: VNode[], gap: Len = 1): VNode => ({ id, style: { dir: 'column', gap }, children });
export const row = (id: string, children: VNode[], gap: Len = 1): VNode => ({ id, style: { dir: 'row', gap }, children });

const fallback = (name: string): VNode =>
  ({ id: '', primitive: 'Fallback', props: { text: name }, text: { style: 'Fallback', text: name } });

const MAX_EL_DEPTH = 200; // как MAX_DEPTH в layout.ts: дальше рекурсия компонентов не идёт (стек JS), глубину узлов режет раскладка
let depth = 0;

/** Элемент → VNode. Неизвестный компонент, исключение или глубина > MAX_EL_DEPTH → Fallback, не падает (AC-6); исключение и глубина уходят в `ctx.report`. */
export function renderElement(el: El, ctx: Ctx, components: Record<string, ComponentFn>): VNode {
  const fn = Object.hasOwn(components, el.typeName) ? components[el.typeName] : undefined;
  let node: VNode;
  depth++;
  try {
    if (depth > MAX_EL_DEPTH) {
      ctx.report?.({ code: 'max-depth', message: 'nesting too deep: subtree replaced with Fallback' });
      node = fallback('nesting too deep');
    } else node = fn ? fn(el, ctx) : fallback(el.typeName);
  } catch (e) {
    ctx.report?.({ code: 'render-error', statementId: el.statementId ?? el.componentId?.split('.')[0], message: e instanceof Error ? e.message : typeof e === 'string' ? e : 'component threw' });
    node = fallback(el.typeName);
  } finally {
    depth--;
  }
  return { ...node, owner: el.componentId ?? el.statementId };
}
